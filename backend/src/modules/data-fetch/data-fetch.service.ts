import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource } from "typeorm";
import { HttpClientService } from "../../common/http-client";
import { CurlParserService } from "../../common/utils";
import { DynamicTableUtil } from "../../common/database-utils";
import { FetchConfig } from "../../entities/fetch-config.entity";
import { DataSession } from "../../entities/data-session.entity";
import { DataTableSchema } from "../../entities/data-table-schema.entity";
import {
  SmokeTestDto,
  ParseCurlDto,
  CreateFetchConfigDto,
  ExecuteFetchDto,
} from "./dto";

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
    @InjectRepository(FetchConfig)
    private readonly fetchConfigRepository: Repository<FetchConfig>,
    @InjectRepository(DataSession)
    private readonly dataSessionRepository: Repository<DataSession>,
    @InjectRepository(DataTableSchema)
    private readonly dataTableSchemaRepository: Repository<DataTableSchema>,
    private readonly dataSource: DataSource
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
        timeout: 30000, // 30秒超时
        retries: 2, // 冒烟测试重试2次
      });

      const responseTime = Date.now() - startTime;

      // 处理响应数据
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
            sampleData = pageSize
              ? extractedData.slice(0, pageSize)
              : extractedData;
          } else {
            sampleData = [extractedData];
          }
        } catch (error) {
          this.logger.warn(`数据路径提取失败: ${error.message}，使用默认逻辑`);
          sampleData = this.extractDataWithDefaultLogic(
            responseData,
            pageSize || 0
          );
        }
      } else {
        sampleData = this.extractDataWithDefaultLogic(
          responseData,
          pageSize || 0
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

      // 保存新的字段标注
      const annotationEntities = fieldAnnotations.map((annotation) => ({
        sessionId,
        fieldName: annotation.fieldName,
        fieldType: annotation.type || "string",
        label: annotation.label,
        description: annotation.description,
        displayOrder: annotation.displayOrder,
        isVisible: annotation.isVisible !== false, // 默认为 true
        mappedName: annotation.mappedName,
        enabled: annotation.enabled,
        createdAt: new Date(),
      }));

      await this.dataSource
        .getRepository("FieldAnnotation")
        .save(annotationEntities);
      this.logger.log(`成功保存 ${annotationEntities.length} 个字段标注`);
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
        { mappedName: string; enabled: boolean }
      > = {};
      annotations.forEach((annotation: any) => {
        fieldMappings[annotation.fieldName] = {
          mappedName: annotation.mappedName || annotation.label,
          enabled: annotation.enabled !== undefined ? annotation.enabled : true,
        };
        this.logger.log(
          `  - 字段 ${annotation.fieldName}: enabled=${annotation.enabled}, mappedName=${annotation.mappedName || annotation.label}`
        );
      });
      config.fieldMappings = fieldMappings;
      this.logger.log(
        `加载字段映射，共 ${Object.keys(fieldMappings).length} 个字段`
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
    const { sessionId } = executeFetchDto;

    this.logger.log(`开始执行正式数据拉取，会话ID: ${sessionId}`);

    // 获取拉取配置
    const config = await this.getFetchConfig(sessionId);

    // 检查配置中是否有变量引用（${tableName.fieldName}）
    const variableInfo = this.parseAllVariableReferences(config);
    if (variableInfo.hasReferences) {
      return await this.executeFetchWithReferences(
        sessionId,
        config,
        variableInfo.tables
      );
    }

    // 不使用外层事务，让每次 insertDataBatch 使用自己的事务
    // 这样可以实时看到数据插入进度
    try {
      // 第一步：拉取第一页数据分析结构
      this.logger.log("拉取第一页数据进行结构分析...");

      // 解析URL并保留原有查询参数
      const parsedUrl = new URL(config.apiUrl);
      const baseUrl = `${parsedUrl.protocol}//${parsedUrl.host}${parsedUrl.pathname}`;

      // 准备请求参数
      let requestParams: Record<string, any> = {};
      let requestData = config.data;

      // 保留原URL中的所有查询参数
      parsedUrl.searchParams.forEach((value, key) => {
        requestParams[key] = value;
      });

      // 添加配置中保存的查询参数（保持顺序）
      const normalizedQueryParams = this.normalizeQueryParams(
        config.queryParams
      );
      Object.entries(normalizedQueryParams).forEach(([key, value]) => {
        if (key && value !== undefined && value !== null) {
          requestParams[key] = value;
        }
      });

      // 处理分页参数（如果启用分页）
      let startPageValue = 1; // 默认初始值
      if (config.enablePagination && config.pageField) {
        // 从配置中获取分页字段的当前值作为初始值
        if (config.method === "GET") {
          // GET请求：从 queryParams 中获取
          const normalizedParams = this.normalizeQueryParams(
            config.queryParams
          );
          if (normalizedParams[config.pageField]) {
            startPageValue = parseInt(normalizedParams[config.pageField]) || 1;
          } else if (requestParams[config.pageField]) {
            startPageValue = parseInt(requestParams[config.pageField]) || 1;
          }
        } else if (config.method === "POST" && requestData) {
          // POST请求：从请求体中获取
          if (
            typeof requestData === "object" &&
            requestData !== null &&
            requestData[config.pageField]
          ) {
            startPageValue = parseInt(requestData[config.pageField]) || 1;
          }
        }

        if (config.method === "GET") {
          // GET 请求：分页参数放在 URL 查询参数中
          requestParams[config.pageField] = startPageValue;

          // 只有在配置了pageSize时才设置页大小参数
          if (config.pageSize) {
            const sizeFields = [
              "size",
              "pageSize",
              "limit",
              "count",
              "rows",
              "per_page",
            ];
            const sizeField =
              sizeFields.find(
                (field) =>
                  parsedUrl.searchParams.has(field) ||
                  (requestData && requestData[field])
              ) || "size";
            requestParams[sizeField] = config.pageSize;
          }
        } else if (config.method === "POST" && requestData) {
          // POST 请求：分页参数可能在请求体中
          if (typeof requestData === "object" && requestData !== null) {
            requestData = {
              ...requestData,
              [config.pageField]: startPageValue,
            };

            // 只有在配置了pageSize时才设置页大小参数
            if (config.pageSize) {
              const sizeFields = [
                "size",
                "pageSize",
                "limit",
                "count",
                "rows",
                "per_page",
              ];
              const sizeField =
                sizeFields.find((field) => requestData[field]) || "size";
              requestData[sizeField] = config.pageSize;
            }
          }
        }
      }

      this.logger.log(
        `检测到分页字段 ${config.pageField} 的初始值: ${startPageValue}`
      );
      this.logger.log(`第1页请求参数 - URL: ${baseUrl}`);
      this.logger.log(`第1页请求参数 - Method: ${config.method}`);
      this.logger.log(
        `第1页请求参数 - Headers: ${JSON.stringify(config.headers || {})}`
      );
      this.logger.log(
        `第1页请求参数 - Params: ${JSON.stringify(requestParams)}`
      );
      this.logger.log(`第1页请求参数 - Data: ${JSON.stringify(requestData)}`);

      const firstPageResponse = await this.httpClientService.request({
        url: baseUrl,
        method: config.method as any,
        headers: config.headers || {},
        params: requestParams,
        data: requestData,
        timeout: 0, // 不超时
        retries: 2,
      });

      this.logger.log(`第1页响应状态: ${firstPageResponse.status}`);
      this.logger.log(`第1页响应数据类型: ${typeof firstPageResponse.data}`);

      // 处理第一页数据
      let firstPageData: any[] = [];
      const responseData = firstPageResponse.data;

      // 如果指定了 dataPath，使用路径提取数据
      if (config.dataPath) {
        try {
          const extractedData = this.extractDataByPath(
            responseData,
            config.dataPath
          );
          if (Array.isArray(extractedData)) {
            firstPageData = extractedData;
          } else {
            firstPageData = [extractedData];
          }
        } catch (error) {
          this.logger.warn(`数据路径提取失败: ${error.message}，使用默认逻辑`);
          firstPageData = this.extractDataWithDefaultLogic(responseData, 0); // 不限制数据数量
        }
      } else {
        firstPageData = this.extractDataWithDefaultLogic(responseData, 0); // 不限制数据数量
      }

      this.logger.log(`第1页提取到数据数量: ${firstPageData.length}`);

      if (firstPageData.length === 0) {
        throw new BadRequestException("API返回空数据");
      }

      // 检查是否已存在数据表结构
      const tableName = DynamicTableUtil.generateTableName(sessionId);
      let tableSchema = await this.dataTableSchemaRepository.findOne({
        where: { sessionId, tableName },
      });

      if (!tableSchema) {
        // 第一次拉取：分析数据结构并创建动态表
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

        // 保存表结构信息
        tableSchema = this.dataTableSchemaRepository.create({
          sessionId,
          tableName,
          fieldDefinitions,
        });
        await this.dataTableSchemaRepository.save(tableSchema);
      } else {
        this.logger.log(`使用已存在的动态表: ${tableName}`);
      }

      // 插入第一页数据（应用字段映射）
      this.logger.log(
        `准备插入第一页数据，原始数据数量: ${firstPageData.length}`
      );
      this.logger.log(
        `config.fieldMappings 是否存在: ${!!config.fieldMappings}`
      );

      const filteredFirstPageData = config.fieldMappings
        ? this.filterAndRenameData(firstPageData, config.fieldMappings)
        : firstPageData;

      this.logger.log(
        `过滤后的第一页数据数量: ${filteredFirstPageData.length}`
      );

      await DynamicTableUtil.insertDataBatch(
        this.dataSource,
        tableName,
        filteredFirstPageData,
        sessionId
      );

      // 查询实际插入的记录数（因为可能有重复数据被跳过）
      let totalRecordsResult = await this.dataSource.query(
        `SELECT COUNT(*) as count FROM \`${tableName}\` WHERE session_id = ?`,
        [sessionId]
      );
      let totalRecords = parseInt(totalRecordsResult[0]?.count || 0);
      let pagesProcessed = 1;

      // 第二步：根据配置拉取剩余数据
      if (config.enablePagination && config.pageField) {
        // 分页拉取模式：持续拉取直到没有更多数据
        const paginationType = config.paginationType || "page";
        const pageSize = config.pageSize || 20;
        let currentPageIndex = 2; // 页码索引，从2开始（第1页已经拉取）
        const maxPages = 1000; // 防止无限拉取

        while (currentPageIndex <= maxPages) {
          this.logger.log(`拉取第 ${currentPageIndex} 页数据...`);

          // 重新构建分页参数，保留原有查询参数和配置中的查询参数
          let pageParams = { ...requestParams };
          let pageRequestData = config.data;

          // 确保配置中的查询参数也包含在分页请求中（保持顺序）
          const normalizedQueryParams = this.normalizeQueryParams(
            config.queryParams
          );
          Object.entries(normalizedQueryParams).forEach(([key, value]) => {
            if (key && value !== undefined && value !== null) {
              pageParams[key] = value;
            }
          });

          // 根据分页方式计算分页参数值
          let pageFieldValue;
          if (paginationType === "offset") {
            // 索引方式：使用步长计算偏移量
            const stepSize = config.stepSize || pageSize;
            pageFieldValue = (currentPageIndex - 1) * stepSize;
          } else {
            // 页码方式：直接递增页码
            pageFieldValue = currentPageIndex;
          }

          if (config.method === "GET") {
            pageParams[config.pageField] = pageFieldValue;
          } else if (config.method === "POST" && pageRequestData) {
            if (
              typeof pageRequestData === "object" &&
              pageRequestData !== null
            ) {
              pageRequestData = {
                ...pageRequestData,
                [config.pageField]: pageFieldValue,
              };
            }
          }

          this.logger.log(`第${currentPageIndex}页请求参数 - URL: ${baseUrl}`);
          this.logger.log(
            `第${currentPageIndex}页请求参数 - Method: ${config.method}`
          );
          this.logger.log(
            `第${currentPageIndex}页请求参数 - Headers: ${JSON.stringify(config.headers || {})}`
          );
          this.logger.log(
            `第${currentPageIndex}页请求参数 - Params: ${JSON.stringify(pageParams)}`
          );
          this.logger.log(
            `第${currentPageIndex}页请求参数 - Data: ${JSON.stringify(pageRequestData)}`
          );

          const pageResponse = await this.httpClientService.request({
            url: baseUrl,
            method: config.method as any,
            headers: config.headers || {},
            params: pageParams,
            data: pageRequestData,
            timeout: 0, // 不超时
            retries: 2,
          });

          this.logger.log(
            `第${currentPageIndex}页响应状态: ${pageResponse.status}`
          );
          this.logger.log(
            `第${currentPageIndex}页响应数据类型: ${typeof pageResponse.data}`
          );

          let pageData: any[] = [];
          const pageResponseData = pageResponse.data;

          // 如果指定了 dataPath，使用路径提取数据
          if (config.dataPath) {
            try {
              const extractedData = this.extractDataByPath(
                pageResponseData,
                config.dataPath
              );
              if (Array.isArray(extractedData)) {
                pageData = extractedData;
              } else {
                pageData = [extractedData];
              }
            } catch (error) {
              this.logger.warn(
                `第 ${currentPageIndex} 页数据路径提取失败: ${error.message}，使用默认逻辑`
              );
              pageData = this.extractDataWithDefaultLogic(pageResponseData, 0); // 不限制数据数量
            }
          } else {
            pageData = this.extractDataWithDefaultLogic(pageResponseData, 0); // 不限制数据数量
          }

          this.logger.log(
            `第${currentPageIndex}页提取到数据数量: ${pageData.length}`
          );

          if (pageData.length === 0) {
            this.logger.log(`第 ${currentPageIndex} 页无数据，停止拉取`);
            break;
          }

          try {
            // 应用字段映射
            this.logger.log(
              `第${currentPageIndex}页：原始数据数量: ${pageData.length}`
            );

            const filteredPageData = config.fieldMappings
              ? this.filterAndRenameData(pageData, config.fieldMappings)
              : pageData;

            this.logger.log(
              `第${currentPageIndex}页：过滤后数据数量: ${filteredPageData.length}`
            );

            await DynamicTableUtil.insertDataBatch(
              this.dataSource,
              tableName,
              filteredPageData,
              sessionId
            );

            // 重新查询实际的记录数
            const currentRecordsResult = await this.dataSource.query(
              `SELECT COUNT(*) as count FROM \`${tableName}\` WHERE session_id = ?`,
              [sessionId]
            );
            totalRecords = parseInt(currentRecordsResult[0]?.count || 0);
            pagesProcessed++;
            currentPageIndex++;

            // 如果配置了pageSize，则根据页大小判断是否为最后一页
            if (config.pageSize && pageData.length < config.pageSize) {
              this.logger.log(
                `第 ${currentPageIndex - 1} 页数据不足，判断为最后一页`
              );
              break;
            }
            // 如果没有配置 pageSize，则依赖于 pageData.length === 0 的判断来停止拉取

            // 添加延迟避免请求过于频繁
            await new Promise((resolve) => setTimeout(resolve, 200));
          } catch (error) {
            this.logger.warn(
              `第 ${currentPageIndex} 页拉取失败，停止拉取: ${error.message}`
            );
            break;
          }
        }
      }

      this.logger.log(
        `数据拉取完成，共处理 ${pagesProcessed} 页，获得 ${totalRecords} 条记录`
      );

      return {
        success: true,
        message: `数据拉取完成，共获得 ${totalRecords} 条记录`,
        sessionId,
        totalRecords,
        pagesProcessed,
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
        ? this.filterAndRenameData(firstPageData, config.fieldMappings)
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
              ? this.filterAndRenameData(loopData, config.fieldMappings)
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
   * 根据字段映射过滤和重命名数据
   */
  private filterAndRenameData(
    data: any[],
    fieldMappings: Record<string, { mappedName: string; enabled: boolean }>
  ): any[] {
    if (!fieldMappings || Object.keys(fieldMappings).length === 0) {
      this.logger.warn("filterAndRenameData: 没有字段映射，返回原始数据");
      return data;
    }

    this.logger.log(
      `filterAndRenameData: 开始过滤数据，字段映射数量: ${Object.keys(fieldMappings).length}`
    );
    this.logger.log(
      `filterAndRenameData: 字段映射详情: ${JSON.stringify(fieldMappings)}`
    );

    const result = data
      .map((item) => {
        const newItem: any = {};

        for (const [originalName, value] of Object.entries(item)) {
          const mapping = fieldMappings[originalName];

          // 如果字段被禁用，跳过
          if (mapping && !mapping.enabled) {
            this.logger.log(
              `filterAndRenameData: 跳过禁用字段 ${originalName}`
            );
            continue;
          }

          // 使用映射后的名称
          const mappedName = mapping?.mappedName || originalName;
          newItem[mappedName] = value;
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
   * 获取curl命令示例
   */
  getCurlExamples(): string[] {
    return this.curlParserService.generateCurlExamples();
  }
}
