import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource } from "typeorm";
import { Tool } from "../../entities/tool.entity";
import {
  ToolParameter,
  ParameterType,
  FilterOperator,
} from "../../entities/tool-parameter.entity";
import {
  ToolInvocation,
  InvocationStatus,
} from "../../entities/tool-invocation.entity";
import { DataSession } from "../../entities/data-session.entity";
import { DataTableSchema } from "../../entities/data-table-schema.entity";
import { CreateToolDto, CreateToolParameterDto } from "./dto/create-tool.dto";
import { UpdateToolDto } from "./dto/update-tool.dto";
import { TestToolDto, TestToolResult } from "./dto/test-tool.dto";
import { InvokeToolDto, InvokeToolResult } from "./dto/invoke-tool.dto";
import {
  FilterCondition,
  DataAnalysisService,
} from "../data-analysis/data-analysis.service";

@Injectable()
export class ToolService {
  private readonly logger = new Logger(ToolService.name);

  constructor(
    @InjectRepository(Tool)
    private readonly toolRepository: Repository<Tool>,
    @InjectRepository(ToolParameter)
    private readonly parameterRepository: Repository<ToolParameter>,
    @InjectRepository(ToolInvocation)
    private readonly invocationRepository: Repository<ToolInvocation>,
    @InjectRepository(DataSession)
    private readonly sessionRepository: Repository<DataSession>,
    @InjectRepository(DataTableSchema)
    private readonly schemaRepository: Repository<DataTableSchema>,
    private readonly dataSource: DataSource,
    private readonly dataAnalysisService: DataAnalysisService
  ) {}

