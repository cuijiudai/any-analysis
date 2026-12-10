import { Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource } from "typeorm";
import { HttpClientService } from "../../common/http-client/http-client.service";
import {
  SchemaAnalysisService,
  SchemaAnalysisResult,
} from "../../common/utils/schema-analysis.service";
import { DynamicTableService } from "../../common/database-utils/dynamic-table.service";
import { DataSessionService } from "../data-session/data-session.service";
import { ProgressMonitorService } from "./progress-monitor.service";
import {
  FieldProcessorService,
  FieldProcessingConfig,
} from "../../common/field-processor/field-processor.service";
import { FetchConfig } from "../../entities/fetch-config.entity";
import { DataSession, SessionStatus } from "../../entities/data-session.entity";
import { DataTableSchema } from "../../entities/data-table-schema.entity";

export interface FetchProgress {
  sessionId: string;
  status:
    | "starting"
    | "analyzing"
    | "creating_table"
    | "fetching"
    | "completed"
    | "error"
    | "cancelled";
  currentPage?: number;
  totalPages?: number;
  fetchedRecords: number;
  totalRecords?: number;
  message: string;
  error?: string;
  startTime: Date;
  endTime?: Date;
  schemaAnalysis?: SchemaAnalysisResult;
}

export interface FetchExecutionResult {
  success: boolean;
  sessionId: string;
  totalRecords: number;
  totalPages: number;
  tableName?: string;
  error?: string;
  executionTime: number;
}

@Injectable()
export class DataFetchExecutorService {
  private readonly logger = new Logger(DataFetchExecutorService.name);

  constructor(
    private readonly httpClientService: HttpClientService,
    private readonly schemaAnalysisService: SchemaAnalysisService,
    private readonly dynamicTableService: DynamicTableService,
    private readonly dataSessionService: DataSessionService,
    private readonly progressMonitorService: ProgressMonitorService,
    private readonly fieldProcessorService: FieldProcessorService,
    @InjectRepository(FetchConfig)
    private readonly fetchConfigRepository: Repository<FetchConfig>,
    @InjectRepository(DataTableSchema)
    private readonly dataTableSchemaRepository: Repository<DataTableSchema>,
    private readonly dataSource: DataSource
  ) {}

  /**
   * 执行完整的数据拉取流程
   */
  async executeFetch(
    sessionId: string,
    options?: { rebuildTable?: boolean }
  ): Promise<FetchExecutionResult> {
    const startTime = Date.now();

    try {
      // 初始化进度跟踪
      this.progressMonitorService.initializeProgress(sessionId);

      // 获取会话和配置
      const session = await this.dataSessionService.findById(sessionId);
      if (!session) {
        throw new Error(`会话 ${sessionId} 不存在`);
      }

      const fetchConfig = await this.fetchConfigRepository.findOne({
        where: { sessionId },
      });
      if (!fetchConfig) {
        throw new Error(`会话 ${sessionId} 的拉取配置不存在`);
      }

      // 检查当前状态，只有在非UNFETCHED状态时才更新为UNFETCHED
      const currentSession = await this.dataSessionService.findById(sessionId);
      if (currentSession && currentSession.status !== SessionStatus.UNFETCHED) {
        await this.dataSessionService.updateStatus(
          sessionId,
          SessionStatus.UNFETCHED
        );
      }

      // 执行拉取流程
      const result = await this.performFetch(
        sessionId,
        fetchConfig,
        options?.rebuildTable === true
      );

      // 更新最终状态
      await this.dataSessionService.updateStatus(
        sessionId,
        SessionStatus.FETCHED
      );
      this.progressMonitorService.markCompleted(
        sessionId,
        result.totalRecords,
        result.totalPages
      );

      return {
        ...result,
        success: true,
        executionTime: Date.now() - startTime,
      };
    } catch (error) {
      this.logger.error(`数据拉取失败: ${error.message}`, error.stack);

      // 错误时不更新状态，保持当前状态让用户可以重新尝试拉取
      this.progressMonitorService.markError(sessionId, error.message);

      return {
        success: false,
        sessionId,
        totalRecords: 0,
        totalPages: 0,
        error: error.message,
        executionTime: Date.now() - startTime,
      };
    }
  }

