import { IsObject, IsOptional, IsInt, Min, Max } from "class-validator";

export class InvokeToolDto {
  @IsObject()
  @IsOptional()
  params?: Record<string, any>;

  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number;

  @IsInt()
  @Min(1)
  @Max(1000)
  @IsOptional()
  pageSize?: number;
}

export interface InvokeToolResult {
  success: boolean;
  data: any[];
  total: number;
  page: number;
  pageSize: number;
  executionTimeMs: number;
  error?: string;
}
