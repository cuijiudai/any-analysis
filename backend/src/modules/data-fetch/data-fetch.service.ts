import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  Inject,
  forwardRef,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource } from "typeorm";
import { HttpClientService } from "../../common/http-client";
import { CurlParserService } from "../../common/utils";
import { DynamicTableUtil } from "../../common/database-utils";
import {
  FieldProcessorService,
  FieldProcessingConfig,
} from "../../common/field-processor";
import { FetchConfig } from "../../entities/fetch-config.entity";
import { DataSession } from "../../entities/data-session.entity";
import { DataTableSchema } from "../../entities/data-table-schema.entity";
import {
  SmokeTestDto,
  ParseCurlDto,
  CreateFetchConfigDto,
  ExecuteFetchDto,
  ValidateProcessingCodeDto,
  TestProcessingCodeDto,
} from "./dto";
import { DataFetchExecutorService } from "./data-fetch-executor.service";
import { DataSessionService } from "../data-session/data-session.service";

export interface SmokeTestResponse {
  success: boolean;
  data: any[];
  message?: string;
  error?: string;
  responseTime: number;
  dataStructure?: {
    fields: Array<{
      name: string;
      type: string;
      sampleValue: any;
    }>;
    totalFields: number;
  };
  suggestedPageFields?: string[]; // 建议的分页字段
}

export interface ParseCurlResponse {
  success: boolean;
  config?: {
    apiUrl: string;
    method: string;
    headers: Record<string, string>;
    queryParams?: Record<string, string>;
    body?: any;
  };
  error?: string;
}

@Injectable()
export class DataFetchService {
  private readonly logger = new Logger(DataFetchService.name);

  constructor(
    private readonly httpClientService: HttpClientService,
    private readonly curlParserService: CurlParserService,
    private readonly fieldProcessorService: FieldProcessorService,
    @InjectRepository(FetchConfig)
    private readonly fetchConfigRepository: Repository<FetchConfig>,
    @InjectRepository(DataSession)
    private readonly dataSessionRepository: Repository<DataSession>,
    @InjectRepository(DataTableSchema)
    private readonly dataTableSchemaRepository: Repository<DataTableSchema>,
    private readonly dataSource: DataSource,
    @Inject(forwardRef(() => DataFetchExecutorService))
    private readonly dataFetchExecutorService: DataFetchExecutorService,
    private readonly dataSessionService: DataSessionService
  ) {}

