import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Query,
  HttpCode,
  HttpStatus,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { ToolService } from "./tool.service";
import { InvokeToolDto, InvokeToolResult } from "./dto/invoke-tool.dto";

/**
 * API 响应接口
 */
interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
}

/**
 * 工具调用控制器（公开 API，无需认证）
 * 供大模型或外部系统调用工具
 */
@Controller("tool")
export class ToolInvokeController {
  private readonly logger = new Logger(ToolInvokeController.name);

  constructor(private readonly toolService: ToolService) {}

  /**
   * 调用工具 (POST 方式，支持复杂参数)
   * POST /tool/:sessionId/:toolId
   *
   * 公开 API 端点，无需认证，供大模型调用
   *
   * @param sessionId 会话ID
   * @param toolId 工具ID
   * @param dto 调用参数
   * @returns 标准化的 JSON 响应
   */
  @Post(":sessionId/:toolId")
  @HttpCode(HttpStatus.OK)
  async invokeToolPost(
    @Param("sessionId") sessionId: string,
    @Param("toolId") toolId: string,
    @Body() dto: InvokeToolDto
  ): Promise<ApiResponse<InvokeToolResult>> {
    this.logger.log(
      `调用工具 (POST): sessionId=${sessionId}, toolId=${toolId}`
    );
    return this.invokeTool(sessionId, toolId, dto);
  }

  /**
   * 调用工具 (GET 方式，参数通过 query string 传递)
   * GET /tool/:sessionId/:toolId?param1=value1&param2=value2
   *
   * 公开 API 端点，无需认证，供大模型调用
   * 适合简单查询场景
   *
   * @param sessionId 会话ID
   * @param toolId 工具ID
   * @param query 查询参数
   * @returns 标准化的 JSON 响应
   */
  @Get(":sessionId/:toolId")
  async invokeToolGet(
    @Param("sessionId") sessionId: string,
    @Param("toolId") toolId: string,
    @Query() query: Record<string, any>
  ): Promise<ApiResponse<InvokeToolResult>> {
    this.logger.log(`调用工具 (GET): sessionId=${sessionId}, toolId=${toolId}`);

    // 从 query 中提取分页参数
    const { page, pageSize, ...params } = query;

    const dto: InvokeToolDto = {
      params,
      page: page ? parseInt(page, 10) : undefined,
      pageSize: pageSize ? parseInt(pageSize, 10) : undefined,
    };

    return this.invokeTool(sessionId, toolId, dto);
  }

  /**
   * 内部调用方法
   */
  private async invokeTool(
    sessionId: string,
    toolId: string,
    dto: InvokeToolDto
  ): Promise<ApiResponse<InvokeToolResult>> {
    try {
      // 1. 验证工具是否属于该会话
      const tool = await this.toolService.getToolById(toolId);

      if (tool.sessionId !== sessionId) {
        throw new NotFoundException(`会话 ${sessionId} 中不存在工具 ${toolId}`);
      }

      // 2. 调用 ToolService.invokeTool 执行调用
      const result = await this.toolService.invokeTool(toolId, dto);

      // 3. 返回标准化的 JSON 响应
      if (result.success) {
        return {
          success: true,
          data: result,
        };
      } else {
        return {
          success: false,
          error: {
            code: "INVOKE_ERROR",
            message: result.error || "工具调用失败",
          },
        };
      }
    } catch (error) {
      // 4. 处理异常并返回错误信息
      this.logger.error(`工具调用失败: ${error.message}`, error.stack);

      // 根据异常类型返回不同的错误响应
      if (error instanceof NotFoundException) {
        return {
          success: false,
          error: {
            code: "TOOL_NOT_FOUND",
            message: error.message,
          },
        };
      }

      if (error instanceof ForbiddenException) {
        return {
          success: false,
          error: {
            code: "TOOL_DISABLED",
            message: error.message,
          },
        };
      }

      if (error instanceof BadRequestException) {
        return {
          success: false,
          error: {
            code: "INVALID_PARAMS",
            message: error.message,
          },
        };
      }

      // 未知错误
      return {
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: error instanceof Error ? error.message : "工具调用失败",
        },
      };
    }
  }
}
