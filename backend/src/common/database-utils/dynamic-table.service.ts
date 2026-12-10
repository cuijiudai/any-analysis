import { Injectable, Logger } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource, QueryRunner } from "typeorm";
import {
  SchemaAnalysisResult,
  FieldAnalysis,
} from "../utils/schema-analysis.service";

export interface TableCreationResult {
  tableName: string;
  created: boolean;
  fieldsCreated: number;
  error?: string;
}

export interface IndexConfig {
  fieldName: string;
  isUniqueKey?: boolean;
  isIndexed?: boolean;
}

export interface TableInfo {
  tableName: string;
  exists: boolean;
  fields: Array<{
    name: string;
    type: string;
    nullable: boolean;
  }>;
}

@Injectable()
export class DynamicTableService {
  private readonly logger = new Logger(DynamicTableService.name);

  constructor(
    @InjectDataSource()
    private dataSource: DataSource,
  ) {}

  /**
   * 根据结构分析结果创建动态表
   */
  async createTableFromSchema(
    schemaResult: SchemaAnalysisResult,
    indexConfigs?: IndexConfig[],
  ): Promise<TableCreationResult> {
    const queryRunner = this.dataSource.createQueryRunner();

    try {
      await queryRunner.connect();
      await queryRunner.startTransaction();

      // 检查表是否已存在
      const tableExists = await this.checkTableExists(
        queryRunner,
        schemaResult.tableName,
      );

      if (tableExists) {
        // 表已存在，检查是否有新字段需要添加
        this.logger.log(
          `表 ${schemaResult.tableName} 已存在，将复用现有表；已配置去重字段时跳过重复行`,
        );

        // 获取现有表的字段
        const tableInfo = await this.getTableInfo(
          queryRunner,
          schemaResult.tableName,
        );
        const existingFieldNames = new Set(
          tableInfo.fields.map((f) => f.name.toLowerCase()),
        );

        // 找出新数据中有但表里没有的字段
        const newFields = schemaResult.fields.filter(
          (f) => !existingFieldNames.has(f.name.toLowerCase()),
        );

        // 如果有新字段，ALTER TABLE 添加
        if (newFields.length > 0) {
          this.logger.log(
            `发现 ${newFields.length} 个新字段，正在添加到表中: ${newFields.map((f) => f.name).join(", ")}`,
          );
          for (const field of newFields) {
            const alterSQL = `ALTER TABLE \`${schemaResult.tableName}\` ADD COLUMN \`${field.name}\` ${field.mysqlType} NULL`;
            await queryRunner.query(alterSQL);
          }
        }

        // 已有表也要确保去重/索引配置生效
        await this.createIndexes(queryRunner, schemaResult, indexConfigs);

        await queryRunner.commitTransaction();
        return {
          tableName: schemaResult.tableName,
          created: true,
          fieldsCreated: schemaResult.fields.length,
        };
      }

      // 创建表
      const createTableSQL = this.generateCreateTableSQL(schemaResult);
      this.logger.debug(`创建表SQL: ${createTableSQL}`);

      await queryRunner.query(createTableSQL);

      // 创建索引
      await this.createIndexes(queryRunner, schemaResult, indexConfigs);

      await queryRunner.commitTransaction();

      this.logger.log(
        `成功创建表 ${schemaResult.tableName}，包含 ${schemaResult.fields.length} 个字段`,
      );

      return {
        tableName: schemaResult.tableName,
        created: true,
        fieldsCreated: schemaResult.fields.length,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(`创建表失败: ${error.message}`, error.stack);

      return {
        tableName: schemaResult.tableName,
        created: false,
        fieldsCreated: 0,
        error: error.message,
      };
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 批量插入数据到动态表
   * @param uniqueKeyFields 去重字段（联合唯一）。有值时：库中已存在相同联合键则跳过，不重复入库
   */
  async insertDataToTable(
    tableName: string,
    data: Record<string, unknown>[],
    uniqueKeyFields: string[] = [],
  ): Promise<number> {
    if (!data || data.length === 0) {
      return 0;
    }

    const queryRunner = this.dataSource.createQueryRunner();

    try {
      await queryRunner.connect();
      await queryRunner.startTransaction();

      // 扁平化数据
      const flattenedData = data.map((item) =>
        this.flattenObjectForInsert(item),
      );

      // 获取表结构
      const tableInfo = await this.getTableInfo(queryRunner, tableName);
      if (!tableInfo.exists) {
        throw new Error(`表 ${tableName} 不存在`);
      }

      // 排除系统自动管理的字段
      const systemFields = ["id", "created_at", "updated_at"];
      const fieldNames = tableInfo.fields
        .map((f) => f.name)
        .filter((name) => !systemFields.includes(name));

      const validUniqueKeys = uniqueKeyFields.filter((field) =>
        fieldNames.includes(field),
      );

      // 准备插入数据
      let insertData = flattenedData.map((item) => {
        const row: Record<string, unknown> = {};
        fieldNames.forEach((fieldName) => {
          row[fieldName] =
            item[fieldName] !== undefined ? item[fieldName] : null;
        });
        return row;
      });

      // 批次内先按去重字段去重（保留第一条，与“已存在则跳过”一致）
      if (validUniqueKeys.length > 0) {
        const dedupeMap = new Map<string, Record<string, unknown>>();
        for (const row of insertData) {
          const key = this.buildDedupeKey(row, validUniqueKeys);
          if (!dedupeMap.has(key)) {
            dedupeMap.set(key, row);
          }
        }
        insertData = Array.from(dedupeMap.values());
      }

      const hasDedupeIndex =
        validUniqueKeys.length > 0 &&
        (await this.hasDedupeUniqueIndex(queryRunner, tableName));

      // 批量插入
      const batchSize = 1000;
      let totalInserted = 0;
      let totalSkipped = 0;

      for (let i = 0; i < insertData.length; i += batchSize) {
        let batch = insertData.slice(i, i + batchSize);

        // 无联合唯一索引时，先查库过滤已存在行，避免重复堆数据
        if (validUniqueKeys.length > 0 && !hasDedupeIndex) {
          const before = batch.length;
          batch = await this.filterOutExistingByUniqueKeys(
            queryRunner,
            tableName,
            validUniqueKeys,
            batch,
          );
          totalSkipped += before - batch.length;
          if (batch.length === 0) {
            continue;
          }
        }

        const insertSQL = this.generateInsertSQL(
          tableName,
          fieldNames,
          batch,
          validUniqueKeys.length > 0 && hasDedupeIndex,
        );

        const result = await queryRunner.query(
          insertSQL.sql,
          insertSQL.parameters,
        );
        const affectedRows = this.getAffectedRows(result);
        // INSERT IGNORE：affectedRows 为实际新插入数；普通 INSERT 等于 batch.length
        const inserted =
          validUniqueKeys.length > 0 && hasDedupeIndex
            ? affectedRows
            : batch.length;
        totalInserted += inserted;
        if (validUniqueKeys.length > 0 && hasDedupeIndex) {
          totalSkipped += batch.length - inserted;
        }

        this.logger.debug(
          `已写入 ${totalInserted} 条到表 ${tableName}` +
            (validUniqueKeys.length > 0
              ? `（去重字段: ${validUniqueKeys.join(", ")}，本批跳过 ${batch.length - inserted}）`
              : ""),
        );
      }

      await queryRunner.commitTransaction();

      this.logger.log(
        `成功写入 ${totalInserted} 条记录到表 ${tableName}` +
          (validUniqueKeys.length > 0
            ? `（按 ${validUniqueKeys.join(", ")} 去重，跳过 ${totalSkipped} 条重复）`
            : ""),
      );
      return totalInserted;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(`插入数据失败: ${error.message}`, error.stack);
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 获取表信息
   */
  async getTableInfo(
    queryRunner: QueryRunner,
    tableName: string,
  ): Promise<TableInfo> {
    try {
      const exists = await this.checkTableExists(queryRunner, tableName);

      if (!exists) {
        return {
          tableName,
          exists: false,
          fields: [],
        };
      }

      // 获取字段信息
      const columns = await queryRunner.query(
        `
        SELECT 
          COLUMN_NAME as name,
          DATA_TYPE as type,
          IS_NULLABLE as nullable
        FROM INFORMATION_SCHEMA.COLUMNS 
        WHERE TABLE_SCHEMA = DATABASE() 
        AND TABLE_NAME = ?
        ORDER BY ORDINAL_POSITION
      `,
        [tableName],
      );

      const fields = columns.map((col: any) => ({
        name: col.name,
        type: col.type,
        nullable: col.nullable === "YES",
      }));

      return {
        tableName,
        exists: true,
        fields,
      };
    } catch (error) {
      this.logger.error(`获取表信息失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 删除动态表
   */
  async dropTable(queryRunner: QueryRunner, tableName: string): Promise<void> {
    try {
      const exists = await this.checkTableExists(queryRunner, tableName);

      if (exists) {
        await queryRunner.query(`DROP TABLE \`${tableName}\``);
        this.logger.log(`已删除表 ${tableName}`);
      }
    } catch (error) {
      this.logger.error(`删除表失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 检查表是否存在
   */
  private async checkTableExists(
    queryRunner: QueryRunner,
    tableName: string,
  ): Promise<boolean> {
    const result = await queryRunner.query(
      `
      SELECT COUNT(*) as count 
      FROM INFORMATION_SCHEMA.TABLES 
      WHERE TABLE_SCHEMA = DATABASE() 
      AND TABLE_NAME = ?
    `,
      [tableName],
    );

    return result[0].count > 0;
  }

  /**
   * 生成创建表的SQL
   */
  private generateCreateTableSQL(schemaResult: SchemaAnalysisResult): string {
    const { tableName, fields } = schemaResult;

    const columnDefinitions = fields.map((field) => {
      const nullable = field.nullable ? "NULL" : "NOT NULL";
      return `\`${field.name}\` ${field.mysqlType} ${nullable}`;
    });

    // 添加主键ID和时间戳字段
    const allColumns = [
      "`id` BIGINT AUTO_INCREMENT PRIMARY KEY",
      "`created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP",
      "`updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
      ...columnDefinitions,
    ];

    return `
      CREATE TABLE \`${tableName}\` (
        ${allColumns.join(",\n        ")}
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `;
  }

  /**
   * 创建索引
   */
  private async createIndexes(
    queryRunner: QueryRunner,
    schemaResult: SchemaAnalysisResult,
    indexConfigs?: IndexConfig[],
  ): Promise<void> {
    const { tableName, fields } = schemaResult;
    const existingIndexes = await this.getExistingIndexNames(
      queryRunner,
      tableName,
    );

    if (indexConfigs && indexConfigs.length > 0) {
      // 多个去重字段组成联合唯一索引
      const uniqueFields = indexConfigs
        .filter((config) => config.isUniqueKey)
        .map((config) => config.fieldName)
        .filter((name) => fields.some((f) => f.name === name));

      if (uniqueFields.length > 0) {
        const indexName = `uk_${tableName}_dedupe`;
        const desiredCols = uniqueFields.join(",");
        const existingCols = await this.getIndexColumnNames(
          queryRunner,
          tableName,
          indexName,
        );
        const existingColsKey = existingCols.join(",");
        const needsRecreate =
          !existingIndexes.has(indexName.toLowerCase()) ||
          existingColsKey.toLowerCase() !== desiredCols.toLowerCase();

        if (needsRecreate) {
          try {
            if (existingIndexes.has(indexName.toLowerCase())) {
              await queryRunner.query(
                `DROP INDEX \`${indexName}\` ON \`${tableName}\``,
              );
              this.logger.log(
                `已删除旧去重索引 ${indexName}（原字段: ${existingCols.join(", ") || "未知"}）`,
              );
            }
            const cols = uniqueFields.map((f) => `\`${f}\``).join(", ");
            await queryRunner.query(
              `CREATE UNIQUE INDEX \`${indexName}\` ON \`${tableName}\` (${cols})`,
            );
            this.logger.log(
              `创建联合去重唯一索引 ${indexName} (${uniqueFields.join(", ")})`,
            );
          } catch (error) {
            this.logger.warn(
              `创建去重唯一索引失败（将回退为入库前查重跳过）: ${error.message}`,
            );
          }
        }
      } else {
        // 未配置去重字段时，移除旧的联合去重索引
        const indexName = `uk_${tableName}_dedupe`;
        if (existingIndexes.has(indexName.toLowerCase())) {
          try {
            await queryRunner.query(
              `DROP INDEX \`${indexName}\` ON \`${tableName}\``,
            );
            this.logger.log(`已删除去重索引 ${indexName}（当前未配置去重字段）`);
          } catch (error) {
            this.logger.warn(`删除去重索引失败: ${error.message}`);
          }
        }
      }

      for (const config of indexConfigs) {
        const fieldExists = fields.some((f) => f.name === config.fieldName);
        if (!fieldExists) {
          this.logger.warn(
            `字段 ${config.fieldName} 不存在于表 ${tableName} 中，跳过索引创建`,
          );
          continue;
        }

        if (config.isUniqueKey || !config.isIndexed) {
          continue;
        }

        try {
          const indexName = `idx_${tableName}_${config.fieldName}`;
          if (existingIndexes.has(indexName.toLowerCase())) {
            continue;
          }
          await queryRunner.query(
            `CREATE INDEX \`${indexName}\` ON \`${tableName}\` (\`${config.fieldName}\`)`,
          );
          this.logger.log(`创建普通索引 ${indexName}`);
        } catch (error) {
          this.logger.warn(
            `创建字段 ${config.fieldName} 的索引失败: ${error.message}`,
          );
        }
      }
    } else {
      const indexableFields = fields.filter(
        (field) =>
          ["integer", "date", "email"].includes(field.type) && !field.nullable,
      );

      for (const field of indexableFields.slice(0, 5)) {
        try {
          const indexName = `idx_${tableName}_${field.name}`;
          if (existingIndexes.has(indexName.toLowerCase())) {
            continue;
          }
          await queryRunner.query(
            `CREATE INDEX \`${indexName}\` ON \`${tableName}\` (\`${field.name}\`)`,
          );
          this.logger.debug(`创建索引 ${indexName}`);
        } catch (error) {
          this.logger.warn(`创建索引失败: ${error.message}`);
        }
      }
    }

    const createdAtIndex = `idx_${tableName}_created_at`;
    if (!existingIndexes.has(createdAtIndex.toLowerCase())) {
      try {
        await queryRunner.query(
          `CREATE INDEX \`${createdAtIndex}\` ON \`${tableName}\` (\`created_at\`)`,
        );
      } catch (error) {
        this.logger.warn(`创建时间戳索引失败: ${error.message}`);
      }
    }
  }

  private async getExistingIndexNames(
    queryRunner: QueryRunner,
    tableName: string,
  ): Promise<Set<string>> {
    const rows: Array<{ INDEX_NAME: string }> = await queryRunner.query(
      `
      SELECT DISTINCT INDEX_NAME
      FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
    `,
      [tableName],
    );
    return new Set(rows.map((row) => String(row.INDEX_NAME).toLowerCase()));
  }

  private buildDedupeKey(
    row: Record<string, unknown>,
    uniqueKeyFields: string[],
  ): string {
    return uniqueKeyFields
      .map((field) => String(row[field] ?? ""))
      .join("\u0001");
  }

  private getAffectedRows(result: unknown): number {
    if (Array.isArray(result) && result.length > 0) {
      const header = result[0] as { affectedRows?: number };
      if (typeof header?.affectedRows === "number") {
        return header.affectedRows;
      }
    }
    if (
      result &&
      typeof result === "object" &&
      "affectedRows" in result &&
      typeof (result as { affectedRows: unknown }).affectedRows === "number"
    ) {
      return (result as { affectedRows: number }).affectedRows;
    }
    return 0;
  }

  private async hasDedupeUniqueIndex(
    queryRunner: QueryRunner,
    tableName: string,
  ): Promise<boolean> {
    const indexes = await this.getExistingIndexNames(queryRunner, tableName);
    return indexes.has(`uk_${tableName}_dedupe`.toLowerCase());
  }

  private async getIndexColumnNames(
    queryRunner: QueryRunner,
    tableName: string,
    indexName: string,
  ): Promise<string[]> {
    const rows: Array<{ COLUMN_NAME: string; SEQ_IN_INDEX: number }> =
      await queryRunner.query(
        `
      SELECT COLUMN_NAME, SEQ_IN_INDEX
      FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND INDEX_NAME = ?
      ORDER BY SEQ_IN_INDEX ASC
    `,
        [tableName, indexName],
      );
    return rows.map((row) => row.COLUMN_NAME);
  }

  /**
   * 无唯一索引时：查出库中已存在的联合键，过滤掉对应行（跳过不入库）
   */
  private async filterOutExistingByUniqueKeys(
    queryRunner: QueryRunner,
    tableName: string,
    uniqueKeyFields: string[],
    batch: Record<string, unknown>[],
  ): Promise<Record<string, unknown>[]> {
    if (uniqueKeyFields.length === 0 || batch.length === 0) {
      return batch;
    }

    const keyTuples = batch.map((row) =>
      uniqueKeyFields.map((field) => row[field]),
    );
    const tuplePlaceholder = `(${uniqueKeyFields.map(() => "?").join(", ")})`;
    const inClause = keyTuples.map(() => tuplePlaceholder).join(", ");
    const columns = uniqueKeyFields.map((f) => `\`${f}\``).join(", ");
    const parameters = keyTuples.flat();

    const existingRows: Record<string, unknown>[] = await queryRunner.query(
      `SELECT ${columns} FROM \`${tableName}\` WHERE (${columns}) IN (${inClause})`,
      parameters,
    );

    const existingKeys = new Set(
      existingRows.map((row) => this.buildDedupeKey(row, uniqueKeyFields)),
    );

    return batch.filter(
      (row) => !existingKeys.has(this.buildDedupeKey(row, uniqueKeyFields)),
    );
  }

  /**
   * 扁平化对象用于插入
   */
  private flattenObjectForInsert(
    obj: Record<string, unknown>,
    prefix: string = "",
  ): Record<string, unknown> {
    const result: Record<string, unknown> = {};

    Object.keys(obj).forEach((key) => {
      const fullKey = prefix ? `${prefix}_${key}` : key;
      const value = obj[key];

      if (value === null || value === undefined) {
        result[fullKey] = null;
      } else if (Array.isArray(value)) {
        result[fullKey] = JSON.stringify(value);
      } else if (typeof value === "object") {
        Object.assign(
          result,
          this.flattenObjectForInsert(
            value as Record<string, unknown>,
            fullKey,
          ),
        );
      } else {
        result[fullKey] = value;
      }
    });

    return result;
  }

  /**
   * 生成插入SQL；启用去重且存在联合唯一索引时使用 INSERT IGNORE（已存在则跳过）
   */
  private generateInsertSQL(
    tableName: string,
    fieldNames: string[],
    data: Record<string, unknown>[],
    useIgnoreOnDuplicate: boolean = false,
  ): {
    sql: string;
    parameters: unknown[];
  } {
    const columns = fieldNames.map((name) => `\`${name}\``).join(", ");
    const placeholders = fieldNames.map(() => "?").join(", ");
    const valueRows = data.map(() => `(${placeholders})`).join(", ");

    const insertKeyword = useIgnoreOnDuplicate
      ? "INSERT IGNORE INTO"
      : "INSERT INTO";
    const sql = `${insertKeyword} \`${tableName}\` (${columns}) VALUES ${valueRows}`;

    const parameters: unknown[] = [];
    data.forEach((row) => {
      fieldNames.forEach((fieldName) => {
        parameters.push(row[fieldName]);
      });
    });

    return { sql, parameters };
  }

  /**
   * 删除已有动态表。表不存在时直接返回。
   */
  async dropTableIfExists(tableName: string): Promise<void> {
    if (!/^[A-Za-z0-9_]+$/.test(tableName)) {
      throw new Error("数据表名无效");
    }

    const queryRunner = this.dataSource.createQueryRunner();
    try {
      await queryRunner.connect();
      await this.dropTable(queryRunner, tableName);
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 清理会话相关的表
   */
  async cleanupSessionTables(sessionId: string): Promise<void> {
    const tableName = `data_${sessionId.replace(/-/g, "_")}`;
    const queryRunner = this.dataSource.createQueryRunner();

    try {
      await queryRunner.connect();
      await this.dropTable(queryRunner, tableName);
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 获取表的数据统计
   */
  async getTableStats(tableName: string): Promise<{
    totalRows: number;
    tableSize: string;
    created: Date | null;
  }> {
    const queryRunner = this.dataSource.createQueryRunner();

    try {
      await queryRunner.connect();

      // 获取行数
      const countResult = await queryRunner.query(
        `SELECT COUNT(*) as count FROM \`${tableName}\``,
      );
      const totalRows = countResult[0].count;

      // 获取表大小和创建时间
      const statsResult = await queryRunner.query(
        `
        SELECT 
          ROUND(((DATA_LENGTH + INDEX_LENGTH) / 1024 / 1024), 2) AS size_mb,
          CREATE_TIME as created
        FROM INFORMATION_SCHEMA.TABLES 
        WHERE TABLE_SCHEMA = DATABASE() 
        AND TABLE_NAME = ?
      `,
        [tableName],
      );

      const stats = statsResult[0] || {};

      return {
        totalRows,
        tableSize: stats.size_mb ? `${stats.size_mb} MB` : "0 MB",
        created: stats.created || null,
      };
    } finally {
      await queryRunner.release();
    }
  }
}
