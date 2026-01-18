import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { ToolService, PaginatedResult } from "./tool.service";
import { Tool } from "../../entities/tool.entity";
import { ToolInvocation } from "../../entities/tool-invocation.entity";
import { CreateToolDto } from "./dto/create-tool.dto";
import { UpdateToolDto } from "./dto/update-tool.dto";
import { TestToolDto, TestToolResult } from "./dto/test-tool.dto";
import { IsInt, IsOptional, Min, Max } from "class-validator";
import { Type } from "class-transformer";

/**
 * 分页查询参数 DTO
 */
export class PaginationQuery {
  @IsInt()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  @Type(() => Number)
  pageSize?: number;
}

/**
 * 启用/禁用工具请求体 DTO
 */
export class SetToolEnabledDto {
  enabled: boolean;
}

/**
 * API 响应接口
 */
interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
}

/**
 * 工具管理控制器
 * 提供工具的 CRUD 操作、测试、启用/禁用和调用历史查询功能
 */
@Controller("tools")
@UseGuards(JwtAuthGuard)
export class ToolController {
  private readonly logger = new Logger(ToolController.name);

  constructor(private readonly toolService: ToolService) {}

  /**
   * 创建工具
   * POST /tools
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createTool(@Body() dto: CreateToolDto): Promise<ApiResponse<Tool>> {
    this.logger.log(`创建工具: ${dto.name}, 会话: ${dto.sessionId}`);
    const tool = await this.toolService.createTool(dto);
    return {
      success: true,
      data: tool,
      message: "工具创建成功",
    };
  }

  /**
   * 获取会话的工具列表
   * GET /tools/session/:sessionId
   */
  @Get("session/:sessionId")
  async getToolsBySession(
    @Param("sessionId") sessionId: string
  ): Promise<ApiResponse<Tool[]>> {
    this.logger.log(`获取会话工具列表: ${sessionId}`);
    const tools = await this.toolService.getToolsBySession(sessionId);
    return {
      success: true,
      data: tools,
    };
  }

  /**
   * 获取工具详情
   * GET /tools/:id
   */
  @Get(":id")
  async getToolById(@Param("id") id: string): Promise<ApiResponse<Tool>> {
    this.logger.log(`获取工具详情: ${id}`);
    const tool = await this.toolService.getToolById(id);
    return {
      success: true,
      data: tool,
    };
  }

  /**
   * 更新工具
   * PUT /tools/:id
   */
  @Put(":id")
  async updateTool(
    @Param("id") id: string,
    @Body() dto: UpdateToolDto
  ): Promise<ApiResponse<Tool>> {
    this.logger.log(`更新工具: ${id}`);
    const tool = await this.toolService.updateTool(id, dto);
    return {
      success: true,
      data: tool,
      message: "工具更新成功",
    };
  }

  /**
   * 删除工具
   * DELETE /tools/:id
   */
  @Delete(":id")
  async deleteTool(@Param("id") id: string): Promise<ApiResponse<void>> {
    this.logger.log(`删除工具: ${id}`);
    await this.toolService.deleteTool(id);
    return {
      success: true,
      message: "工具删除成功",
    };
  }

  /**
   * 测试工具
   * POST /tools/:id/test
   */
  @Post(":id/test")
  @HttpCode(HttpStatus.OK)
  async testTool(
    @Param("id") id: string,
    @Body() dto: TestToolDto
  ): Promise<ApiResponse<TestToolResult>> {
    this.logger.log(`测试工具: ${id}`);
    const result = await this.toolService.testTool(id, dto);
    return {
      success: true,
      data: result,
    };
  }

  /**
   * 设置工具启用/禁用状态
   * PATCH /tools/:id/enabled
   */
  @Patch(":id/enabled")
  async setToolEnabled(
    @Param("id") id: string,
    @Body() dto: SetToolEnabledDto
  ): Promise<ApiResponse<Tool>> {
    this.logger.log(`设置工具状态: ${id}, enabled: ${dto.enabled}`);
    const tool = await this.toolService.setToolEnabled(id, dto.enabled);
    return {
      success: true,
      data: tool,
      message: dto.enabled ? "工具已启用" : "工具已禁用",
    };
  }

  /**
   * 获取工具调用历史
   * GET /tools/:id/invocations
   */
  @Get(":id/invocations")
  async getInvocationHistory(
    @Param("id") id: string,
    @Query() query: PaginationQuery
  ): Promise<ApiResponse<PaginatedResult<ToolInvocation>>> {
    this.logger.log(`获取工具调用历史: ${id}`);
    const result = await this.toolService.getInvocationHistory(id, {
      page: query.page,
      pageSize: query.pageSize,
    });
    return {
      success: true,
      data: result,
    };
  }
}
