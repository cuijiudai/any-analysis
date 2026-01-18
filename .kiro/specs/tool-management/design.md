# Design Document: Tool Management

## Overview

工具管理功能为数据拉取与分析系统提供 API 工具创建和管理能力。用户可以基于已拉取的会话数据创建可供大模型调用的工具，每个工具通过参数配置映射到数据查询的筛选条件。系统记录所有调用历史，便于监控和调试。

本设计遵循现有系统的架构模式：

- 后端采用 NestJS 模块化架构，包含 Entity、Service、Controller、DTO
- 前端采用 React + Ant Design 组件化开发
- 工具与会话的关系采用与 ChartConfig 相同的 OneToMany 模式

## Architecture

```mermaid
graph TB
    subgraph Frontend
        TM[ToolManagement Page]
        TL[ToolList Component]
        TF[ToolForm Component]
        TT[ToolTest Component]
        TH[ToolHistory Component]
    end

    subgraph Backend
        TC[ToolController]
        TS[ToolService]
        DAS[DataAnalysisService]
    end

    subgraph Database
        Tool[Tool Entity]
        TP[ToolParameter Entity]
        TI[ToolInvocation Entity]
        DS[DataSession Entity]
    end

    TM --> TL
    TM --> TF
    TM --> TT
    TM --> TH

    TL --> TC
    TF --> TC
    TT --> TC
    TH --> TC

    TC --> TS
    TS --> DAS
    TS --> Tool
    TS --> TP
    TS --> TI

    Tool --> DS
```

## Components and Interfaces

### Backend Components

#### 1. Tool Entity (`backend/src/entities/tool.entity.ts`)

```typescript
@Entity("tools")
export class Tool {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "session_id", type: "varchar", length: 36 })
  sessionId: string;

  @Column({ type: "varchar", length: 255 })
  name: string;

  @Column({ type: "text", nullable: true })
  description: string | null;

  @Column({ name: "endpoint_path", type: "varchar", length: 255, unique: true })
  endpointPath: string;

  @Column({ name: "is_enabled", type: "boolean", default: true })
  isEnabled: boolean;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt: Date;

  // Relations
  @ManyToOne(() => DataSession, (session) => session.tools)
  @JoinColumn({ name: "session_id" })
  session: DataSession;

  @OneToMany(() => ToolParameter, (param) => param.tool, { cascade: true })
  parameters: ToolParameter[];

  @OneToMany(() => ToolInvocation, (invocation) => invocation.tool)
  invocations: ToolInvocation[];
}
```

#### 2. ToolParameter Entity (`backend/src/entities/tool-parameter.entity.ts`)

```typescript
export enum ParameterType {
  STRING = "string",
  NUMBER = "number",
  BOOLEAN = "boolean",
  DATE = "date",
  ARRAY = "array",
}

export enum FilterOperator {
  EQ = "eq",
  NE = "ne",
  GT = "gt",
  LT = "lt",
  GTE = "gte",
  LTE = "lte",
  IN = "in",
  LIKE = "like",
  LIKE_PREFIX = "like_prefix", // 前缀匹配: value%
  LIKE_SUFFIX = "like_suffix", // 后缀匹配: %value
  LIKE_CONTAINS = "like_contains", // 包含匹配: %value%
  BETWEEN = "between",
  IS_NULL = "is_null",
  IS_NOT_NULL = "is_not_null",
}

@Entity("tool_parameters")
export class ToolParameter {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "tool_id", type: "varchar", length: 36 })
  toolId: string;

  @Column({ type: "varchar", length: 100 })
  name: string;

  @Column({ type: "enum", enum: ParameterType })
  type: ParameterType;

  @Column({ name: "mapped_field", type: "varchar", length: 255 })
  mappedField: string;

  @Column({ type: "enum", enum: FilterOperator })
  operator: FilterOperator;

  @Column({ name: "is_required", type: "boolean", default: false })
  isRequired: boolean;

  @Column({ name: "default_value", type: "text", nullable: true })
  defaultValue: string | null;

  @Column({ type: "varchar", length: 255, nullable: true })
  description: string | null;

  @Column({ name: "display_order", type: "int", default: 0 })
  displayOrder: number;

  @Column({ name: "fuzzy_search_enabled", type: "boolean", default: false })
  fuzzySearchEnabled: boolean;

  @ManyToOne(() => Tool, (tool) => tool.parameters)
  @JoinColumn({ name: "tool_id" })
  tool: Tool;
}
```

