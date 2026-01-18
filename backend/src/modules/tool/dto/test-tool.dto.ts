import { IsObject, IsNotEmpty } from "class-validator";

export class TestToolDto {
  @IsObject()
  @IsNotEmpty()
  params: Record<string, any>;
}

export interface TestToolResult {
  success: boolean;
  filterConditions: Array<{
    field: string;
    operator: string;
    value: any;
  }>;
  resultCount: number;
  sampleData: any[];
  error?: string;
}
