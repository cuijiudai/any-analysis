import {
  IsString,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsEnum,
  IsInt,
  Min,
  Max,
  IsBoolean,
} from "class-validator";

export enum HttpMethod {
  GET = "GET",
  POST = "POST",
  PUT = "PUT",
  DELETE = "DELETE",
}

export enum PaginationType {
  PAGE = "page", // 页码方式：传递页码和每页数量
  OFFSET = "offset", // 索引方式：传递开始索引和每页数量
}

export class CreateFetchConfigDto {
  @IsString()
  @IsNotEmpty()
  sessionId: string;

  @IsString()
  @IsNotEmpty()
  apiUrl: string;

  @IsEnum(HttpMethod)
  @IsOptional()
  method?: HttpMethod = HttpMethod.GET;

  @IsObject()
  @IsOptional()
  headers?: Record<string, string>;

  @IsOptional()
  queryParams?: Array<{ key: string; value: string }>; // 使用数组格式保持顺序

  @IsOptional()
  data?: any;

  @IsBoolean()
  @IsOptional()
  enablePagination?: boolean = false;

  @IsEnum(PaginationType)
  @IsOptional()
  paginationType?: PaginationType = PaginationType.PAGE;

  @IsString()
  @IsOptional()
  pageField?: string; // 用户选择的分页字段名，如 'page', 'pageNum' 等

  @IsInt()
  @IsOptional()
  pageFieldStartValue?: number; // 分页字段的初始值

  @IsString()
  @IsOptional()
  totalField?: string; // 用户选择的总数字段名，如 'total', 'count' 等

  @IsInt()
  @Min(1)
  @Max(1000)
  @IsOptional()
  pageSize?: number = 20;

  @IsInt()
  @Min(1)
  @IsOptional()
  stepSize?: number;

  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  dataPath?: string;

  @IsString()
  @IsOptional()
  referenceTable?: string;

  @IsString()
  @IsOptional()
  referenceField?: string;

  @IsObject()
  @IsOptional()
  parameterMappings?: Record<string, string>;

  // 字段标注数组，只包含用户选择的字段
  @IsOptional()
  fieldAnnotations?: Array<{
    fieldName: string;
    label: string;
    mappedName: string;
    enabled: boolean;
    type?: string;
    displayOrder?: number;
    isVisible?: boolean;
    description?: string;
    isCustomField?: boolean; // 是否为用户手动添加的字段
    processingCode?: string; // JS处理代码
    processingParams?: string[]; // 处理函数的参数字段列表
    isUniqueKey?: boolean; // 是否为唯一索引字段
    isIndexed?: boolean; // 是否为普通索引字段
  }>;
}

export class ExecuteFetchDto {
  @IsString()
  @IsNotEmpty()
  sessionId: string;

  /** 为 true 时先删除已有动态表，再按最新字段配置重建后拉取 */
  @IsOptional()
  @IsBoolean()
  rebuildTable?: boolean;
}