#### 3. ToolInvocation Entity (`backend/src/entities/tool-invocation.entity.ts`)

```typescript
export enum InvocationStatus {
  SUCCESS = "success",
  FAILED = "failed",
}

@Entity("tool_invocations")
export class ToolInvocation {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "tool_id", type: "varchar", length: 36 })
  toolId: string;

  @Column({ type: "enum", enum: InvocationStatus })
  status: InvocationStatus;

  @Column({ name: "input_params", type: "json" })
  inputParams: Record<string, any>;

  @Column({ name: "result_count", type: "int", nullable: true })
  resultCount: number | null;

  @Column({ name: "error_message", type: "text", nullable: true })
  errorMessage: string | null;

  @Column({ name: "execution_time_ms", type: "int", nullable: true })
  executionTimeMs: number | null;

  @CreateDateColumn({ name: "invoked_at" })
  invokedAt: Date;

  @ManyToOne(() => Tool, (tool) => tool.invocations)
  @JoinColumn({ name: "tool_id" })
  tool: Tool;
}
```

#### 4. ToolService (`backend/src/modules/tool/tool.service.ts`)

```typescript
interface CreateToolDto {
  sessionId: string;
  name: string;
  description?: string;
  parameters?: CreateToolParameterDto[];
}

interface CreateToolParameterDto {
  name: string;
  type: ParameterType;
  mappedField: string;
  operator: FilterOperator;
  isRequired?: boolean;
  defaultValue?: string;
  description?: string;
}

interface TestToolDto {
  toolId: string;
  params: Record<string, any>;
}

interface InvokeToolDto {
  params: Record<string, any>;
  page?: number;
  pageSize?: number;
}

@Injectable()
export class ToolService {
  // 创建工具
  async createTool(dto: CreateToolDto): Promise<Tool>;

  // 更新工具
  async updateTool(toolId: string, dto: UpdateToolDto): Promise<Tool>;

  // 删除工具
  async deleteTool(toolId: string): Promise<void>;

  // 获取工具列表
  async getToolsBySession(sessionId: string): Promise<Tool[]>;

  // 获取工具详情
  async getToolById(toolId: string): Promise<Tool>;

  // 通过端点路径获取工具
  async getToolByEndpoint(endpointPath: string): Promise<Tool>;

  // 测试工具
  async testTool(dto: TestToolDto): Promise<TestToolResult>;

  // 调用工具
  async invokeTool(
    toolId: string,
    dto: InvokeToolDto
  ): Promise<InvokeToolResult>;

  // 启用/禁用工具
  async setToolEnabled(toolId: string, enabled: boolean): Promise<Tool>;

  // 获取调用历史
  async getInvocationHistory(
    toolId: string,
    options?: PaginationOptions
  ): Promise<PaginatedResult<ToolInvocation>>;

  // 验证参数映射
  async validateParameterMapping(
    sessionId: string,
    mappedField: string
  ): Promise<boolean>;

  // 生成唯一端点路径
  private generateEndpointPath(sessionId: string, toolName: string): string;

  // 构建筛选条件
  private buildFilterConditions(
    parameters: ToolParameter[],
    inputParams: Record<string, any>
  ): FilterCondition[];
}
```

#### 5. ToolController (`backend/src/modules/tool/tool.controller.ts`)

