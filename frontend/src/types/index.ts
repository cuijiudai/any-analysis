// 数据会话相关类型
export interface DataSession {
  id: string;
  name: string;
  status: "unfetched" | "fetched" | "analyzed";
  createdAt: string;
  updatedAt: string;
  isShared?: boolean;
}

// 拉取配置相关类型
export interface FetchConfig {
  id?: string;
  sessionId?: string;
  name?: string; // 配置名称，选填
  apiUrl: string;
  method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH"; // HTTP 方法
  headers: Record<string, string>;
  queryParams?: Array<{ key: string; value: string }>; // 使用数组格式保持顺序
  enablePagination: boolean;
  paginationType?: "page" | "offset"; // 分页方式：页码方式或索引方式
  pageField?: string; // 分页字段名，如 'page', 'pageNum' 等
  totalField?: string; // 总数字段名，如 'total', 'totalCount' 等，用于显示进度
  pageSize?: number;
  stepSize?: number; // 索引方式下的步长
  dataPath?: string; // 数据路径，如 'data.list' 或 'result.items'
  referenceTable?: string; // 引用的表名
  referenceField?: string; // 引用的字段名
  parameterMappings?: Record<string, string>; // 参数映射，如 { "code": "${a.code}" }
  // 注意：fieldMappings 不存储在 fetch_configs 表中，而是通过 field_annotations 表管理
}

// 冒烟测试相关类型
export interface SmokeTestRequest {
  apiUrl: string;
  method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH"; // HTTP 方法
  headers: Record<string, string>;
  queryParams?: Array<{ key: string; value: string }>; // 使用数组格式保持顺序
  pageSize?: number;
  dataPath?: string;
}

export interface SmokeTestResponse {
  success: boolean;
  data: any[];
  message?: string;
  error?: string;
  responseTime?: number;
  dataStructure?: {
    fields: Array<{
      name: string;
      type: string;
      sampleValue?: any; // 保留向后兼容
      sampleValues?: any[]; // 新增：多个样本值
    }>;
    totalFields: number;
  };
  suggestedPageFields?: string[]; // 建议的分页字段
}

// Curl解析相关类型
export interface ParseCurlRequest {
  curlCommand: string;
}

export interface ParsedConfig {
  apiUrl: string;
  method: string;
  headers: Record<string, string>;
  queryParams?: Record<string, string>;
  body?: any;
}

export interface ParseCurlResponse {
  success: boolean;
  config?: ParsedConfig;
  error?: string;
}

// 字段标注相关类型
export interface FieldInfo {
  name: string;
  type: string;
  label: string;
  suggestedLabel: string;
  sampleValues: any[];
  annotation?: FieldAnnotation;
}

export interface FieldAnnotation {
  id?: string;
  sessionId?: string;
  fieldName: string;
  fieldType?: string;
  label: string;
  mappedName?: string; // 映射后的字段名（中文标注）
  description?: string;
  displayOrder?: number;
  isVisible?: boolean;
  enabled?: boolean; // 是否启用该字段
  createdAt?: string;
}

export interface AnnotationSuggestion {
  fieldName: string;
  suggestedLabel: string;
  confidence: number;
  reason: string;
}

export interface AnnotationProgress {
  totalFields: number;
  annotatedFields: number;
  progress: number;
  missingAnnotations: string[];
}

export interface AnnotationValidation {
  isComplete: boolean;
  missingFields: string[];
  errors: string[];
}

// 数据分析相关类型
export interface FilterCondition {
  field: string;
  operator:
    | "eq"
    | "ne"
    | "gt"
    | "lt"
    | "gte"
    | "lte"
    | "in"
    | "like"
    | "between"
    | "is_null"
    | "is_not_null";
  value?: any;
  values?: any[];
}

export interface SortCondition {
  field: string;
  direction: "ASC" | "DESC";
}

export interface QueryOptions {
  filters?: FilterCondition[];
  sorts?: SortCondition[];
  page?: number;
  pageSize?: number;
  fields?: string[];
}

export interface QueryResult {
  data: any[];
  total: number;
  page: number;
  pageSize: number;
  fields: Array<{
    name: string;
    label: string;
    type: string;
  }>;
}

export interface AggregationResult {
  field: string;
  aggregation: "sum" | "avg" | "count" | "min" | "max";
  value: number;
  groupBy?: string;
  groups?: Array<{
    groupValue: any;
    aggregatedValue: number;
  }>;
}

export interface FieldStats {
  field: string;
  type: string;
  count: number;
  nullCount: number;
  uniqueCount: number;
  min?: any;
  max?: any;
  avg?: number;
  sum?: number;
  topValues?: Array<{ value: any; count: number }>;
}

export interface DataOverview {
  totalRecords: number;
  fieldsCount: number;
  annotatedFields: number;
  dataTypes: Record<string, number>;
  sampleData: any[];
}

export interface ChartConfig {
  id?: string;
  sessionId: string;
  name?: string;
  chartType: "line" | "bar" | "pie";
  xAxis: string;
  yAxis: string;
  aggregation?: "sum" | "avg" | "count";
  filters?: FilterCondition[];
}

// 分页相关类型
export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
}

// ==================== 工具管理相关类型 ====================

// 参数类型枚举
export type ParameterType = "string" | "number" | "boolean" | "date" | "array";

// 筛选操作符枚举
export type ToolFilterOperator =
  | "eq"
  | "ne"
  | "gt"
  | "lt"
  | "gte"
  | "lte"
  | "in"
  | "like"
  | "like_prefix"
  | "like_suffix"
  | "like_contains"
  | "between"
  | "is_null"
  | "is_not_null";

// 调用状态枚举
export type InvocationStatus = "success" | "failed";

// 工具参数
export interface ToolParameter {
  id: string;
  toolId: string;
  name: string;
  type: ParameterType;
  mappedField: string;
  operator: ToolFilterOperator;
  isRequired: boolean;
  defaultValue: string | null;
  description: string | null;
  displayOrder: number;
  fuzzySearchEnabled: boolean;
}

// 工具
export interface Tool {
  id: string;
  sessionId: string;
  name: string;
  description: string | null;
  endpointPath: string;
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
  parameters: ToolParameter[];
  lastInvokedAt?: string | null;
  invocationCount?: number;
}

// 工具调用记录
export interface ToolInvocation {
  id: string;
  toolId: string;
  status: InvocationStatus;
  inputParams: Record<string, any>;
  resultCount: number | null;
  errorMessage: string | null;
  executionTimeMs: number | null;
  invokedAt: string;
}

// 测试工具结果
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

// 调用工具结果
export interface InvokeToolResult {
  success: boolean;
  data: any[];
  total: number;
  page: number;
  pageSize: number;
  executionTimeMs: number;
  error?: string;
}

// 分页结果
export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
