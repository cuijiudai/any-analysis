import {
  IsString,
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

export class UpdateToolParameterDto {
  @IsString()
  @IsOptional()
  id?: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  name?: string;

  @IsEnum(ParameterType)
  @IsOptional()
  type?: ParameterType;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  mappedField?: string;

  @IsEnum(FilterOperator)
  @IsOptional()
  operator?: FilterOperator;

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

export class UpdateToolDto {
  @IsString()
  @IsOptional()
  @MaxLength(255)
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateToolParameterDto)
  @IsOptional()
  parameters?: UpdateToolParameterDto[];
}
