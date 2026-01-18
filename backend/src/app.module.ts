import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import { DatabaseConfig } from "./config/database.config";
import { DatabaseInitService } from "./common/database-utils";
import { FieldProcessorService } from "./common/field-processor";
import { DataSessionModule } from "./modules/data-session/data-session.module";
import { DataFetchModule } from "./modules/data-fetch/data-fetch.module";
import { FieldAnnotationModule } from "./modules/field-annotation/field-annotation.module";
import { DataAnalysisModule } from "./modules/data-analysis/data-analysis.module";
import { AuthModule } from "./modules/auth/auth.module";
import { MarketModule } from "./modules/market/market.module";
import { ToolModule } from "./modules/tool/tool.module";
import { HealthController } from "./health/health.controller";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: "../.env", // 使用根目录的 .env 文件
    }),
    TypeOrmModule.forRootAsync({
      useClass: DatabaseConfig,
    }),
    DataSessionModule,
    DataFetchModule,
    FieldAnnotationModule,
    DataAnalysisModule,
    AuthModule,
    MarketModule,
    ToolModule,
  ],
  controllers: [HealthController],
  providers: [DatabaseInitService, FieldProcessorService],
})
export class AppModule {}