```typescript
@Controller('tools')
@UseGuards(JwtAuthGuard)
export class ToolController {
  // CRUD endpoints
  @Post()
  async createTool(@Body() dto: CreateToolDto): Promise<ApiResponse<Tool>>;

  @Get('session/:sessionId')
  async getToolsBySession(@Param('sessionId') sessionId: string): Promise<ApiResponse<Tool[]>>;

  @Get(':id')
  async getToolById(@Param('id') id: string): Promise<ApiResponse<Tool>>;

  @Put(':id')
  async updateTool(@Param('id') id: string, @Body() dto: UpdateToolDto): Promise<ApiResponse<Tool>>;

  @Delete(':id')
  async deleteTool(@Param('id') id: string): Promise<ApiResponse<void>>;

  // Tool operations
  @Post(':id/test')
  async testTool(@Param('id') id: string, @Body() dto: TestToolDto): Promise<ApiResponse<TestToolResult>>;

  @Patch(':id/enabled')
  async setToolEnabled(@Param('id') id: string, @Body('enabled') enabled: boolean): Promise<ApiResponse<Tool>>;

  // Invocation history
  @Get(':id/invocations')
  async getInvocationHistory(@Param('id') id: string, @Query() query: PaginationQuery): Promise<ApiResponse<PaginatedResult<ToolInvocation>>>;
}

// Public API endpoint (no auth required for LLM calls)
@Controller('api/invoke')
export class ToolInvokeController {
  @Post(':endpointPath')
  async invokeTool(
    @Param('endpointPath') endpointPath: string,
    @Body() dto: InvokeToolDto
  ): Promise<ApiResponse<InvokeToolResult>>;
}
```

### Frontend Components

#### 1. ToolManagement Page (`frontend/src/pages/ToolManagement.tsx`)

主页面组件，包含工具列表和操作入口。

#### 2. ToolList Component (`frontend/src/components/tool-management/ToolList.tsx`)

显示会话下所有工具的列表，包含：

- 工具名称、描述
- API 端点路径
- 参数数量
- 启用/禁用状态
- 最后调用时间
- 操作按钮（编辑、删除、测试、查看历史）

#### 3. ToolForm Component (`frontend/src/components/tool-management/ToolForm.tsx`)

工具创建/编辑表单，包含：

- 基本信息（名称、描述）
- 参数配置（动态表单，支持添加/删除参数）
- 参数映射配置（选择字段、操作符）

#### 4. ToolTest Component (`frontend/src/components/tool-management/ToolTest.tsx`)

工具测试面板，包含：

- 参数输入表单
- 生成的筛选条件预览
- 测试结果展示（数据数量、样本数据）
- 错误信息展示

#### 5. ToolHistory Component (`frontend/src/components/tool-management/ToolHistory.tsx`)

调用历史记录表格，包含：

- 调用时间
- 输入参数
- 调用状态（成功/失败）
- 返回数据数量
- 执行时间
- 错误信息（如有）

## Data Models

### Database Schema

```sql
-- 工具表
CREATE TABLE tools (
  id VARCHAR(36) PRIMARY KEY,
  session_id VARCHAR(36) NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  endpoint_path VARCHAR(255) NOT NULL UNIQUE,
  is_enabled BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (session_id) REFERENCES data_sessions(id) ON DELETE CASCADE
);

-- 工具参数表
CREATE TABLE tool_parameters (
  id VARCHAR(36) PRIMARY KEY,
  tool_id VARCHAR(36) NOT NULL,
  name VARCHAR(100) NOT NULL,
  type ENUM('string', 'number', 'boolean', 'date', 'array') NOT NULL,
  mapped_field VARCHAR(255) NOT NULL,
  operator ENUM('eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'in', 'like', 'like_prefix', 'like_suffix', 'like_contains', 'between', 'is_null', 'is_not_null') NOT NULL,
  is_required BOOLEAN DEFAULT FALSE,
  default_value TEXT,
  description VARCHAR(255),
  display_order INT DEFAULT 0,
  fuzzy_search_enabled BOOLEAN DEFAULT FALSE,
  FOREIGN KEY (tool_id) REFERENCES tools(id) ON DELETE CASCADE
);

-- 工具调用记录表
CREATE TABLE tool_invocations (
  id VARCHAR(36) PRIMARY KEY,
  tool_id VARCHAR(36) NOT NULL,
  status ENUM('success', 'failed') NOT NULL,
  input_params JSON NOT NULL,
  result_count INT,
  error_message TEXT,
  execution_time_ms INT,
  invoked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tool_id) REFERENCES tools(id) ON DELETE CASCADE
);

-- 索引
CREATE INDEX idx_tools_session_id ON tools(session_id);
CREATE INDEX idx_tool_parameters_tool_id ON tool_parameters(tool_id);
CREATE INDEX idx_tool_invocations_tool_id ON tool_invocations(tool_id);
CREATE INDEX idx_tool_invocations_invoked_at ON tool_invocations(invoked_at);
```

### API Response Formats

#### Tool Response