  /**
   * 获取字段处理配置
   */
  private async getFieldProcessingConfigs(sessionId: string): Promise<{
    fieldMappings: Record<string, { mappedName: string; enabled: boolean }>;
    processingConfigs: FieldProcessingConfig[];
    indexConfigs: Array<{
      fieldName: string;
      isUniqueKey?: boolean;
      isIndexed?: boolean;
    }>;
  }> {
    try {
      // 从 field_annotations 表中加载字段映射和处理配置
      const annotations = await this.dataSource
        .getRepository("FieldAnnotation")
        .find({
          where: { sessionId },
        });

      this.logger.log(
        `getFieldProcessingConfigs: 从数据库加载了 ${annotations.length} 个字段标注`
      );

      const fieldMappings: Record<
        string,
        { mappedName: string; enabled: boolean }
      > = {};
      const processingConfigs: FieldProcessingConfig[] = [];
      const indexConfigs: Array<{
        fieldName: string;
        isUniqueKey?: boolean;
        isIndexed?: boolean;
      }> = [];

      annotations.forEach((annotation: any) => {
        // 构建字段映射
        const mappedName =
          annotation.mappedName || annotation.label || annotation.fieldName;
        fieldMappings[annotation.fieldName] = {
          mappedName,
          enabled: annotation.enabled !== undefined ? annotation.enabled : true,
        };

        // 构建索引配置（只处理启用的字段）
        if (
          annotation.enabled &&
          (annotation.isUniqueKey || annotation.isIndexed)
        ) {
          indexConfigs.push({
            fieldName: mappedName,
            isUniqueKey: annotation.isUniqueKey || false,
            isIndexed: annotation.isIndexed || false,
          });
          this.logger.log(
            `加载索引配置: ${mappedName}, 唯一索引: ${annotation.isUniqueKey}, 普通索引: ${annotation.isIndexed}`
          );
        }

        // 构建处理配置（包含有处理代码的字段，无论是否启用）
        // 对于自定义字段，即使没有处理代码也要包含（用于创建空字段）
        if (
          (annotation.processingCode && annotation.processingCode.trim()) ||
          annotation.isCustomField
        ) {
          const config: FieldProcessingConfig = {
            fieldName: mappedName,
            processingCode: annotation.processingCode || "",
            processingParams: annotation.processingParams
              ? typeof annotation.processingParams === "string"
                ? JSON.parse(annotation.processingParams)
                : annotation.processingParams
              : [],
            isCustomField: annotation.isCustomField || false,
          };

          // 只有启用的字段才加入处理配置
          if (annotation.enabled) {
            processingConfigs.push(config);
            this.logger.log(
              `加载字段处理配置: ${config.fieldName}, 自定义字段: ${config.isCustomField}, 有处理代码: ${!!config.processingCode}, 参数: [${config.processingParams.join(", ")}]`
            );
          } else {
            this.logger.log(
              `跳过禁用的处理字段: ${config.fieldName} (自定义字段: ${config.isCustomField})`
            );
          }
        }

        this.logger.log(
          `  - 字段 ${annotation.fieldName}: enabled=${annotation.enabled}, mappedName=${mappedName}, hasProcessing=${!!annotation.processingCode}, isCustom=${annotation.isCustomField}`
        );
      });

      this.logger.log(
        `加载字段映射，共 ${Object.keys(fieldMappings).length} 个字段，其中 ${processingConfigs.length} 个有处理配置，${indexConfigs.length} 个有索引配置`
      );

      return { fieldMappings, processingConfigs, indexConfigs };
    } catch (error) {
      this.logger.warn(`获取字段处理配置失败: ${error.message}`);
      return { fieldMappings: {}, processingConfigs: [], indexConfigs: [] };
    }
  }

