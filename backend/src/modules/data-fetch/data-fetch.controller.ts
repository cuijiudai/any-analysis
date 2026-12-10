import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Query,
  Param,
  HttpCode,
  HttpStatus,
  UseGuards,
  Req,
  SetMetadata,
} from "@nestjs/common";
import { DataFetchService } from "./data-fetch.service";
import {
  SmokeTestDto,
  ParseCurlDto,
  CreateFetchConfigDto,
  ExecuteFetchDto,
  ValidateProcessingCodeDto,
  TestProcessingCodeDto,
} from "./dto";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";

@Controller("data-fetch")
@UseGuards(JwtAuthGuard)
export class DataFetchController {
  constructor(private readonly dataFetchService: DataFetchService) {}

  /**
   * 执行冒烟测试
   * 验证API配置，不存储任何数据
   */
  @Post("smoke-test")
  @HttpCode(HttpStatus.OK)
  async executeSmokeTest(@Body() smokeTestDto: SmokeTestDto) {
    const result = await this.dataFetchService.executeSmokeTest(smokeTestDto);

    return {
      success: result.success,
      data: result.success
        ? {
            sampleData: result.data,
            dataStructure: result.dataStructure,
            responseTime: result.responseTime,
            message: result.message,
          }
        : null,
      error: result.error,
      message: result.success ? "冒烟测试成功" : "冒烟测试失败",
    };
  }

  /**
   * 解析curl命令
   */
  @Post("parse-curl")
  @HttpCode(HttpStatus.OK)
  async parseCurlCommand(@Body() parseCurlDto: ParseCurlDto) {
    const result = await this.dataFetchService.parseCurlCommand(parseCurlDto);

    return {
      success: result.success,
      data: result.config,
      error: result.error,
      message: result.success ? "curl命令解析成功" : "curl命令解析失败",
    };
  }

  /**
   * 测试API连接
   */
  @Post("test-connection")
  @HttpCode(HttpStatus.OK)
  async testApiConnection(
    @Body() body: { apiUrl: string; headers?: Record<string, string> }
  ) {
    const { apiUrl, headers } = body;
    const result = await this.dataFetchService.testApiConnection(
      apiUrl,
      headers
    );

    return {
      success: result.success,
      data: {
        status: result.status,
        responseTime: result.responseTime,
      },
      message: result.message,
    };
  }

  /**
   * 创建拉取配置
   */
  @Post("configure")
  async createFetchConfig(
    @Body() createFetchConfigDto: CreateFetchConfigDto,
    @Req() req: any
  ) {
    // 记录原始请求体的 queryParams 顺序
    if (req.body?.queryParams) {
      const rawKeys = Object.keys(req.body.queryParams);
      console.log(
        "[Controller-Raw] 原始请求 queryParams 键顺序:",
        rawKeys.join(", ")
      );
      console.log(
        "[Controller-Raw] 原始请求 queryParams 内容:",
        JSON.stringify(req.body.queryParams)
      );
    }

    // 记录 DTO 转换后的 queryParams 顺序
    if (createFetchConfigDto.queryParams) {
      const keys = Object.keys(createFetchConfigDto.queryParams);
      console.log(
        "[Controller-DTO] DTO 转换后 queryParams 键顺序:",
        keys.join(", ")
      );
      console.log(
        "[Controller-DTO] DTO 转换后 queryParams 内容:",
        JSON.stringify(createFetchConfigDto.queryParams)
      );
    }

    const config =
      await this.dataFetchService.createFetchConfig(createFetchConfigDto);

    return {
      success: true,
      data: config,
      message: "拉取配置保存成功",
    };
  }

  /**
   * 获取拉取配置
   */
  @Get("config/:sessionId")
  async getFetchConfig(@Param("sessionId") sessionId: string) {
    const config = await this.dataFetchService.getFetchConfig(sessionId);

    // 记录返回前的 queryParams 顺序
    if (config.queryParams) {
      const keys = Object.keys(config.queryParams);
      console.log(
        "[Controller-Get] 返回前 queryParams 键顺序:",
        keys.join(", ")
      );
      console.log(
        "[Controller-Get] 返回前 queryParams 内容:",
        JSON.stringify(config.queryParams)
      );
    }

    return {
      success: true,
      data: config,
    };
  }

  /**
   * 执行正式数据拉取
   */
  @Post("execute")
  @SetMetadata("timeout", 0)
  async executeFetch(@Body() executeFetchDto: ExecuteFetchDto) {
    const result = await this.dataFetchService.executeFetch(executeFetchDto);

    return {
      success: result.success,
      data: {
        sessionId: result.sessionId,
        totalRecords: result.totalRecords,
        pagesProcessed: result.pagesProcessed,
      },
      message: result.message,
    };
  }

  /**
   * 获取拉取状态
   */
  @Get("status/:sessionId")
  async getFetchStatus(@Param("sessionId") sessionId: string) {
    const status = await this.dataFetchService.getFetchStatus(sessionId);

    return {
      success: true,
      data: status,
    };
  }

  /**
   * 获取已拉取的数据
   */
  @Get("data/:sessionId")
  async getFetchedData(
    @Param("sessionId") sessionId: string,
    @Query("page") page: number = 1,
    @Query("pageSize") pageSize: number = 20
  ) {
    const result = await this.dataFetchService.getFetchedData(
      sessionId,
      page,
      pageSize
    );

    return {
      success: true,
      data: result,
    };
  }

  /**
   * 清空已入库数据，保留表结构
   */
  @Delete("data/:sessionId")
  async clearFetchedData(@Param("sessionId") sessionId: string) {
    const result = await this.dataFetchService.clearFetchedData(sessionId);

    return {
      success: true,
      data: result,
      message: `已清空 ${result.clearedRecords} 条记录`,
    };
  }

  /**
   * 获取数据统计信息
   */
  @Get("stats/:sessionId")
  async getDataStats(@Param("sessionId") sessionId: string) {
    const stats = await this.dataFetchService.getDataStats(sessionId);

    return {
      success: true,
      data: stats,
    };
  }

  /**
   * 获取curl命令示例
   */
  @Get("curl-examples")
  getCurlExamples() {
    const examples = this.dataFetchService.getCurlExamples();

    return {
      success: true,
      data: examples,
      message: "获取curl示例成功",
    };
  }

  /**
   * 验证字段处理代码
   */
  @Post("validate-processing-code")
  @HttpCode(HttpStatus.OK)
  validateProcessingCode(@Body() validateDto: ValidateProcessingCodeDto) {
    const result = this.dataFetchService.validateProcessingCode(
      validateDto.code
    );

    return {
      success: result.valid,
      data: { valid: result.valid },
      error: result.error,
      message: result.valid ? "代码验证通过" : "代码验证失败",
    };
  }

  /**
   * 测试字段处理代码
   */
  @Post("test-processing-code")
  @HttpCode(HttpStatus.OK)
  testProcessingCode(@Body() testDto: TestProcessingCodeDto) {
    const result = this.dataFetchService.testProcessingCode(
      testDto.code,
      testDto.params || [],
      testDto.testData || {}
    );

    return {
      success: result.success,
      data: { result: result.result },
      error: result.error,
      message: result.success ? "代码测试成功" : "代码测试失败",
    };
  }

  /**
   * 获取字段处理代码示例
   */
  @Get("processing-code-examples")
  getProcessingCodeExamples() {
    const examples = this.dataFetchService.getProcessingCodeExamples();

    return {
      success: true,
      data: examples,
      message: "获取代码示例成功",
    };
  }
}