```typescript
interface ToolResponse {
  id: string;
  sessionId: string;
  name: string;
  description: string | null;
  endpointPath: string;
  isEnabled: boolean;
  parameters: ToolParameterResponse[];
  createdAt: string;
  updatedAt: string;
  lastInvokedAt?: string;
  invocationCount?: number;
}
```

#### Invoke Tool Response

```typescript
interface InvokeToolResponse {
  success: boolean;
  data: any[];
  total: number;
  page: number;
  pageSize: number;
  executionTimeMs: number;
}
```

## Correctness Properties

_A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees._

Based on the prework analysis, the following properties have been identified for property-based testing:

### Property 1: Tool Creation Session Association

_For any_ valid session and tool configuration, creating a tool SHALL result in a persisted tool record with the correct sessionId association.

**Validates: Requirements 1.1**

### Property 2: Unique Endpoint Generation

_For any_ set of tools created (regardless of session or name), all generated endpoint paths SHALL be unique across the entire system.

**Validates: Requirements 1.2**

### Property 3: Tool Name Validation

_For any_ tool creation request, if the name is empty or missing, the system SHALL reject the request; if the name is provided, the tool SHALL be created successfully.

**Validates: Requirements 1.3**

### Property 4: Multiple Tools Per Session

_For any_ session and any number N of valid tool configurations, creating N tools for that session SHALL result in N distinct tool records all associated with that session.

**Validates: Requirements 1.4**

### Property 5: Parameter Configuration Persistence

_For any_ tool parameter with name, type, mappedField, and operator, after creation, querying the parameter SHALL return the exact same configuration values.

**Validates: Requirements 2.1, 2.3**

### Property 6: Parameter Type Support

_For any_ parameter type in {string, number, boolean, date, array}, creating a parameter with that type SHALL succeed and the type SHALL be correctly persisted.

**Validates: Requirements 2.2**

### Property 7: Default Value Application

_For any_ tool parameter with a configured default value, when the tool is invoked without providing that parameter, the query SHALL use the default value as the filter value.

**Validates: Requirements 2.5**

### Property 8: Field Mapping Validation

_For any_ parameter mapping configuration, if the mappedField does not exist in the session's data schema, the system SHALL reject the configuration with a validation error.

**Validates: Requirements 2.6**

### Property 9: Filter Condition Generation

_For any_ tool with parameters and any set of input values, the generated filter conditions SHALL correctly map each parameter to its configured field and operator with the provided value.

**Validates: Requirements 3.2**

### Property 10: Required Parameter Validation

_For any_ tool with required parameters, invoking the tool without providing all required parameters SHALL result in a validation error.

**Validates: Requirements 4.2**

### Property 11: Parameter Type Validation

_For any_ tool invocation, if a parameter value does not match its configured type (e.g., string provided for number type), the system SHALL return a type validation error.

**Validates: Requirements 4.3**

### Property 12: Pagination Consistency

_For any_ tool invocation with pagination parameters (page, pageSize), the returned data count SHALL not exceed pageSize, and the total SHALL reflect the full result count.

**Validates: Requirements 4.4**

### Property 13: Invocation Recording Completeness

_For any_ tool invocation (success or failure), the system SHALL create an invocation record containing: timestamp, status, input parameters, and (if successful) result count or (if failed) error message.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.6**

### Property 14: Invocation History Ordering

_For any_ tool's invocation history query, the returned records SHALL be sorted by invocation time in descending order (most recent first).

**Validates: Requirements 5.5**

### Property 15: Tool Update Persistence

_For any_ tool update operation with new name, description, or parameters, after the update, querying the tool SHALL return the updated values.

**Validates: Requirements 6.3**

### Property 16: Tool Cascade Delete

_For any_ tool with associated parameters and invocation history, deleting the tool SHALL also remove all associated parameters and invocation records.

**Validates: Requirements 6.4**

### Property 17: Default Enabled Status

_For any_ newly created tool, the isEnabled status SHALL be true by default.

**Validates: Requirements 7.1**

### Property 18: Disabled Tool Rejection

_For any_ disabled tool, all invocation attempts SHALL fail with an error indicating the tool is disabled.

**Validates: Requirements 7.2, 7.3**

### Property 19: Tool Re-enable

_For any_ tool that was disabled and then re-enabled, subsequent invocations SHALL succeed (assuming valid parameters).

**Validates: Requirements 7.4**