  /**
   * 保存表结构记录到 data_table_schemas
   */
  private async saveTableSchema(
    sessionId: string,
    schemaAnalysis: SchemaAnalysisResult
  ): Promise<void> {
    try {
      // 检查是否已存在
      const existing = await this.dataTableSchemaRepository.findOne({
        where: { sessionId },
      });

      if (existing) {
        // 更新现有记录
        existing.tableName = schemaAnalysis.tableName;
        existing.fieldDefinitions = schemaAnalysis.fields.reduce(
          (acc, field) => {
            acc[field.name] = {
              type: field.type,
              nullable: field.nullable,
            };
            return acc;
          },
          {} as Record<string, any>
        );
        await this.dataTableSchemaRepository.save(existing);
        this.logger.log(`更新表结构记录: ${schemaAnalysis.tableName}`);
      } else {
        // 创建新记录
        const schema = this.dataTableSchemaRepository.create({
          sessionId,
          tableName: schemaAnalysis.tableName,
          fieldDefinitions: schemaAnalysis.fields.reduce(
            (acc, field) => {
              acc[field.name] = {
                type: field.type,
                nullable: field.nullable,
              };
              return acc;
            },
            {} as Record<string, any>
          ),
        });
        await this.dataTableSchemaRepository.save(schema);
        this.logger.log(`创建表结构记录: ${schemaAnalysis.tableName}`);
      }
    } catch (error) {
      this.logger.error(`保存表结构记录失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 根据字段映射过滤、重命名和处理数据
   */
  private async filterAndProcessData(
    data: any[],
    fieldMappings: Record<string, { mappedName: string; enabled: boolean }>,
    processingConfigs: FieldProcessingConfig[]
  ): Promise<any[]> {
    this.logger.log(
      `filterAndProcessData: 开始处理数据，字段映射数量: ${Object.keys(fieldMappings).length}, 处理配置数量: ${processingConfigs.length}`
    );

    const result = data
      .map((item) => {
        const newItem: any = {};

        // 检查是否是错误响应（包含 code/error 和 msg/message 字段）
        const isErrorResponse =
          (item.code !== undefined && item.msg !== undefined) ||
          (item.error !== undefined && item.message !== undefined);

        if (isErrorResponse) {
          // 对于错误响应，保留所有字段以便调试
          this.logger.warn("检测到错误响应，保留所有字段用于错误分析");
          for (const [originalName, value] of Object.entries(item)) {
            newItem[originalName] = value;
          }
          return newItem;
        }

        // 第一步：处理需要JS处理的字段（包括自定义字段和有处理代码的原始字段）
        if (processingConfigs.length > 0) {
          try {
            const processedItem = this.fieldProcessorService.processDataRow(
              item, // 使用原始数据作为处理输入
              processingConfigs
            );

            // 将处理结果添加到新项目中
            for (const config of processingConfigs) {
              if (processedItem.hasOwnProperty(config.fieldName)) {
                const processedValue = processedItem[config.fieldName];
                // 只有当处理结果不是 undefined 时才添加字段
                if (processedValue !== undefined) {
                  newItem[config.fieldName] = processedValue;
                  this.logger.log(
                    `添加处理字段: ${config.fieldName} = ${processedValue} (自定义字段: ${config.isCustomField})`
                  );
                } else {
                  this.logger.log(
                    `跳过未处理的字段: ${config.fieldName} (返回undefined)`
                  );
                }
              }
            }
          } catch (error) {
            this.logger.error(`字段处理失败: ${error.message}`);
          }
        }

        // 第二步：过滤和重命名原始字段（只处理启用且没有处理代码的字段）
        if (fieldMappings && Object.keys(fieldMappings).length > 0) {
          this.logger.log(
            `处理数据项，原始字段: [${Object.keys(item).join(", ")}]`
          );
          this.logger.log(
            `字段映射配置: [${Object.keys(fieldMappings).join(", ")}]`
          );

          // 获取已处理字段的名称集合（避免重复处理）
          const processedFieldNames = new Set(
            processingConfigs.map((config) => config.fieldName)
          );

          let hasValidFields = false;
          for (const [originalName, value] of Object.entries(item)) {
            const mapping = fieldMappings[originalName];

            // 如果字段不在映射中，跳过
            if (!mapping) {
              this.logger.log(`字段 ${originalName} 不在映射中，跳过`);
              continue;
            }

            // 如果字段被禁用，跳过
            if (!mapping.enabled) {
              this.logger.log(`字段 ${originalName} 被禁用，跳过`);
              continue;
            }

            // 使用映射后的名称
            const mappedName = mapping.mappedName || originalName;

            // 如果该字段已经通过JS处理过了，跳过（避免覆盖处理结果）
            if (processedFieldNames.has(mappedName)) {
              this.logger.log(`字段 ${mappedName} 已通过JS处理，跳过原始值`);
              continue;
            }

            // 避免覆盖已处理的字段
            if (!newItem.hasOwnProperty(mappedName)) {
              newItem[mappedName] = value;
              hasValidFields = true;
              this.logger.log(
                `添加原始字段: ${originalName} -> ${mappedName} = ${value}`
              );
            }
          }

          // 如果没有找到任何有效字段，但原始数据不为空，可能是字段映射配置不匹配
          if (
            !hasValidFields &&
            Object.keys(newItem).length === 0 &&
            Object.keys(item).length > 0
          ) {
            this.logger.warn(
              `数据项包含字段 [${Object.keys(item).join(", ")}]，但没有匹配的字段映射。可能需要更新字段配置。`
            );
          }
        } else {
          // 没有字段映射配置时，保留所有原始字段（但不覆盖已处理的字段）
          this.logger.log("没有字段映射配置，保留所有原始字段");
          for (const [originalName, value] of Object.entries(item)) {
            if (!newItem.hasOwnProperty(originalName)) {
              newItem[originalName] = value;
            }
          }
        }

        return newItem;
      })
      .filter((item) => {
        const hasData = Object.keys(item).length > 0;
        if (!hasData) {
          this.logger.warn("过滤掉空对象:", item);
        }
        return hasData;
      }); // 过滤掉空对象

    this.logger.log(
      `filterAndProcessData: 过滤前数据数量: ${data.length}, 过滤后数据数量: ${result.length}`
    );
    if (result.length > 0) {
      this.logger.log(
        `filterAndProcessData: 过滤后的字段: ${Object.keys(result[0]).join(", ")}`
      );
    }

    return result;
  }

  /**
   * 执行具体的拉取逻辑
   */
  private async performFetch(
    sessionId: string,
    config: FetchConfig,
    rebuildTable = false
  ): Promise<Omit<FetchExecutionResult, "success" | "executionTime">> {
    // 第一步：获取字段处理配置
    this.progressMonitorService.updateProgress(sessionId, {
      status: "analyzing",
      message: "正在加载字段配置...",
    });

    const { fieldMappings, processingConfigs, indexConfigs } =
      await this.getFieldProcessingConfigs(sessionId);

    this.logger.log(`索引配置: ${indexConfigs.length} 个字段需要创建索引`);

    // 第二步：分析数据结构
    this.progressMonitorService.updateProgress(sessionId, {
      message: "正在分析数据结构...",
    });

    const firstPageData = await this.fetchSinglePage(config, 1);
    if (!firstPageData || firstPageData.length === 0) {
      throw new Error(
        "API 返回空数据，无法分析结构。请检查 API 配置和必需参数。"
      );
    }

    // 检查第一页是否是错误响应
    const isErrorResponse = firstPageData.some(
      (item) =>
        (item.code !== undefined && item.msg !== undefined) ||
        (item.error !== undefined && item.message !== undefined)
    );

    if (isErrorResponse) {
      const errorItem = firstPageData[0];
      const errorMsg = errorItem.msg || errorItem.message || "未知错误";
      const errorCode = errorItem.code || errorItem.error || "";
      throw new Error(
        `API 返回错误响应: ${errorMsg}${errorCode ? ` (错误代码: ${errorCode})` : ""}。请检查 API 配置和必需参数。`
      );
    }

    // 应用字段处理和过滤
    const processedFirstPageData = await this.filterAndProcessData(
      firstPageData,
      fieldMappings,
      processingConfigs
    );

    if (processedFirstPageData.length === 0) {
      // 检查原始数据是否包含错误信息
      if (firstPageData.length > 0) {
        const firstItem = firstPageData[0];
        if (firstItem.code && firstItem.msg) {
          throw new Error(
            `API 返回错误: ${firstItem.msg} (错误代码: ${firstItem.code})`
          );
        }
        if (firstItem.error || firstItem.message) {
          throw new Error(
            `API 返回错误: ${firstItem.error || firstItem.message}`
          );
        }
      }
      throw new Error(
        "字段处理后无有效数据。请检查字段映射配置是否与 API 响应字段匹配。"
      );
    }

    const schemaAnalysis = this.schemaAnalysisService.analyzeDataStructure(
      processedFirstPageData, // 使用处理后的数据分析结构
      sessionId
    );
    this.progressMonitorService.updateProgress(sessionId, {
      message: `数据结构分析完成，发现 ${schemaAnalysis.totalFields} 个字段`,
    });

    // 第二步：按需清空旧表，再按本次字段配置创建动态表
    this.progressMonitorService.updateProgress(sessionId, {
      status: "creating_table",
      message: rebuildTable
        ? "正在清空旧表结构并重建..."
        : "正在创建数据表...",
    });

    if (rebuildTable) {
      this.logger.log(
        `清空并重建数据表: ${schemaAnalysis.tableName}，字段数 ${schemaAnalysis.totalFields}`
      );
      await this.dynamicTableService.dropTableIfExists(schemaAnalysis.tableName);
    }

    const tableResult = await this.dynamicTableService.createTableFromSchema(
      schemaAnalysis,
      indexConfigs
    );
    if (!tableResult.created) {
      throw new Error(`创建数据表失败: ${tableResult.error}`);
    }

    // 保存表结构记录到 data_table_schemas
    await this.saveTableSchema(sessionId, schemaAnalysis);

    this.progressMonitorService.updateProgress(sessionId, {
      message: `数据表 ${tableResult.tableName} 创建成功`,
    });

    // 第三步：执行数据拉取
    this.progressMonitorService.updateProgress(sessionId, {
      status: "fetching",
      message: "开始拉取数据...",
    });

    const uniqueKeyFields = indexConfigs
      .filter((config) => config.isUniqueKey)
      .map((config) => config.fieldName);

    if (uniqueKeyFields.length > 0) {
      this.logger.log(
        `入库去重字段: ${uniqueKeyFields.join(", ")}（联合键已存在则跳过，不重复入库）`
      );
    } else {
      this.logger.warn(
        "未选择去重字段，本次拉取将直接追加写入（可能导致重复数据）"
      );
    }

    let totalRecords = processedFirstPageData.length; // 第一页已处理的数据
    let totalPages = 1;

    // 先插入第一页处理后的数据
    await this.dynamicTableService.insertDataToTable(
      schemaAnalysis.tableName,
      processedFirstPageData,
      uniqueKeyFields
    );

    if (config.enablePagination) {
      // 分页拉取模式（从第2页开始，循环拉取所有页）
      const result = await this.fetchAllData(
        sessionId,
        config,
        schemaAnalysis.tableName,
        fieldMappings,
        processingConfigs,
        2, // 从第2页开始
        uniqueKeyFields
      );
      totalRecords += result.totalRecords;
      totalPages += result.totalPages;
    }
    // 如果 enablePagination 为 false，只拉取第一页数据（已经在上面处理了）

    return {
      sessionId,
      totalRecords,
      totalPages,
      tableName: schemaAnalysis.tableName,
    };
  }

  /**
   * 分页拉取数据
   */
  private async fetchPaginatedData(
    sessionId: string,
    config: FetchConfig,
    tableName: string,
    fieldMappings: Record<string, { mappedName: string; enabled: boolean }>,
    processingConfigs: FieldProcessingConfig[],
    startPage: number = 1,
    uniqueKeyFields: string[] = []
  ): Promise<{ totalRecords: number; totalPages: number }> {
    const endPage = startPage;
    let totalRecords = 0;

    for (let page = startPage; page <= endPage; page++) {
      const pageStartTime = Date.now();

      this.progressMonitorService.updateProgress(sessionId, {
        currentPage: page,
        totalPages: endPage - startPage + 1,
        message: `正在拉取第 ${page} 页数据...`,
      });

      const pageData = await this.fetchSinglePage(config, page);
      if (!pageData || pageData.length === 0) {
        this.logger.warn(`第 ${page} 页返回空数据，停止拉取`);
        break;
      }

      // 应用字段处理和过滤
      const processedPageData = await this.filterAndProcessData(
        pageData,
        fieldMappings,
        processingConfigs
      );

      const insertedCount = await this.dynamicTableService.insertDataToTable(
        tableName,
        processedPageData,
        uniqueKeyFields
      );
      totalRecords += insertedCount;

      const pageProcessingTime = Date.now() - pageStartTime;
      this.progressMonitorService.recordPageTiming(
        sessionId,
        page,
        pageProcessingTime
      );

      this.progressMonitorService.updateProgress(sessionId, {
        fetchedRecords: totalRecords,
        message: `第 ${page} 页完成，已拉取 ${totalRecords} 条记录`,
      });

      // 添加延迟避免过于频繁的请求
      await this.delay(100);
    }

    return {
      totalRecords,
      totalPages: endPage - startPage + 1,
    };
  }

  /**
   * 全部拉取数据
   */
  private async fetchAllData(
    sessionId: string,
    config: FetchConfig,
    tableName: string,
    fieldMappings: Record<string, { mappedName: string; enabled: boolean }>,
    processingConfigs: FieldProcessingConfig[],
    startPage: number = 1,
    uniqueKeyFields: string[] = []
  ): Promise<{ totalRecords: number; totalPages: number }> {
    let currentPage = startPage;
    let totalRecords = 0;
    let consecutiveEmptyPages = 0;
    const maxEmptyPages = 3; // 连续3页空数据后停止

    while (consecutiveEmptyPages < maxEmptyPages) {
      const pageStartTime = Date.now();

      this.progressMonitorService.updateProgress(sessionId, {
        currentPage,
        message: `正在拉取第 ${currentPage} 页数据...`,
      });

      try {
        const pageData = await this.fetchSinglePage(config, currentPage);

        if (!pageData || pageData.length === 0) {
          consecutiveEmptyPages++;
          this.logger.debug(
            `第 ${currentPage} 页返回空数据 (连续空页: ${consecutiveEmptyPages})`
          );

          if (consecutiveEmptyPages >= maxEmptyPages) {
            this.logger.log(`连续 ${maxEmptyPages} 页空数据，停止拉取`);
            break;
          }
        } else {
          // 检查是否是错误响应
          const isErrorResponse = pageData.some(
            (item) =>
              (item.code !== undefined && item.msg !== undefined) ||
              (item.error !== undefined && item.message !== undefined)
          );

          if (isErrorResponse) {
            // 如果是错误响应，增加空页计数并记录错误
            consecutiveEmptyPages++;
            const errorItem = pageData[0];
            const errorMsg = errorItem.msg || errorItem.message || "未知错误";
            this.logger.error(`第 ${currentPage} 页返回API错误: ${errorMsg}`);

            if (consecutiveEmptyPages >= maxEmptyPages) {
              throw new Error(`API持续返回错误: ${errorMsg}`);
            }

            // 跳过这一页，不插入错误数据
            currentPage++;
            await this.delay(100);
            continue;
          }

          consecutiveEmptyPages = 0; // 重置空页计数

          // 应用字段处理和过滤
          const processedPageData = await this.filterAndProcessData(
            pageData,
            fieldMappings,
            processingConfigs
          );

          const insertedCount =
            await this.dynamicTableService.insertDataToTable(
              tableName,
              processedPageData,
              uniqueKeyFields
            );
          totalRecords += insertedCount;

          const pageProcessingTime = Date.now() - pageStartTime;
          this.progressMonitorService.recordPageTiming(
            sessionId,
            currentPage,
            pageProcessingTime
          );

          this.progressMonitorService.updateProgress(sessionId, {
            fetchedRecords: totalRecords,
            message: `第 ${currentPage} 页完成，已拉取 ${totalRecords} 条记录`,
          });
        }

        currentPage++;

        // 添加延迟避免过于频繁的请求
        await this.delay(100);
      } catch (error) {
        this.logger.error(`拉取第 ${currentPage} 页时出错: ${error.message}`);

        // 如果是网络错误，尝试重试
        if (
          error.message.includes("timeout") ||
          error.message.includes("ECONNRESET")
        ) {
          this.logger.log(`网络错误，等待后重试第 ${currentPage} 页`);
          await this.delay(2000);
          continue;
        }

        // 其他错误直接停止
        throw error;
      }
    }

    return {
      totalRecords,
      totalPages: currentPage - 1,
    };
  }

  /**
   * 拉取单页数据
   */
  private async fetchSinglePage(
    config: FetchConfig,
    page: number
  ): Promise<any[]> {
    const parsedUrl = new URL(config.apiUrl);
    const baseUrl = `${parsedUrl.protocol}//${parsedUrl.host}${parsedUrl.pathname}`;

    // 准备请求参数
    let requestParams: Record<string, any> = {};
    let requestData = config.data;

    // 保留原URL中的所有查询参数
    parsedUrl.searchParams.forEach((value, key) => {
      requestParams[key] = value;
    });

    // 添加配置中的 queryParams（优先级最高）
    if (config.queryParams && Array.isArray(config.queryParams)) {
      config.queryParams.forEach((param: { key: string; value: string }) => {
        if (param.key && param.value !== undefined && param.value !== null) {
          requestParams[param.key] = param.value;
        }
      });
      this.logger.log(
        `添加配置的 queryParams: ${JSON.stringify(config.queryParams)}`
      );
    }

    // 根据请求方法处理分页参数（只有启用分页时才添加）
    if (config.enablePagination) {
      const pageField = config.pageField || "page";
      const startValue = config.pageFieldStartValue ?? 1;
      const pageValue =
        config.paginationType === "offset"
          ? (page - 1) * (config.stepSize || config.pageSize || 20) + startValue
          : page - 1 + startValue;

      if (config.method === "GET") {
        requestParams[pageField] = pageValue.toString();
        if (config.pageSize) {
          requestParams.size = config.pageSize.toString();
          requestParams.limit = config.pageSize.toString();
        }
      } else if (config.method === "POST" && requestData) {
        if (typeof requestData === "object" && requestData !== null) {
          requestData = {
            ...requestData,
            [pageField]: pageValue,
            size: config.pageSize,
            limit: config.pageSize,
          };
        }
        requestParams[pageField] = pageValue.toString();
        if (config.pageSize) {
          requestParams.size = config.pageSize.toString();
          requestParams.limit = config.pageSize.toString();
        }
      }
    }

    try {
      this.logger.log(`发送请求: ${baseUrl}`);
      this.logger.log(`请求参数: ${JSON.stringify(requestParams)}`);

      const response = await this.httpClientService.request({
        url: baseUrl,
        method: config.method as any,
        headers: config.headers,
        params: requestParams,
        data: requestData,
      });

      // 如果配置了 dataPath，使用路径提取数据
      if (config.dataPath) {
        return this.extractDataByPath(response.data, config.dataPath);
      }

      // 尝试从响应中提取数据数组
      return this.extractDataFromResponse(response.data);
    } catch (error) {
      this.logger.error(`API 请求失败 (第${page}页): ${error.message}`);
      this.logger.error(`请求URL: ${baseUrl}`);
      this.logger.error(`请求参数: ${JSON.stringify(requestParams)}`);
      this.logger.error(`请求数据: ${JSON.stringify(requestData)}`);

      // 如果是400错误，提供更详细的错误信息
      if (error.response?.status === 400) {
        const errorData = error.response.data;
        throw new Error(
          `API 参数错误 (400): ${errorData?.message || error.message}。请检查 API 配置和必需参数。`
        );
      }

      throw error;
    }
  }

  /**
   * 根据路径提取数据
   */
  private extractDataByPath(data: any, path: string): any[] {
    if (!path || !data) {
      return Array.isArray(data) ? data : [data];
    }

    try {
      const pathParts = path.split(".");
      let current = data;

      for (const part of pathParts) {
        if (part.includes("[") && part.includes("]")) {
          const match = part.match(/^([^\[]*)?\[(\d+)\]$/);
          if (match) {
            const [, key, index] = match;
            if (key) {
              current = current[key];
            }
            current = current[parseInt(index)];
          } else {
            current = current[part];
          }
        } else {
          current = current[part];
        }

        if (current === undefined || current === null) {
          this.logger.warn(`路径 '${path}' 中的 '${part}' 不存在`);
          return [];
        }
      }

      return Array.isArray(current) ? current : [current];
    } catch (error) {
      this.logger.error(`无法按路径 '${path}' 提取数据: ${error.message}`);
      return [];
    }
  }

  /**
   * 从API响应中提取数据数组
   * 兼容 JSONP 格式的响应
   */
  private extractDataFromResponse(responseData: any): any[] {
    // 处理 JSONP 格式的响应
    const processedData = this.parseJsonpResponse(responseData);

    if (Array.isArray(processedData)) {
      return processedData;
    }

    // 常见的数据包装格式
    const possibleDataKeys = [
      "data",
      "items",
      "results",
      "list",
      "records",
      "content",
      "diff",
    ];

    for (const key of possibleDataKeys) {
      if (processedData[key] && Array.isArray(processedData[key])) {
        return processedData[key];
      }
    }

    // 如果找不到数组，将单个对象包装成数组
    if (typeof processedData === "object" && processedData !== null) {
      return [processedData];
    }

    return [];
  }

  /**
   * 解析 JSONP 格式的响应
   * 处理类似 jQuery1123027302384303853433_1765779934937({...}) 格式的响应
   */
  private parseJsonpResponse(responseData: any): any {
    // 如果已经是对象，直接返回
    if (typeof responseData === "object" && responseData !== null) {
      return responseData;
    }

    // 如果是字符串，尝试解析 JSONP 格式
    if (typeof responseData === "string") {
      try {
        // 匹配 JSONP 格式：callback_name({...})
        const jsonpMatch = responseData.match(
          /^[a-zA-Z_$][a-zA-Z0-9_$]*\s*\(\s*(.+)\s*\)\s*;?$/
        );
        if (jsonpMatch) {
          this.logger.debug("检测到 JSONP 格式响应，正在解析...");
          const jsonString = jsonpMatch[1];
          return JSON.parse(jsonString);
        }

        // 尝试直接解析 JSON
        return JSON.parse(responseData);
      } catch (error) {
        this.logger.warn(`解析 JSONP 响应失败: ${error.message}`);
        return responseData;
      }
    }

    return responseData;
  }

  /**
   * 获取拉取进度
   */
  getProgress(sessionId: string): FetchProgress | null {
    return this.progressMonitorService.getProgress(sessionId);
  }

  /**
   * 清理进度记录
   */
  clearProgress(sessionId: string): void {
    this.progressMonitorService.clearProgress(sessionId);
  }

  /**
   * 延迟函数
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * 取消正在进行的拉取
   */
  async cancelFetch(sessionId: string): Promise<void> {
    const progress = this.progressMonitorService.getProgress(sessionId);
    if (
      progress &&
      ["starting", "analyzing", "creating_table", "fetching"].includes(
        progress.status
      )
    ) {
      this.progressMonitorService.markCancelled(sessionId);

      // 取消时不更新状态，保持当前状态
      this.logger.log(`用户取消了会话 ${sessionId} 的数据拉取`);
    }
  }
}
