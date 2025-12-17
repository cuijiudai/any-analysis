import { IsString, IsNotEmpty, IsArray, IsOptional } from "class-validator";

export class ValidateProcessingCodeDto {
  @IsString()
  @IsNotEmpty()
  code: string;
}

export class TestProcessingCodeDto {
  @IsString()
  @IsNotEmpty()
  code: string;

  @IsArray()
  @IsOptional()
  params?: string[];

  @IsOptional()
  testData?: Record<string, any>;
}