### Property 20: Fuzzy Search Operator Application

_For any_ parameter configured with fuzzy search (like_prefix, like_suffix, like_contains), when the tool is invoked with a string value, the generated filter condition SHALL apply the correct wildcard pattern.

**Validates: Requirements 2.7, 2.8**

## Error Handling

### Backend Error Handling

| Error Scenario             | HTTP Status | Error Code             | Message                                       |
| -------------------------- | ----------- | ---------------------- | --------------------------------------------- |
| Tool not found             | 404         | TOOL_NOT_FOUND         | 工具不存在                                    |
| Session not found          | 404         | SESSION_NOT_FOUND      | 会话不存在                                    |
| Tool disabled              | 403         | TOOL_DISABLED          | 工具已禁用                                    |
| Missing required parameter | 400         | MISSING_REQUIRED_PARAM | 缺少必填参数: {paramName}                     |
| Invalid parameter type     | 400         | INVALID_PARAM_TYPE     | 参数类型错误: {paramName} 应为 {expectedType} |
| Invalid field mapping      | 400         | INVALID_FIELD_MAPPING  | 字段 {fieldName} 不存在于数据表中             |
| Duplicate endpoint         | 409         | DUPLICATE_ENDPOINT     | 端点路径已存在                                |
| Query execution error      | 500         | QUERY_ERROR            | 数据查询失败: {details}                       |

### Error Response Format

```typescript
interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: any;
  };
}
```

### Frontend Error Handling

- Display error messages using Ant Design's `message.error()` for transient errors
- Use `Modal.error()` for critical errors requiring user acknowledgment
- Show inline validation errors in forms using Form.Item's error state
- Implement retry logic for network failures with exponential backoff

## Testing Strategy

### Unit Tests

Unit tests focus on specific examples, edge cases, and error conditions:

1. **Service Layer Tests**

   - Test tool CRUD operations with mock repositories
   - Test parameter validation logic
   - Test filter condition building with various parameter combinations
   - Test error handling for invalid inputs

2. **Controller Layer Tests**

   - Test request validation with DTOs
   - Test authentication guard behavior
   - Test response format consistency

3. **Frontend Component Tests**
   - Test form validation behavior
   - Test component rendering with various props
   - Test user interaction flows

### Property-Based Tests

Property-based tests verify universal properties across all inputs. Each property test MUST:

- Run minimum 100 iterations
- Reference the design document property it validates
- Use tag format: **Feature: tool-management, Property {number}: {property_text}**

**Testing Library**: Use `fast-check` for TypeScript property-based testing.

**Property Test Implementation Pattern**:

```typescript
import fc from "fast-check";

describe("Tool Management Properties", () => {
  // Feature: tool-management, Property 2: Unique Endpoint Generation
  it("should generate unique endpoints for all tools", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            sessionId: fc.uuid(),
            name: fc.string({ minLength: 1, maxLength: 100 }),
          }),
          { minLength: 2, maxLength: 50 }
        ),
        (toolConfigs) => {
          const endpoints = toolConfigs.map((config) =>
            generateEndpointPath(config.sessionId, config.name)
          );
          const uniqueEndpoints = new Set(endpoints);
          return uniqueEndpoints.size === endpoints.length;
        }
      ),
      { numRuns: 100 }
    );
  });
});
```

### Integration Tests

- Test complete tool creation → test → invoke flow
- Test cascade delete behavior
- Test concurrent tool invocations
- Test pagination across large datasets

### Test Data Generators

```typescript
// Arbitrary for valid tool configuration
const toolConfigArb = fc.record({
  name: fc.string({ minLength: 1, maxLength: 255 }),
  description: fc.option(fc.string({ maxLength: 1000 })),
  parameters: fc.array(parameterConfigArb, { maxLength: 10 }),
});

// Arbitrary for parameter configuration
const parameterConfigArb = fc.record({
  name: fc.string({ minLength: 1, maxLength: 100 }),
  type: fc.constantFrom("string", "number", "boolean", "date", "array"),
  mappedField: fc.string({ minLength: 1, maxLength: 255 }),
  operator: fc.constantFrom("eq", "ne", "gt", "lt", "gte", "lte", "in", "like"),
  isRequired: fc.boolean(),
  defaultValue: fc.option(fc.string()),
});
```