  /**
   * 执行冒烟测试
   * 不存储任何数据，仅用于验证API配置
   */
  async executeSmokeTest(
    smokeTestDto: SmokeTestDto
  ): Promise<SmokeTestResponse> {
    const {
      apiUrl,
      method = "GET",
      headers = {},
      queryParams = [],
      data,
      pageSize,
    } = smokeTestDto;
    const startTime = Date.now();

    this.logger.log(`开始冒烟测试: ${method} ${apiUrl}`);

    try {
      // 验证URL格式并解析现有查询参数
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(apiUrl);
      } catch {
        throw new BadRequestException("URL格式无效");
      }

      // 构建不带查询参数的基础URL
      const baseUrl = `${parsedUrl.protocol}//${parsedUrl.host}${parsedUrl.pathname}`;

      // 准备请求参数
      let requestParams: Record<string, any> = {};
      let requestData = data;

      // 保留原URL中的所有查询参数
      parsedUrl.searchParams.forEach((value, key) => {
        requestParams[key] = value;
      });

      // 添加前端传递的查询参数（优先级最高）
      if (queryParams && Array.isArray(queryParams)) {
        queryParams.forEach((param) => {
          if (param.key && param.value !== undefined && param.value !== null) {
            requestParams[param.key] = param.value;
          }
        });
      }

      // 智能识别和处理分页参数
      const paginationInfo = this.detectPaginationFields(
        requestParams,
        requestData
      );

      // 只有在没有检测到任何分页参数且前端没有传递查询参数时，才添加默认分页参数
      const hasQueryParams =
        queryParams && Array.isArray(queryParams) && queryParams.length > 0;

      this.logger.log(
        `调试信息 - requestParams: ${JSON.stringify(requestParams)}`
      );
      this.logger.log(
        `调试信息 - paginationInfo: ${JSON.stringify(paginationInfo)}`
      );
      this.logger.log(`调试信息 - hasQueryParams: ${hasQueryParams}`);

      if (!paginationInfo.hasExistingPagination && !hasQueryParams) {
        if (pageSize) {
          if (method === "GET") {
            // GET 请求：在查询参数中添加分页信息
            requestParams[paginationInfo.pageField] = 1;
            requestParams[paginationInfo.pageSizeField] = pageSize;
          } else if (method === "POST" && requestData) {
            // POST 请求：在请求体中添加分页信息
            if (typeof requestData === "object" && requestData !== null) {
              requestData = {
                ...requestData,
                [paginationInfo.pageField]: 1,
                [paginationInfo.pageSizeField]: pageSize,
              };
            }
          }
        }
      }

      this.logger.log(`原始 queryParams: ${JSON.stringify(queryParams)}`);
      this.logger.log(`最终请求参数: ${JSON.stringify(requestParams)}`);
      this.logger.log(`检测到的分页信息: ${JSON.stringify(paginationInfo)}`);
      this.logger.log(`请求数据: ${JSON.stringify(requestData)}`);
      this.logger.log(`是否有前端查询参数: ${hasQueryParams}`);

      // 发送测试请求
      const response = await this.httpClientService.request({
        url: baseUrl,
        method: method as any,
        headers,
        params: requestParams,
        data: requestData,
        timeout: 0,
        retries: 2, // 冒烟测试重试2次
      });

      const responseTime = Date.now() - startTime;

      // 处理响应数据（冒烟测试只保留少量样本，默认最多 5 条）
      const sampleLimit =
        pageSize && pageSize > 0 ? Math.min(pageSize, 10) : 5;
      let sampleData: any[] = [];
      const responseData = response.data;

      // 如果指定了 dataPath，使用路径提取数据
      if (smokeTestDto.dataPath) {
        try {
          const extractedData = this.extractDataByPath(
            responseData,
            smokeTestDto.dataPath
          );
          if (Array.isArray(extractedData)) {
            sampleData = extractedData.slice(0, sampleLimit);
          } else {
            sampleData = [extractedData];
          }
        } catch (error) {
          this.logger.warn(`数据路径提取失败: ${error.message}，使用默认逻辑`);
          sampleData = this.extractDataWithDefaultLogic(
            responseData,
            sampleLimit
          );
        }
      } else {
        sampleData = this.extractDataWithDefaultLogic(
          responseData,
          sampleLimit
        );
      }

      // 分析数据结构
      const dataStructure = this.analyzeDataStructure(sampleData);

      // 检测建议的分页字段
      const suggestedPageFields = this.detectSuggestedPageFields(
        requestParams,
        requestData
      );

      this.logger.log(
        `冒烟测试成功，响应时间: ${responseTime}ms，获得 ${sampleData.length} 条样本数据`
      );

      return {
        success: true,
        data: sampleData,
        message: `连接成功，获得 ${sampleData.length} 条样本数据`,
        responseTime,
        dataStructure,
        suggestedPageFields,
      };
    } catch (error) {
      const responseTime = Date.now() - startTime;

      this.logger.error(`冒烟测试失败: ${error.message}`);

      let errorMessage = "连接失败";
      if (error.response) {
        errorMessage = `HTTP ${error.response.status}: ${error.response.statusText}`;
      } else if (error.code === "ECONNREFUSED") {
        errorMessage = "连接被拒绝，请检查URL和网络连接";
      } else if (error.code === "ETIMEDOUT") {
        errorMessage = "请求超时，请检查网络连接或增加超时时间";
      } else if (error.message) {
        errorMessage = error.message;
      }

      return {
        success: false,
        data: [],
        error: errorMessage,
        responseTime,
      };
    }
  }

  /**
   * 解析curl命令
   */
  async parseCurlCommand(
    parseCurlDto: ParseCurlDto
  ): Promise<ParseCurlResponse> {
    const { curlCommand } = parseCurlDto;

    this.logger.log("开始解析curl命令");

    try {
      const result = this.curlParserService.parseCurlCommand(curlCommand);

      if (!result.success) {
        return {
          success: false,
          error: result.error,
        };
      }

      // 验证解析结果
      const validationErrors = this.curlParserService.validateParsedConfig(
        result.config
      );
      if (validationErrors.length > 0) {
        return {
          success: false,
          error: `配置验证失败: ${validationErrors.join(", ")}`,
        };
      }

      this.logger.log("curl命令解析成功");

      return {
        success: true,
        config: result.config,
      };
    } catch (error) {
      this.logger.error(`curl命令解析失败: ${error.message}`);

      return {
        success: false,
        error: `解析失败: ${error.message}`,
      };
    }
  }

  /**
   * 测试API连接
   */
  async testApiConnection(
    apiUrl: string,
    headers?: Record<string, string>
  ): Promise<{
    success: boolean;
    status?: number;
    message: string;
    responseTime: number;
  }> {
    this.logger.log(`测试API连接: ${apiUrl}`);

    return await this.httpClientService.testConnection(apiUrl, headers);
  }

  /**
   * 分析数据结构
   */
  private analyzeDataStructure(data: any[]): {
    fields: Array<{
      name: string;
      type: string;
      sampleValue: any;
    }>;
    totalFields: number;
  } {
    if (!data || data.length === 0) {
      return { fields: [], totalFields: 0 };
    }

    const fieldMap = new Map<string, { type: string; sampleValue: any }>();

    // 分析所有数据项的字段
    data.forEach((item) => {
      if (typeof item === "object" && item !== null) {
        Object.entries(item).forEach(([key, value]) => {
          if (!fieldMap.has(key)) {
            fieldMap.set(key, {
              type: this.getFieldType(value),
              sampleValue: value,
            });
          }
        });
      }
    });

    const fields = Array.from(fieldMap.entries()).map(([name, info]) => ({
      name,
      type: info.type,
      sampleValue: info.sampleValue,
    }));

    return {
      fields,
      totalFields: fields.length,
    };
  }

  /**
   * 获取字段类型
   */
  private getFieldType(value: any): string {
    if (value === null || value === undefined) {
      return "null";
    }

    const type = typeof value;

    switch (type) {
      case "boolean":
        return "boolean";
      case "number":
        return Number.isInteger(value) ? "integer" : "number";
      case "string":
        // 尝试识别特殊格式
        if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
          return "date";
        }
        if (/^[\w-\.]+@([\w-]+\.)+[\w-]{2,4}$/.test(value)) {
          return "email";
        }
        if (/^https?:\/\//.test(value)) {
          return "url";
        }
        return "string";
      case "object":
        if (Array.isArray(value)) {
          return "array";
        }
        return "object";
      default:
        return "unknown";
    }
  }

  /**
   * 创建拉取配置
   */
  async createFetchConfig(
    createFetchConfigDto: CreateFetchConfigDto
  ): Promise<FetchConfig> {
    const { sessionId, name, fieldAnnotations, ...configData } =
      createFetchConfigDto;

    // 记录 queryParams 的键顺序
    if (configData.queryParams) {
      const keys = Object.keys(configData.queryParams);
      this.logger.log(`保存配置 - queryParams 键顺序: ${keys.join(", ")}`);
      this.logger.log(
        `保存配置 - queryParams 内容: ${JSON.stringify(configData.queryParams)}`
      );
    }

    // 验证会话是否存在
    const session = await this.dataSessionRepository.findOne({
      where: { id: sessionId },
    });

    if (!session) {
      throw new NotFoundException(`会话 ${sessionId} 不存在`);
    }

    // 如果提供了名称，更新会话名称
    if (name && name.trim()) {
      session.name = name.trim();
      await this.dataSessionRepository.save(session);
    }

    // 处理字段标注
    if (fieldAnnotations && fieldAnnotations.length > 0) {
      this.logger.log(`保存 ${fieldAnnotations.length} 个字段标注`);

      // 删除现有的字段标注
      await this.dataSource
        .getRepository("FieldAnnotation")
        .delete({ sessionId });

      // 保存新的字段标注 - 使用原生SQL确保字段正确保存
      for (const annotation of fieldAnnotations) {
        await this.dataSource.query(
          `INSERT INTO field_annotations 
           (id, session_id, field_name, field_type, label, description, display_order, is_visible, mapped_name, enabled, is_custom_field, processing_code, processing_params, is_unique_key, is_indexed, created_at)
           VALUES (UUID(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
          [
            sessionId,
            annotation.fieldName,
            annotation.type || "string",
            annotation.label,
            annotation.description || null,
            annotation.displayOrder || 0,
            annotation.isVisible !== false ? 1 : 0,
            annotation.mappedName || annotation.fieldName,
            annotation.enabled ? 1 : 0,
            annotation.isCustomField ? 1 : 0,
            annotation.processingCode || null,
            annotation.processingParams
              ? JSON.stringify(annotation.processingParams)
              : null,
            annotation.isUniqueKey ? 1 : 0,
            annotation.isIndexed ? 1 : 0,
          ]
        );
      }
      this.logger.log(`成功保存 ${fieldAnnotations.length} 个字段标注`);
    }

    // 检查是否已有配置
    const existingConfig = await this.fetchConfigRepository.findOne({
      where: { sessionId },
    });

    if (existingConfig) {
      // 更新现有配置
      Object.assign(existingConfig, configData);
      return await this.fetchConfigRepository.save(existingConfig);
    } else {
      // 创建新配置
      const newConfig = this.fetchConfigRepository.create({
        sessionId,
        ...configData,
      });
      return await this.fetchConfigRepository.save(newConfig);
    }
  }

  /**
   * 获取拉取配置
   */
  async getFetchConfig(sessionId: string): Promise<FetchConfig> {
    const config = await this.fetchConfigRepository.findOne({
      where: { sessionId },
      relations: ["session"],
    });

    if (!config) {
      throw new NotFoundException(`会话 ${sessionId} 的拉取配置不存在`);
    }

    // 记录 queryParams 的键顺序
    if (config.queryParams) {
      const keys = Object.keys(config.queryParams);
      this.logger.log(`读取配置 - queryParams 键顺序: ${keys.join(", ")}`);
      this.logger.log(
        `读取配置 - queryParams 内容: ${JSON.stringify(config.queryParams)}`
      );
    }

    // 从 field_annotations 表中加载字段映射
    const annotations = await this.dataSource
      .getRepository("FieldAnnotation")
      .find({
        where: { sessionId },
      });

    this.logger.log(
      `getFetchConfig: 从数据库加载了 ${annotations.length} 个字段标注`
    );

    if (annotations.length > 0) {
      const fieldMappings: Record<
        string,
        {
          mappedName: string;
          enabled: boolean;
          type?: string;
          displayOrder?: number;
          isVisible?: boolean;
          label?: string;
          description?: string;
          isCustomField?: boolean;
          processingCode?: string;
          processingParams?: string[];
        }
      > = {};
      annotations.forEach((annotation: any) => {
        fieldMappings[annotation.fieldName] = {
          mappedName:
            annotation.mappedName || annotation.label || annotation.fieldName,
          enabled: annotation.enabled !== undefined ? annotation.enabled : true,
          type: annotation.fieldType,
          displayOrder: annotation.displayOrder,
          isVisible:
            annotation.isVisible !== undefined ? annotation.isVisible : true,
          label: annotation.label,
          description: annotation.description,
          isCustomField: annotation.isCustomField || false,
          processingCode: annotation.processingCode,
          processingParams: annotation.processingParams
            ? typeof annotation.processingParams === "string"
              ? JSON.parse(annotation.processingParams)
              : annotation.processingParams
            : [],
        };
        this.logger.log(
          `  - 字段 ${annotation.fieldName}: enabled=${annotation.enabled}, mappedName=${annotation.mappedName || annotation.label || annotation.fieldName}, hasProcessing=${!!annotation.processingCode}`
        );
      });
      config.fieldMappings = fieldMappings;
      this.logger.log(
        `加载字段映射，共 ${Object.keys(fieldMappings).length} 个字段，其中 ${Object.values(fieldMappings).filter((m) => m.processingCode).length} 个有处理代码`
      );
    } else {
      this.logger.warn("getFetchConfig: 没有找到字段标注，将存储所有字段");
    }

    return config;
  }

  /**
   * 执行正式数据拉取
   */
  async executeFetch(executeFetchDto: ExecuteFetchDto): Promise<{
    success: boolean;
    message: string;
    sessionId: string;
    totalRecords?: number;
    pagesProcessed?: number;
  }> {
    const { sessionId, rebuildTable } = executeFetchDto;

    this.logger.log(
      `开始执行正式数据拉取，会话ID: ${sessionId}${rebuildTable ? "，将清空并重建表结构" : ""}`
    );

    try {
      // 使用 DataFetchExecutorService 执行拉取
      const result = await this.dataFetchExecutorService.executeFetch(
        sessionId,
        { rebuildTable: rebuildTable === true }
      );

      return {
        success: result.success,
        message: result.success
          ? `数据拉取完成，共获得 ${result.totalRecords} 条记录`
          : `数据拉取失败: ${result.error}`,
        sessionId: result.sessionId,
        totalRecords: result.totalRecords,
        pagesProcessed: result.totalPages,
      };
    } catch (error) {
      this.logger.error(`数据拉取失败: ${error.message}`, error.stack);

      return {
        success: false,
        message: `数据拉取失败: ${error.message}`,
        sessionId,
        totalRecords: 0,
        pagesProcessed: 0,
      };
    }
  }

  /**
   * 获取拉取状态
   */
  async getFetchStatus(sessionId: string): Promise<{
    status: "pending" | "running" | "completed" | "failed";
    progress?: number;
    totalPages?: number;
    completedPages?: number;
    totalRecords?: number;
    error?: string;
  }> {
    // 检查会话是否存在
    const session = await this.dataSessionRepository.findOne({
      where: { id: sessionId },
    });

    if (!session) {
      throw new NotFoundException(`会话 ${sessionId} 不存在`);
    }

    // 检查是否有数据表
    const tableSchema = await this.dataTableSchemaRepository.findOne({
      where: { sessionId },
    });

    if (!tableSchema) {
      return { status: "pending" };
    }

    try {
      // 查询数据记录数
      const result = await this.dataSource.query(
        `SELECT COUNT(*) as count FROM \`${tableSchema.tableName}\``
      );
      const totalRecords = parseInt(result[0]?.count || 0);

      return {
        status: totalRecords > 0 ? "completed" : "pending",
        totalRecords,
      };
    } catch (error) {
      return {
        status: "failed",
        error: error.message,
      };
    }
  }

  /**
   * 获取已拉取的数据
   */
  async getFetchedData(
    sessionId: string,
    page: number = 1,
    pageSize: number = 20
  ): Promise<{
    data: any[];
    pagination: {
      page: number;
      pageSize: number;
      total: number;
    };
  }> {
    // 检查数据表是否存在
    const tableSchema = await this.dataTableSchemaRepository.findOne({
      where: { sessionId },
    });

    if (!tableSchema) {
      throw new NotFoundException(`会话 ${sessionId} 的数据表不存在`);
    }

    const offset = (page - 1) * pageSize;

    try {
      // 查询总数
      const countResult = await this.dataSource.query(
        `SELECT COUNT(*) as count FROM \`${tableSchema.tableName}\``
      );
      const total = parseInt(countResult[0]?.count || 0);

      // 查询数据
      const dataResult = await this.dataSource.query(
        `SELECT * FROM \`${tableSchema.tableName}\` 
         LIMIT ? OFFSET ?`,
        [pageSize, offset]
      );

      return {
        data: dataResult,
        pagination: {
          page,
          pageSize,
          total,
        },
      };
    } catch (error) {
      this.logger.error(`查询数据失败: ${error.message}`);
      throw new BadRequestException("查询数据失败");
    }
  }

  /**
   * 清空会话动态表中的入库数据，保留表结构和字段配置
   */
  async clearFetchedData(sessionId: string): Promise<{
    clearedRecords: number;
    tableName: string;
  }> {
    const session = await this.dataSessionRepository.findOne({
      where: { id: sessionId },
    });
    if (!session) {
      throw new NotFoundException(`会话 ${sessionId} 不存在`);
    }

    const tableSchemas = await this.dataTableSchemaRepository.find({
      where: { sessionId },
    });
    if (tableSchemas.length === 0) {
      throw new NotFoundException(`会话 ${sessionId} 的数据表不存在`);
    }

    let clearedRecords = 0;
    for (const tableSchema of tableSchemas) {
      this.assertSafeTableName(tableSchema.tableName);
      const countResult = await this.dataSource.query(
        `SELECT COUNT(*) as count FROM \`${tableSchema.tableName}\``
      );
      const count = Number(countResult[0]?.count ?? 0);
      clearedRecords += Number.isFinite(count) ? count : 0;
      await this.dataSource.query(
        `TRUNCATE TABLE \`${tableSchema.tableName}\``
      );
    }

    await this.dataSessionService.calculateAndUpdateStatus(sessionId);
    this.logger.log(
      `已清空会话 ${sessionId} 的入库数据，共 ${clearedRecords} 条`
    );

    return {
      clearedRecords,
      tableName: tableSchemas[0].tableName,
    };
  }

  private assertSafeTableName(tableName: string): void {
    if (!/^[A-Za-z0-9_]+$/.test(tableName)) {
      throw new BadRequestException("数据表名无效");
    }
  }

  /**
   * 获取数据统计信息
   */
  async getDataStats(sessionId: string): Promise<{
    totalRecords: number;
    totalFields: number;
    tableSize: string;
    created: string;
    tableName: string;
  }> {
    // 检查数据表是否存在
    const tableSchema = await this.dataTableSchemaRepository.findOne({
      where: { sessionId },
    });

    if (!tableSchema) {
      throw new NotFoundException(`会话 ${sessionId} 的数据表不存在`);
    }

    try {
      // 查询总记录数
      const countResult = await this.dataSource.query(
        `SELECT COUNT(*) as count FROM \`${tableSchema.tableName}\``
      );
      const totalRecords = parseInt(countResult[0]?.count || 0);

      // 获取字段数
      const totalFields = tableSchema.fieldDefinitions
        ? Object.keys(tableSchema.fieldDefinitions).length
        : 0;

      // 查询表大小（MySQL）
      let tableSize = "N/A";
      try {
        const sizeResult = await this.dataSource.query(
          `SELECT 
             ROUND(((data_length + index_length) / 1024 / 1024), 2) AS size_mb
           FROM information_schema.tables 
           WHERE table_schema = DATABASE() 
           AND table_name = ?`,
          [tableSchema.tableName]
        );
        if (sizeResult[0]?.size_mb) {
          tableSize = `${sizeResult[0].size_mb} MB`;
        }
      } catch (error) {
        this.logger.warn(`无法获取表大小: ${error.message}`);
      }

      return {
        totalRecords,
        totalFields,
        tableSize,
        created:
          tableSchema.createdAt?.toISOString() || new Date().toISOString(),
        tableName: tableSchema.tableName,
      };
    } catch (error) {
      this.logger.error(`获取数据统计失败: ${error.message}`);
      throw new BadRequestException("获取数据统计失败");
    }
  }

  /**
   * 智能检测分页字段
   */
  private detectPaginationFields(
    queryParams: Record<string, any>,
    requestData?: any
  ): {
    hasExistingPagination: boolean;
    pageField: string;
    pageSizeField: string;
    detectedFields: string[];
  } {
    // 常见的分页字段名
    const pageFieldNames = [
      "page",
      "pageNum",
      "pageIndex",
      "p",
      "pageNo",
      "current",
      "offset",
    ];
    const sizeFieldNames = [
      "size",
      "pageSize",
      "limit",
      "_limit",
      "count",
      "rows",
      "per_page",
      "ps",
    ];

    let detectedPageField = "page";
    let detectedSizeField = "size";
    let hasExistingPagination = false;
    const detectedFields: string[] = [];

    // 检查查询参数中的分页字段
    for (const field of pageFieldNames) {
      if (queryParams.hasOwnProperty(field)) {
        detectedPageField = field;
        hasExistingPagination = true;
        detectedFields.push(field);
        break;
      }
    }

    for (const field of sizeFieldNames) {
      if (queryParams.hasOwnProperty(field)) {
        detectedSizeField = field;
        hasExistingPagination = true;
        detectedFields.push(field);
        break;
      }
    }

    // 检查请求体中的分页字段
    if (requestData && typeof requestData === "object") {
      for (const field of pageFieldNames) {
        if (requestData.hasOwnProperty(field)) {
          detectedPageField = field;
          hasExistingPagination = true;
          detectedFields.push(field);
          break;
        }
      }

      for (const field of sizeFieldNames) {
        if (requestData.hasOwnProperty(field)) {
          detectedSizeField = field;
          hasExistingPagination = true;
          detectedFields.push(field);
          break;
        }
      }
    }

    return {
      hasExistingPagination,
      pageField: detectedPageField,
      pageSizeField: detectedSizeField,
      detectedFields,
    };
  }

  /**
   * 检测建议的分页字段
   */
  private detectSuggestedPageFields(
    queryParams: Record<string, any>,
    requestData?: any
  ): string[] {
    const suggestedFields: string[] = [];
    const pageFieldNames = [
      "page",
      "pageNum",
      "pageIndex",
      "p",
      "pageNo",
      "current",
      "offset",
    ];

    // 检查查询参数中的分页字段
    for (const field of pageFieldNames) {
      if (queryParams.hasOwnProperty(field)) {
        suggestedFields.push(field);
      }
    }

    // 检查请求体中的分页字段
    if (requestData && typeof requestData === "object") {
      for (const field of pageFieldNames) {
        if (
          requestData.hasOwnProperty(field) &&
          !suggestedFields.includes(field)
        ) {
          suggestedFields.push(field);
        }
      }
    }

    return suggestedFields;
  }

  /**
   * 根据路径提取数据
   */
  private extractDataByPath(data: any, path: string): any {
    if (!path || !data) {
      return data;
    }

    try {
      // 处理复杂路径，如 [0].data.rank_list
      const pathParts = path.split(".");
      let current = data;

      for (const part of pathParts) {
        if (part.includes("[") && part.includes("]")) {
          // 处理数组索引，如 [0] 或 items[0]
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
          throw new Error(`路径 '${path}' 中的 '${part}' 不存在`);
        }
      }

      return current;
    } catch (error) {
      throw new Error(`无法按路径 '${path}' 提取数据: ${error.message}`);
    }
  }

  /**
   * 默认数据提取逻辑
   */
  private extractDataWithDefaultLogic(
    responseData: any,
    pageSize: number
  ): any[] {
    // 尝试不同的数据结构
    if (Array.isArray(responseData)) {
      return pageSize > 0 ? responseData.slice(0, pageSize) : responseData;
    } else if (responseData.data && Array.isArray(responseData.data)) {
      return pageSize > 0
        ? responseData.data.slice(0, pageSize)
        : responseData.data;
    } else if (responseData.items && Array.isArray(responseData.items)) {
      return pageSize > 0
        ? responseData.items.slice(0, pageSize)
        : responseData.items;
    } else if (responseData.results && Array.isArray(responseData.results)) {
      return pageSize > 0
        ? responseData.results.slice(0, pageSize)
        : responseData.results;
    } else if (typeof responseData === "object" && responseData !== null) {
      // 如果返回的是单个对象，包装成数组
      return [responseData];
    } else {
      this.logger.warn("响应数据格式不识别，使用原始数据");
      return [responseData];
    }
  }

  /**
   * 执行带参数引用的数据拉取
   * 支持引用多个表，循环遍历所有组合进行拉取
   */
  private async executeFetchWithReferences(
    sessionId: string,
    config: FetchConfig,
    tables: Map<string, Set<string>>
  ): Promise<{
    success: boolean;
    message: string;
    sessionId: string;
    totalRecords?: number;
    pagesProcessed?: number;
  }> {
    this.logger.log(`开始执行带参数引用的数据拉取，会话ID: ${sessionId}`);
    this.logger.log(`引用的表: ${Array.from(tables.keys()).join(", ")}`);

    // 获取所有引用表的数据
    const tableDataMap = new Map<string, any[]>();
    for (const [tableName, fields] of tables.entries()) {
      const data = await this.getReferenceTableValues(
        tableName,
        Array.from(fields)
      );
      tableDataMap.set(tableName, data);
      this.logger.log(`从表 ${tableName} 获取到 ${data.length} 条记录`);
    }

    // 生成所有可能的组合
    const combinations = this.generateCombinations(tableDataMap);
    this.logger.log(`共生成 ${combinations.length} 个数据组合，将循环拉取`);

    if (combinations.length === 0) {
      throw new BadRequestException("引用表中没有数据");
    }

    // 不使用外层事务，让每次 insertDataBatch 使用自己的事务
    // 这样可以实时看到数据插入进度
    try {
      // 第一步：使用第一个组合拉取并分析结构
      const firstCombination = combinations[0];
      const firstConfig = this.replaceVariablesInConfig(
        config,
        firstCombination
      );

      this.logger.log("拉取第一条数据进行结构分析...");

      const parsedUrl = new URL(firstConfig.apiUrl);
      const baseUrl = `${parsedUrl.protocol}//${parsedUrl.host}${parsedUrl.pathname}`;

      let requestParams: Record<string, any> = {};
      let requestData = firstConfig.data;

      parsedUrl.searchParams.forEach((value, key) => {
        requestParams[key] = value;
      });

      const normalizedQueryParams = this.normalizeQueryParams(
        firstConfig.queryParams
      );
      Object.entries(normalizedQueryParams).forEach(([key, value]) => {
        if (key && value !== undefined && value !== null) {
          requestParams[key] = value;
        }
      });

      const firstPageResponse = await this.httpClientService.request({
        url: baseUrl,
        method: firstConfig.method as any,
        headers: firstConfig.headers || {},
        params: requestParams,
        data: requestData,
        timeout: 0,
        retries: 2,
      });

      let firstPageData: any[] = [];
      const responseData = firstPageResponse.data;

      if (firstConfig.dataPath) {
        try {
          const extractedData = this.extractDataByPath(
            responseData,
            firstConfig.dataPath
          );
          if (Array.isArray(extractedData)) {
            firstPageData = extractedData;
          } else {
            firstPageData = [extractedData];
          }
        } catch (error) {
          this.logger.warn(`数据路径提取失败: ${error.message}，使用默认逻辑`);
          firstPageData = this.extractDataWithDefaultLogic(responseData, 0);
        }
      } else {
        firstPageData = this.extractDataWithDefaultLogic(responseData, 0);
      }

      if (firstPageData.length === 0) {
        throw new BadRequestException("API返回空数据");
      }

      // 创建或获取动态表
      const tableName = DynamicTableUtil.generateTableName(sessionId);
      let tableSchema = await this.dataTableSchemaRepository.findOne({
        where: { sessionId, tableName },
      });

      if (!tableSchema) {
        let fieldDefinitions =
          DynamicTableUtil.analyzeDataStructure(firstPageData);

        // 如果配置了字段映射，应用过滤和重命名
        if (
          config.fieldMappings &&
          Object.keys(config.fieldMappings).length > 0
        ) {
          fieldDefinitions = this.applyFieldMappings(
            fieldDefinitions,
            config.fieldMappings
          );
          this.logger.log(
            `应用字段映射，保留 ${Object.keys(fieldDefinitions).length} 个字段`
          );
        }

        this.logger.log(`创建动态表: ${tableName}`);
        await DynamicTableUtil.createDynamicTable(
          this.dataSource,
          tableName,
          fieldDefinitions,
          sessionId
        );

        tableSchema = this.dataTableSchemaRepository.create({
          sessionId,
          tableName,
          fieldDefinitions,
        });
        await this.dataTableSchemaRepository.save(tableSchema);
      } else {
        this.logger.log(`使用已存在的动态表: ${tableName}`);
      }

      // 插入第一条引用数据的结果（应用字段映射）
      const filteredFirstPageData = config.fieldMappings
        ? await this.filterAndRenameData(
            firstPageData,
            config.fieldMappings,
            sessionId
          )
        : firstPageData;

      await DynamicTableUtil.insertDataBatch(
        this.dataSource,
        tableName,
        filteredFirstPageData,
        sessionId
      );

      let totalRecords = firstPageData.length;
      let pagesProcessed = 1;

      // 第二步：循环处理剩余的组合
      for (let i = 1; i < combinations.length; i++) {
        const combination = combinations[i];
        const loopConfig = this.replaceVariablesInConfig(config, combination);

        this.logger.log(`处理第 ${i + 1}/${combinations.length} 个组合...`);

        try {
          // 重新构建请求参数
          let loopParams: Record<string, any> = {};
          let loopRequestData = loopConfig.data;

          const loopParsedUrl = new URL(loopConfig.apiUrl);
          loopParsedUrl.searchParams.forEach((value, key) => {
            loopParams[key] = value;
          });

          const normalizedQueryParams = this.normalizeQueryParams(
            loopConfig.queryParams
          );
          Object.entries(normalizedQueryParams).forEach(([key, value]) => {
            if (key && value !== undefined && value !== null) {
              loopParams[key] = value;
            }
          });

          const loopResponse = await this.httpClientService.request({
            url: `${loopParsedUrl.protocol}//${loopParsedUrl.host}${loopParsedUrl.pathname}`,
            method: loopConfig.method as any,
            headers: loopConfig.headers || {},
            params: loopParams,
            data: loopRequestData,
            timeout: 0,
            retries: 2,
          });

          let loopData: any[] = [];
          const loopResponseData = loopResponse.data;

          if (loopConfig.dataPath) {
            try {
              const extractedData = this.extractDataByPath(
                loopResponseData,
                loopConfig.dataPath
              );
              if (Array.isArray(extractedData)) {
                loopData = extractedData;
              } else {
                loopData = [extractedData];
              }
            } catch (error) {
              this.logger.warn(
                `第 ${i + 1} 条数据路径提取失败: ${error.message}，使用默认逻辑`
              );
              loopData = this.extractDataWithDefaultLogic(loopResponseData, 0);
            }
          } else {
            loopData = this.extractDataWithDefaultLogic(loopResponseData, 0);
          }

          if (loopData.length > 0) {
            // 应用字段映射
            const filteredLoopData = config.fieldMappings
              ? await this.filterAndRenameData(
                  loopData,
                  config.fieldMappings,
                  sessionId
                )
              : loopData;

            await DynamicTableUtil.insertDataBatch(
              this.dataSource,
              tableName,
              filteredLoopData,
              sessionId
            );
            totalRecords += loopData.length;
            pagesProcessed++;
          }

          // 添加延迟避免请求过于频繁
          await new Promise((resolve) => setTimeout(resolve, 200));
        } catch (error) {
          this.logger.warn(
            `处理第 ${i + 1} 个组合失败: ${error.message}，跳过`
          );
        }
      }

      this.logger.log(
        `带参数引用的数据拉取完成，共处理 ${pagesProcessed} 个组合，获得 ${totalRecords} 条记录`
      );

      return {
        success: true,
        message: `数据拉取完成，共获得 ${totalRecords} 条记录`,
        sessionId,
        totalRecords,
        pagesProcessed,
      };
    } catch (error) {
      this.logger.error(
        `带参数引用的数据拉取失败: ${error.message}`,
        error.stack
      );

      return {
        success: false,
        message: `数据拉取失败: ${error.message}`,
        sessionId,
        totalRecords: 0,
        pagesProcessed: 0,
      };
    }
  }

  /**
   * 解析所有字符串中的变量引用，提取所有引用的表和字段
   * 支持在字符串任意位置使用 ${tableName.fieldName}
   * 例如: "(SECUCODE=\"${a.code}.SZ\")(END_DATE='${b.date}')"
   */
  private parseAllVariableReferences(config: FetchConfig): {
    tables: Map<string, Set<string>>; // tableName -> Set<fieldName>
    hasReferences: boolean;
  } {
    const tables = new Map<string, Set<string>>();

    // 正则表达式匹配 ${tableName.fieldName}
    const variablePattern = /\$\{([^.]+)\.([^}]+)\}/g;

    const extractVariables = (value: any) => {
      if (typeof value === "string") {
        let match;
        while ((match = variablePattern.exec(value)) !== null) {
          const [, tableName, fieldName] = match;
          if (!tables.has(tableName)) {
            tables.set(tableName, new Set());
          }
          tables.get(tableName)!.add(fieldName);
        }
      } else if (typeof value === "object" && value !== null) {
        if (Array.isArray(value)) {
          value.forEach((item) => extractVariables(item));
        } else {
          Object.values(value).forEach((v) => extractVariables(v));
        }
      }
    };

    // 从所有配置字段中提取变量
    extractVariables(config.apiUrl);
    extractVariables(config.queryParams);
    extractVariables(config.headers);
    extractVariables(config.data);

    return {
      tables,
      hasReferences: tables.size > 0,
    };
  }

  /**
   * 从引用表中获取字段值
   * 支持通过会话名称或表名查找
   */
  private async getReferenceTableValues(
    tableNameOrSessionName: string,
    fields: string[]
  ): Promise<Record<string, any>[]> {
    try {
      // 首先尝试通过会话名称查找
      const session = await this.dataSessionRepository.findOne({
        where: { name: tableNameOrSessionName },
      });

      let actualTableName = tableNameOrSessionName;

      if (session) {
        // 找到会话，使用会话ID生成的表名
        const tableSchema = await this.dataTableSchemaRepository.findOne({
          where: { sessionId: session.id },
        });
        if (tableSchema) {
          actualTableName = tableSchema.tableName;
        }
      } else {
        // 没找到会话，尝试通过表名模糊匹配
        const allSchemas = await this.dataTableSchemaRepository.find();
        const tableSchema = allSchemas.find(
          (schema) =>
            schema.tableName.includes(tableNameOrSessionName) ||
            schema.tableName === tableNameOrSessionName
        );
        if (tableSchema) {
          actualTableName = tableSchema.tableName;
        }
      }

      // 执行查询
      const query = `SELECT ${fields.map((f) => `\`${f}\``).join(", ")} FROM \`${actualTableName}\``;
      this.logger.log(`执行查询: ${query}`);
      const result = await this.dataSource.query(query);

      if (result.length === 0) {
        this.logger.warn(`表 ${actualTableName} 中没有数据`);
      }

      return result;
    } catch (error) {
      this.logger.error(
        `从引用表 ${tableNameOrSessionName} 获取数据失败: ${error.message}`
      );
      throw new BadRequestException(
        `引用的会话或表 "${tableNameOrSessionName}" 不存在，或字段 [${fields.join(", ")}] 不存在`
      );
    }
  }

  /**
   * 生成所有表数据的笛卡尔积组合
   * 例如: tableA有2条记录，tableB有3条记录，则生成6个组合
   */
  private generateCombinations(
    tableDataMap: Map<string, any[]>
  ): Map<string, Record<string, any>>[] {
    const tables = Array.from(tableDataMap.entries());

    if (tables.length === 0) {
      return [];
    }

    // 递归生成笛卡尔积
    const generateCartesian = (
      index: number,
      current: Map<string, Record<string, any>>
    ): Map<string, Record<string, any>>[] => {
      if (index === tables.length) {
        return [new Map(current)];
      }

      const [tableName, tableData] = tables[index];
      const results: Map<string, Record<string, any>>[] = [];

      for (const row of tableData) {
        const newCurrent = new Map(current);
        newCurrent.set(tableName, row);
        results.push(...generateCartesian(index + 1, newCurrent));
      }

      return results;
    };

    return generateCartesian(0, new Map());
  }

  /**
   * 替换配置中的所有变量引用
   * 支持在字符串任意位置使用 ${tableName.fieldName}
   */
  private replaceVariablesInConfig(
    config: FetchConfig,
    combination: Map<string, Record<string, any>>
  ): FetchConfig {
    const newConfig = { ...config };

    // 替换 URL 中的变量
    newConfig.apiUrl = this.replaceVariablesInString(
      config.apiUrl,
      combination
    );

    // 替换查询参数中的变量
    if (config.queryParams && Array.isArray(config.queryParams)) {
      newConfig.queryParams = config.queryParams.map((param) => ({
        key: param.key,
        value: this.replaceVariablesInString(param.value, combination),
      }));
    }

    // 替换请求头中的变量
    if (config.headers) {
      newConfig.headers = {};
      for (const [key, value] of Object.entries(config.headers)) {
        newConfig.headers[key] = this.replaceVariablesInString(
          value,
          combination
        );
      }
    }

    // 替换请求体中的变量
    if (config.data) {
      newConfig.data = this.replaceVariablesInValue(config.data, combination);
    }

    return newConfig;
  }

  /**
   * 替换字符串中的所有变量引用
   * 支持: "(SECUCODE=\"${a.code}.SZ\")(END_DATE='${b.date}')"
   */
  private replaceVariablesInString(
    str: string,
    combination: Map<string, Record<string, any>>
  ): string {
    if (!str || typeof str !== "string") {
      return str;
    }

    let result = str;
    const variablePattern = /\$\{([^.]+)\.([^}]+)\}/g;

    result = result.replace(variablePattern, (match, tableName, fieldName) => {
      const tableData = combination.get(tableName);
      if (
        tableData &&
        tableData[fieldName] !== undefined &&
        tableData[fieldName] !== null
      ) {
        return String(tableData[fieldName]);
      }
      // 如果找不到对应的值，保留原始变量
      this.logger.warn(`变量 ${match} 未找到对应的值`);
      return match;
    });

    return result;
  }

  /**
   * 替换任意类型值中的变量引用
   */
  private replaceVariablesInValue(
    value: any,
    combination: Map<string, Record<string, any>>
  ): any {
    if (typeof value === "string") {
      return this.replaceVariablesInString(value, combination);
    } else if (Array.isArray(value)) {
      return value.map((item) =>
        this.replaceVariablesInValue(item, combination)
      );
    } else if (typeof value === "object" && value !== null) {
      const result: any = {};
      for (const [key, val] of Object.entries(value)) {
        result[key] = this.replaceVariablesInValue(val, combination);
      }
      return result;
    }
    return value;
  }

  /**
   * 应用字段映射：过滤和重命名字段
   */
  private applyFieldMappings(
    fieldDefinitions: any,
    fieldMappings: Record<string, { mappedName: string; enabled: boolean }>
  ): any {
    const result: any = {};

    for (const [originalName, definition] of Object.entries(fieldDefinitions)) {
      const mapping = fieldMappings[originalName];

      // 如果字段被禁用，跳过
      if (mapping && !mapping.enabled) {
        continue;
      }

      // 使用映射后的名称，如果没有映射则使用原名称
      const mappedName = mapping?.mappedName || originalName;
      result[mappedName] = definition;
    }

    return result;
  }

  /**
   * 根据字段映射过滤、重命名和处理数据
   */
  private async filterAndRenameData(
    data: any[],
    fieldMappings: Record<string, { mappedName: string; enabled: boolean }>,
    sessionId?: string
  ): Promise<any[]> {
    this.logger.log(
      `filterAndRenameData: 开始处理数据，sessionId: ${sessionId}`
    );
    this.logger.log(
      `filterAndRenameData: fieldMappings 数量: ${fieldMappings ? Object.keys(fieldMappings).length : 0}`
    );

    if (fieldMappings) {
      this.logger.log(
        `filterAndRenameData: fieldMappings 内容: ${JSON.stringify(fieldMappings)}`
      );
    }

    this.logger.log(
      `filterAndRenameData: 开始过滤数据，字段映射数量: ${Object.keys(fieldMappings).length}`
    );

    // 获取字段处理配置
    let processingConfigs: FieldProcessingConfig[] = [];
    if (sessionId) {
      try {
        const annotations = await this.dataSource
          .getRepository("FieldAnnotation")
          .find({
            where: { sessionId },
          });

        processingConfigs = annotations
          .filter(
            (annotation: any) =>
              annotation.processingCode &&
              annotation.processingCode.trim() &&
              annotation.enabled
          )
          .map((annotation: any) => {
            const config = {
              fieldName: annotation.mappedName || annotation.fieldName,
              processingCode: annotation.processingCode,
              processingParams: annotation.processingParams
                ? typeof annotation.processingParams === "string"
                  ? JSON.parse(annotation.processingParams)
                  : annotation.processingParams
                : [],
              isCustomField: annotation.isCustomField || false,
            };

            this.logger.log(
              `加载字段处理配置: ${config.fieldName}, 自定义字段: ${config.isCustomField}, 参数: [${config.processingParams.join(", ")}]`
            );
            return config;
          });

        this.logger.log(
          `filterAndRenameData: 找到 ${processingConfigs.length} 个字段处理配置`
        );
      } catch (error) {
        this.logger.warn(`获取字段处理配置失败: ${error.message}`);
      }
    }

    const result = data
      .map((item) => {
        const newItem: any = {};

        // 第一步：处理需要JS处理的字段（自定义字段）
        if (processingConfigs.length > 0) {
          try {
            this.logger.log(
              `处理数据行，原始字段: ${Object.keys(item).join(", ")}`
            );
            this.logger.log(
              `处理配置: ${processingConfigs.map((c) => `${c.fieldName}(${c.processingParams.join(",")})`).join(", ")}`
            );

            const processedItem = this.fieldProcessorService.processDataRow(
              item, // 使用原始数据作为处理输入
              processingConfigs
            );

            this.logger.log(
              `处理结果字段: ${Object.keys(processedItem).join(", ")}`
            );

            // 将处理结果添加到新项目中
            for (const config of processingConfigs) {
              if (processedItem.hasOwnProperty(config.fieldName)) {
                newItem[config.fieldName] = processedItem[config.fieldName];
                this.logger.log(
                  `添加处理字段: ${config.fieldName} = ${processedItem[config.fieldName]}`
                );
              }
            }
          } catch (error) {
            this.logger.error(`字段处理失败: ${error.message}`);
          }
        }

        // 第二步：过滤和重命名原始字段（非自定义字段）
        if (fieldMappings && Object.keys(fieldMappings).length > 0) {
          // 有字段映射配置时，只处理映射中的字段
          for (const [originalName, value] of Object.entries(item)) {
            const mapping = fieldMappings[originalName];

            // 如果字段不在映射中，跳过
            if (!mapping) {
              continue;
            }

            // 如果字段被禁用，跳过
            if (!mapping.enabled) {
              continue;
            }

            // 使用映射后的名称
            const mappedName = mapping.mappedName || originalName;

            // 避免覆盖已处理的自定义字段
            if (!newItem.hasOwnProperty(mappedName)) {
              newItem[mappedName] = value;
              this.logger.log(
                `添加原始字段: ${originalName} -> ${mappedName} = ${value}`
              );
            }
          }
        } else {
          // 没有字段映射配置时，保留所有原始字段
          this.logger.warn("没有字段映射配置，保留所有原始字段");
          for (const [originalName, value] of Object.entries(item)) {
            if (!newItem.hasOwnProperty(originalName)) {
              newItem[originalName] = value;
            }
          }
        }

        return newItem;
      })
      .filter((item) => Object.keys(item).length > 0); // 过滤掉空对象

    this.logger.log(
      `filterAndRenameData: 过滤前数据数量: ${data.length}, 过滤后数据数量: ${result.length}`
    );
    if (result.length > 0) {
      this.logger.log(
        `filterAndRenameData: 过滤后的字段: ${Object.keys(result[0]).join(", ")}`
      );
    }

    return result;
  }

  /**
   * 规范化查询参数，将数组格式转换为对象格式（用于发送请求）
   */
  private normalizeQueryParams(
    queryParams: Array<{ key: string; value: string }> | undefined
  ): Record<string, string> {
    if (!queryParams || !Array.isArray(queryParams)) {
      return {};
    }

    const result: Record<string, string> = {};
    queryParams.forEach((param) => {
      if (param.key && param.value !== undefined && param.value !== null) {
        result[param.key] = param.value;
      }
    });
    return result;
  }

  /**
   * 验证字段处理代码
   */
  validateProcessingCode(code: string): { valid: boolean; error?: string } {
    return this.fieldProcessorService.validateProcessingCode(code);
  }

  /**
   * 测试字段处理代码
   */
  testProcessingCode(
    code: string,
    params: string[],
    testData: Record<string, any>
  ): { success: boolean; result?: any; error?: string } {
    try {
      const config = {
        fieldName: "test_field",
        processingCode: code,
        processingParams: params,
      };

      const result = this.fieldProcessorService.processDataRow(testData, [
        config,
      ]);

      return {
        success: true,
        result: result.test_field,
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * 获取字段处理代码示例
   */
  getProcessingCodeExamples() {
    return this.fieldProcessorService.getCodeExamples();
  }

  /**
   * 获取curl命令示例
   */
  getCurlExamples(): string[] {
    return this.curlParserService.generateCurlExamples();
  }
}
