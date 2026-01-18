import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  ValidateNested,
  IsEnum,
  IsBoolean,
  IsInt,
  Min,
  MaxLength,
} from "class-validator";
import { Type } from "class-transformer";
import {
  ParameterType,
  FilterOperator,
} from "../../../entities/tool-parameter.entity";

export class CreateToolParameterDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @IsEnum(ParameterType)
  type: ParameterType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  mappedField: string;

  @IsEnum(FilterOperator)
  operator: FilterOperator;

  @IsBoolean()
  @IsOptional()
  isRequired?: boolean;

  @IsString()
  @IsOptional()
  defaultValue?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  description?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  displayOrder?: number;

  @IsBoolean()
  @IsOptional()
  fuzzySearchEnabled?: boolean;
}

export class CreateToolDto {
  @IsString()
  @IsNotEmpty()
  sessionId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateToolParameterDto)
  @IsOptional()
  parameters?: CreateToolParameterDto[];
}