  /**
   * 创建工具
   * @param dto 创建工具的数据传输对象
   * @returns 创建的工具实体
   */
  async createTool(dto: CreateToolDto): Promise<Tool> {
    // 验证会话存在
    const session = await this.sessionRepository.findOne({
      where: { id: dto.sessionId },
    });

    if (!session) {
      throw new NotFoundException(`会话 ${dto.sessionId} 不存在`);
    }

    // 验证工具名称不为空
    if (!dto.name || dto.name.trim() === "") {
      throw new BadRequestException("工具名称不能为空");
    }

    // 生成唯一端点路径
    const endpointPath = await this.generateEndpointPath(
      dto.sessionId,
      dto.name
    );

    // 使用事务创建工具和参数
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 创建工具实体
      const tool = this.toolRepository.create({
        sessionId: dto.sessionId,
        name: dto.name.trim(),
        description: dto.description || null,
        endpointPath,
        isEnabled: true,
      });

      const savedTool = await queryRunner.manager.save(Tool, tool);

      // 如果有参数配置，创建参数
      if (dto.parameters && dto.parameters.length > 0) {
        const parameters = await this.createParameters(
          savedTool.id,
          dto.sessionId,
          dto.parameters,
          queryRunner.manager
        );
        savedTool.parameters = parameters;
      } else {
        savedTool.parameters = [];
      }

      await queryRunner.commitTransaction();

      this.logger.log(`工具创建成功: ${savedTool.id}, 端点: ${endpointPath}`);
      return savedTool;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(`创建工具失败: ${error.message}`, error.stack);
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 更新工具
   * @param toolId 工具ID
   * @param dto 更新工具的数据传输对象
   * @returns 更新后的工具实体
   */
  async updateTool(toolId: string, dto: UpdateToolDto): Promise<Tool> {
    // 获取现有工具
    const tool = await this.toolRepository.findOne({
      where: { id: toolId },
      relations: ["parameters"],
    });

    if (!tool) {
      throw new NotFoundException(`工具 ${toolId} 不存在`);
    }

    // 使用事务更新工具和参数
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 更新基本信息
      if (dto.name !== undefined) {
        if (!dto.name || dto.name.trim() === "") {
          throw new BadRequestException("工具名称不能为空");
        }
        tool.name = dto.name.trim();
      }

      if (dto.description !== undefined) {
        tool.description = dto.description || null;
      }

      // 保存工具基本信息
      await queryRunner.manager.save(Tool, tool);

      // 如果提供了参数配置，更新参数
      if (dto.parameters !== undefined) {
        // 删除现有参数
        await queryRunner.manager.delete(ToolParameter, { toolId });

        // 创建新参数
        if (dto.parameters.length > 0) {
          const newParameters: CreateToolParameterDto[] = dto.parameters.map(
            (p) => ({
              name: p.name!,
              type: p.type!,
              mappedField: p.mappedField!,
              operator: p.operator!,
              isRequired: p.isRequired,
              defaultValue: p.defaultValue,
              description: p.description,
              displayOrder: p.displayOrder,
              fuzzySearchEnabled: p.fuzzySearchEnabled,
            })
          );

          tool.parameters = await this.createParameters(
            toolId,
            tool.sessionId,
            newParameters,
            queryRunner.manager
          );
        } else {
          tool.parameters = [];
        }
      }

      await queryRunner.commitTransaction();

      this.logger.log(`工具更新成功: ${toolId}`);
      return tool;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(`更新工具失败: ${error.message}`, error.stack);
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 删除工具
   * @param toolId 工具ID
   */
  async deleteTool(toolId: string): Promise<void> {
    const tool = await this.toolRepository.findOne({
      where: { id: toolId },
    });

    if (!tool) {
      throw new NotFoundException(`工具 ${toolId} 不存在`);
    }

    // 由于配置了级联删除，删除工具会自动删除关联的参数和调用记录
    await this.toolRepository.remove(tool);

    this.logger.log(`工具删除成功: ${toolId}`);
  }

  /**
   * 获取会话的工具列表
   * @param sessionId 会话ID
   * @returns 工具列表
   */
  async getToolsBySession(sessionId: string): Promise<Tool[]> {
    // 验证会话存在
    const session = await this.sessionRepository.findOne({
      where: { id: sessionId },
    });

    if (!session) {
      throw new NotFoundException(`会话 ${sessionId} 不存在`);
    }

    const tools = await this.toolRepository.find({
      where: { sessionId },
      relations: ["parameters"],
      order: { createdAt: "DESC" },
    });

    // 为每个工具添加最后调用时间和调用次数
    for (const tool of tools) {
      const lastInvocation = await this.invocationRepository.findOne({
        where: { toolId: tool.id },
        order: { invokedAt: "DESC" },
      });

      const invocationCount = await this.invocationRepository.count({
        where: { toolId: tool.id },
      });

      (tool as any).lastInvokedAt = lastInvocation?.invokedAt || null;
      (tool as any).invocationCount = invocationCount;
    }

    return tools;
  }

  /**
   * 获取工具详情
   * @param toolId 工具ID
   * @returns 工具实体
   */
  async getToolById(toolId: string): Promise<Tool> {
    const tool = await this.toolRepository.findOne({
      where: { id: toolId },
      relations: ["parameters"],
    });

    if (!tool) {
      throw new NotFoundException(`工具 ${toolId} 不存在`);
    }

    // 添加最后调用时间和调用次数
    const lastInvocation = await this.invocationRepository.findOne({
      where: { toolId: tool.id },
      order: { invokedAt: "DESC" },
    });

    const invocationCount = await this.invocationRepository.count({
      where: { toolId: tool.id },
    });

    (tool as any).lastInvokedAt = lastInvocation?.invokedAt || null;
    (tool as any).invocationCount = invocationCount;

    return tool;
  }

  /**
   * 通过端点路径获取工具
   * @param endpointPath 端点路径
   * @returns 工具实体
   */
  async getToolByEndpoint(endpointPath: string): Promise<Tool> {
    const tool = await this.toolRepository.findOne({
      where: { endpointPath },
      relations: ["parameters"],
    });

    if (!tool) {
      throw new NotFoundException(`端点 ${endpointPath} 对应的工具不存在`);
    }

    return tool;
  }

  /**
   * 生成唯一端点路径
   * 格式：{sessionId-前8位}/{slugified-name}
   * @param sessionId 会话ID
   * @param toolName 工具名称
   * @returns 唯一的端点路径
   */
  private async generateEndpointPath(
    sessionId: string,
    toolName: string
  ): Promise<string> {
    // 获取 sessionId 前8位
    const sessionPrefix = sessionId.substring(0, 8);

    // 将工具名称转换为 URL 友好格式（slugify）
    const slugifiedName = this.slugify(toolName);

    // 基础路径
    let basePath = `${sessionPrefix}/${slugifiedName}`;
    let endpointPath = basePath;

    // 检查路径是否已存在，如果存在则添加数字后缀
    let suffix = 0;
    while (await this.isEndpointPathExists(endpointPath)) {
      suffix++;
      endpointPath = `${basePath}-${suffix}`;
    }

    return endpointPath;
  }

  /**
   * 将字符串转换为 URL 友好格式
   * - 转换为小写
   * - 空格转换为连字符
   * - 移除特殊字符
   * - 中文字符保留（URL 编码会处理）
   * @param str 原始字符串
   * @returns slugified 字符串
   */
  private slugify(str: string): string {
    return str
      .toLowerCase()
      .trim()
      .replace(/\s+/g, "-") // 空格转连字符
      .replace(/[^\w\u4e00-\u9fa5-]/g, "") // 移除特殊字符，保留字母、数字、下划线、中文和连字符
      .replace(/-+/g, "-") // 多个连字符合并为一个
      .replace(/^-|-$/g, ""); // 移除首尾连字符
  }

  /**
   * 检查端点路径是否已存在
   * @param endpointPath 端点路径
   * @returns 是否存在
   */
  private async isEndpointPathExists(endpointPath: string): Promise<boolean> {
    const count = await this.toolRepository.count({
      where: { endpointPath },
    });
    return count > 0;
  }

  /**
   * 创建工具参数
   * @param toolId 工具ID
   * @param sessionId 会话ID
   * @param parametersDto 参数配置数组
   * @param manager 实体管理器（用于事务）
   * @returns 创建的参数实体数组
   */
  private async createParameters(
    toolId: string,
    sessionId: string,
    parametersDto: CreateToolParameterDto[],
    manager: any
  ): Promise<ToolParameter[]> {
    const parameters: ToolParameter[] = [];

    for (let i = 0; i < parametersDto.length; i++) {
      const paramDto = parametersDto[i];

      // 验证映射字段是否存在于会话数据表中
      const isValidField = await this.validateParameterMapping(
        sessionId,
        paramDto.mappedField
      );

      if (!isValidField) {
        throw new BadRequestException(
          `字段 ${paramDto.mappedField} 不存在于数据表中`
        );
      }

      const parameter = this.parameterRepository.create({
        toolId,
        name: paramDto.name,
        type: paramDto.type,
        mappedField: paramDto.mappedField,
        operator: paramDto.operator,
        isRequired: paramDto.isRequired ?? false,
        defaultValue: paramDto.defaultValue || null,
        description: paramDto.description || null,
        displayOrder: paramDto.displayOrder ?? i,
        fuzzySearchEnabled: paramDto.fuzzySearchEnabled ?? false,
      });

      const savedParameter = await manager.save(ToolParameter, parameter);
      parameters.push(savedParameter);
    }

    return parameters;
  }

  /**
   * 验证参数映射的字段是否存在于会话数据表中
   * @param sessionId 会话ID
   * @param mappedField 映射字段名
   * @returns 字段是否有效
   */
  async validateParameterMapping(
    sessionId: string,
    mappedField: string
  ): Promise<boolean> {
    // 获取会话的数据表结构
    const schema = await this.schemaRepository.findOne({
      where: { sessionId },
    });

    if (!schema) {
      // 如果没有数据表结构，暂时允许任何字段（可能数据还未拉取）
      this.logger.warn(`会话 ${sessionId} 没有数据表结构，跳过字段验证`);
      return true;
    }

    const fieldDefinitions = schema.fieldDefinitions;

    // 检查字段是否存在
    return mappedField in fieldDefinitions;
  }

  /**
   * 构建筛选条件
   * 将工具参数配置和输入参数转换为 FilterCondition 数组
   * @param parameters 工具参数配置
   * @param inputParams 调用时传入的参数值
   * @returns 筛选条件数组
   */
  buildFilterConditions(
    parameters: ToolParameter[],
    inputParams: Record<string, any>
  ): FilterCondition[] {
    const conditions: FilterCondition[] = [];

    for (const param of parameters) {
      // 获取输入值
      let value = inputParams[param.name];

      // 如果未提供值，尝试使用默认值
      if (value === undefined || value === null) {
        if (param.defaultValue !== null && param.defaultValue !== undefined) {
          // 使用默认值
          value = param.defaultValue;
        } else if (param.isRequired) {
          // 必填参数未提供且无默认值，抛出异常
          throw new BadRequestException(`缺少必填参数: ${param.name}`);
        } else {
          // 可选参数未提供且无默认值，跳过
          continue;
        }
      }

      // 根据参数类型进行类型转换
      const convertedValue = this.convertParameterValue(
        value,
        param.type,
        param.name
      );

      // 构建筛选条件
      const condition = this.buildSingleCondition(
        param.mappedField,
        param.operator,
        convertedValue
      );

      if (condition) {
        conditions.push(condition);
      }
    }

    return conditions;
  }

  /**
   * 根据参数类型转换值
   * @param value 原始值
   * @param type 参数类型
   * @param paramName 参数名称（用于错误信息）
   * @returns 转换后的值
   */
  private convertParameterValue(
    value: any,
    type: ParameterType,
    paramName: string
  ): any {
    try {
      switch (type) {
        case ParameterType.STRING:
          return String(value);

        case ParameterType.NUMBER:
          const numValue = Number(value);
          if (isNaN(numValue)) {
            throw new BadRequestException(
              `参数类型错误: ${paramName} 应为 number`
            );
          }
          return numValue;

        case ParameterType.BOOLEAN:
          if (typeof value === "boolean") {
            return value;
          }
          if (typeof value === "string") {
            const lowerValue = value.toLowerCase();
            if (lowerValue === "true" || lowerValue === "1") {
              return true;
            }
            if (lowerValue === "false" || lowerValue === "0") {
              return false;
            }
          }
          if (typeof value === "number") {
            return value !== 0;
          }
          throw new BadRequestException(
            `参数类型错误: ${paramName} 应为 boolean`
          );

        case ParameterType.DATE:
          const dateValue = new Date(value);
          if (isNaN(dateValue.getTime())) {
            throw new BadRequestException(
              `参数类型错误: ${paramName} 应为有效的日期格式`
            );
          }
          return dateValue.toISOString();

        case ParameterType.ARRAY:
          if (Array.isArray(value)) {
            return value;
          }
          if (typeof value === "string") {
            // 尝试解析 JSON 数组
            try {
              const parsed = JSON.parse(value);
              if (Array.isArray(parsed)) {
                return parsed;
              }
            } catch {
              // 如果不是 JSON，按逗号分隔
              return value.split(",").map((v) => v.trim());
            }
          }
          throw new BadRequestException(
            `参数类型错误: ${paramName} 应为 array`
          );

        default:
          return value;
      }
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(`参数类型错误: ${paramName} 类型转换失败`);
    }
  }

  /**
   * 构建单个筛选条件
   * @param field 字段名
   * @param operator 操作符
   * @param value 值
   * @returns FilterCondition 或 null
   */
  private buildSingleCondition(
    field: string,
    operator: FilterOperator,
    value: any
  ): FilterCondition | null {
    // 处理模糊搜索操作符
    switch (operator) {
      case FilterOperator.LIKE_PREFIX:
        // 前缀匹配: value%
        return {
          field,
          operator: "like",
          value: `${value}%`,
        };

      case FilterOperator.LIKE_SUFFIX:
        // 后缀匹配: %value
        return {
          field,
          operator: "like",
          value: `%${value}`,
        };

      case FilterOperator.LIKE_CONTAINS:
        // 包含匹配: %value%
        return {
          field,
          operator: "like",
          value: `%${value}%`,
        };

      case FilterOperator.IN:
        // IN 操作符使用 values 数组
        const valuesArray = Array.isArray(value) ? value : [value];
        return {
          field,
          operator: "in",
          values: valuesArray,
        };

      case FilterOperator.BETWEEN:
        // BETWEEN 操作符需要两个值
        if (Array.isArray(value) && value.length >= 2) {
          return {
            field,
            operator: "between",
            values: [value[0], value[1]],
          };
        }
        // 如果值不是数组或长度不足，跳过
        return null;

      case FilterOperator.IS_NULL:
        return {
          field,
          operator: "is_null",
        };

      case FilterOperator.IS_NOT_NULL:
        return {
          field,
          operator: "is_not_null",
        };

      // 标准操作符
      case FilterOperator.EQ:
      case FilterOperator.NE:
      case FilterOperator.GT:
      case FilterOperator.LT:
      case FilterOperator.GTE:
      case FilterOperator.LTE:
      case FilterOperator.LIKE:
        return {
          field,
          operator: operator as FilterCondition["operator"],
          value,
        };

      default:
        // 未知操作符，使用等于
        return {
          field,
          operator: "eq",
          value,
        };
    }
  }

  /**
   * 测试工具
   * @param toolId 工具ID
   * @param dto 测试参数
   * @returns 测试结果
   */
  async testTool(toolId: string, dto: TestToolDto): Promise<TestToolResult> {
    try {
      // 1. 获取工具及其参数配置
      const tool = await this.toolRepository.findOne({
        where: { id: toolId },
        relations: ["parameters"],
      });

      if (!tool) {
        return {
          success: false,
          filterConditions: [],
          resultCount: 0,
          sampleData: [],
          error: `工具 ${toolId} 不存在`,
        };
      }

      // 2. 调用 buildFilterConditions 生成筛选条件
      let filterConditions: FilterCondition[];
      try {
        filterConditions = this.buildFilterConditions(
          tool.parameters || [],
          dto.params
        );
      } catch (error) {
        return {
          success: false,
          filterConditions: [],
          resultCount: 0,
          sampleData: [],
          error: error instanceof Error ? error.message : "构建筛选条件失败",
        };
      }

      // 3. 使用 DataAnalysisService.queryData 执行查询（限制返回 10 条样本数据）
      const queryResult = await this.dataAnalysisService.queryData(
        tool.sessionId,
        {
          filters: filterConditions,
          page: 1,
          pageSize: 10,
        }
      );

      // 4. 返回 TestToolResult
      // 转换 filterConditions 为返回格式
      const formattedConditions = filterConditions.map((condition) => ({
        field: condition.field,
        operator: condition.operator,
        value: condition.value ?? condition.values ?? null,
      }));

      return {
        success: true,
        filterConditions: formattedConditions,
        resultCount: queryResult.total,
        sampleData: queryResult.data,
      };
    } catch (error) {
      // 5. 捕获异常并返回错误信息
      this.logger.error(`测试工具失败: ${error.message}`, error.stack);
      return {
        success: false,
        filterConditions: [],
        resultCount: 0,
        sampleData: [],
        error: error instanceof Error ? error.message : "测试工具失败",
      };
    }
  }

  /**
   * 调用工具
   * @param toolId 工具ID
   * @param dto 调用参数
   * @returns 调用结果
   */
  async invokeTool(
    toolId: string,
    dto: InvokeToolDto
  ): Promise<InvokeToolResult> {
    // 1. 记录调用开始时间
    const startTime = Date.now();

    // 2. 获取工具及其参数配置
    const tool = await this.toolRepository.findOne({
      where: { id: toolId },
      relations: ["parameters"],
    });

    if (!tool) {
      throw new NotFoundException(`工具 ${toolId} 不存在`);
    }

    // 3. 验证工具是否启用
    if (!tool.isEnabled) {
      // 记录失败的调用
      const endTime = Date.now();
      const executionTimeMs = endTime - startTime;

      await this.createInvocationRecord(
        toolId,
        dto.params || {},
        InvocationStatus.FAILED,
        null,
        "工具已禁用",
        executionTimeMs
      );

      throw new ForbiddenException("工具已禁用");
    }

    // 4. 设置分页参数默认值
    const page = dto.page || 1;
    const pageSize = dto.pageSize || 20;

    try {
      // 5. 调用 buildFilterConditions 生成筛选条件
      const filterConditions = this.buildFilterConditions(
        tool.parameters || [],
        dto.params || {}
      );

      // 6. 使用 DataAnalysisService.queryData 执行查询
      const queryResult = await this.dataAnalysisService.queryData(
        tool.sessionId,
        {
          filters: filterConditions,
          page,
          pageSize,
        }
      );

      // 7. 记录调用结束时间，计算执行时间
      const endTime = Date.now();
      const executionTimeMs = endTime - startTime;

      // 8. 创建成功的 ToolInvocation 记录
      await this.createInvocationRecord(
        toolId,
        dto.params || {},
        InvocationStatus.SUCCESS,
        queryResult.data.length,
        null,
        executionTimeMs
      );

      // 9. 返回 InvokeToolResult
      this.logger.log(
        `工具调用成功: ${toolId}, 返回 ${queryResult.data.length} 条数据, 耗时 ${executionTimeMs}ms`
      );

      return {
        success: true,
        data: queryResult.data,
        total: queryResult.total,
        page,
        pageSize,
        executionTimeMs,
      };
    } catch (error) {
      // 10. 记录调用结束时间
      const endTime = Date.now();
      const executionTimeMs = endTime - startTime;

      // 11. 创建失败的 ToolInvocation 记录
      const errorMessage =
        error instanceof Error ? error.message : "工具调用失败";

      await this.createInvocationRecord(
        toolId,
        dto.params || {},
        InvocationStatus.FAILED,
        null,
        errorMessage,
        executionTimeMs
      );

      this.logger.error(`工具调用失败: ${errorMessage}`, error.stack);

      // 如果是已知的异常类型，直接抛出
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      // 返回错误结果
      return {
        success: false,
        data: [],
        total: 0,
        page,
        pageSize,
        executionTimeMs,
        error: errorMessage,
      };
    }
  }

  /**
   * 设置工具启用/禁用状态
   * @param toolId 工具ID
   * @param enabled 是否启用
   * @returns 更新后的工具实体
   */
  async setToolEnabled(toolId: string, enabled: boolean): Promise<Tool> {
    // 1. 获取工具
    const tool = await this.toolRepository.findOne({
      where: { id: toolId },
      relations: ["parameters"],
    });

    // 2. 如果工具不存在，抛出 NotFoundException
    if (!tool) {
      throw new NotFoundException(`工具 ${toolId} 不存在`);
    }

    // 3. 更新 isEnabled 字段
    tool.isEnabled = enabled;

    // 4. 保存并返回更新后的工具
    const updatedTool = await this.toolRepository.save(tool);

    this.logger.log(
      `工具 ${toolId} 状态已更新为: ${enabled ? "启用" : "禁用"}`
    );

    return updatedTool;
  }

  /**
   * 创建调用记录
   * @param toolId 工具ID
   * @param inputParams 输入参数
   * @param status 调用状态
   * @param resultCount 结果数量
   * @param errorMessage 错误信息
   * @param executionTimeMs 执行时间（毫秒）
   */
  private async createInvocationRecord(
    toolId: string,
    inputParams: Record<string, any>,
    status: InvocationStatus,
    resultCount: number | null,
    errorMessage: string | null,
    executionTimeMs: number
  ): Promise<ToolInvocation> {
    const invocation = this.invocationRepository.create({
      toolId,
      inputParams,
      status,
      resultCount,
      errorMessage,
      executionTimeMs,
    });

    return await this.invocationRepository.save(invocation);
  }

  /**
   * 获取工具调用历史
   * @param toolId 工具ID
   * @param options 分页选项
   * @returns 分页的调用历史记录
   */
  async getInvocationHistory(
    toolId: string,
    options?: PaginationOptions
  ): Promise<PaginatedResult<ToolInvocation>> {
    // 1. 验证工具存在
    const tool = await this.toolRepository.findOne({
      where: { id: toolId },
    });

    if (!tool) {
      throw new NotFoundException(`工具 ${toolId} 不存在`);
    }

    // 2. 设置分页参数默认值
    const page = options?.page ?? 1;
    const pageSize = options?.pageSize ?? 20;

    // 3. 查询调用记录，按 invokedAt 降序排序
    const [data, total] = await this.invocationRepository.findAndCount({
      where: { toolId },
      order: { invokedAt: "DESC" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    // 4. 计算总页数
    const totalPages = Math.ceil(total / pageSize);

    // 5. 返回分页结果
    return {
      data,
      total,
      page,
      pageSize,
      totalPages,
    };
  }
}

/**
 * 分页选项接口
 */
export interface PaginationOptions {
  page?: number;
  pageSize?: number;
}

/**
 * 分页结果接口
 */
export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
