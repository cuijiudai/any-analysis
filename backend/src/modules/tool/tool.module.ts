import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ToolController } from "./tool.controller";
import { ToolInvokeController } from "./tool-invoke.controller";
import { ToolService } from "./tool.service";
import { Tool } from "../../entities/tool.entity";
import { ToolParameter } from "../../entities/tool-parameter.entity";
import { ToolInvocation } from "../../entities/tool-invocation.entity";
import { DataSession } from "../../entities/data-session.entity";
import { DataTableSchema } from "../../entities/data-table-schema.entity";
import { DataAnalysisModule } from "../data-analysis/data-analysis.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Tool,
      ToolParameter,
      ToolInvocation,
      DataSession,
      DataTableSchema,
    ]),
    DataAnalysisModule, // 导入 DataAnalysisModule 以使用 DataAnalysisService
  ],
  controllers: [ToolController, ToolInvokeController],
  providers: [ToolService],
  exports: [ToolService], // 导出 ToolService 供其他模块使用
})
export class ToolModule {}
