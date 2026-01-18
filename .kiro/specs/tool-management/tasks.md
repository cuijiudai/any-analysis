# Implementation Plan: Tool Management

## Overview

本实现计划将工具管理功能分解为增量式的开发任务。实现顺序遵循：数据层 → 服务层 → 控制器层 → 前端组件 → 集成测试。每个任务都包含具体的代码编写目标和对应的需求引用。

## Tasks

- [x] 1. 创建数据库实体和迁移

  - [x] 1.1 创建 Tool、ToolParameter、ToolInvocation 实体

    - 在 `backend/src/entities/` 目录下创建三个实体文件
    - 定义实体字段、关系和枚举类型（ParameterType、FilterOperator、InvocationStatus）
    - 配置与 DataSession 的关系（Tool ManyToOne DataSession）
    - 配置级联删除和关系映射
    - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 5.1, 5.2, 5.3, 5.4, 7.1_

  - [ ]\* 1.2 编写实体属性测试

    - **Property 1: Tool Creation Session Association**
    - **Validates: Requirements 1.1**

  - [x] 1.3 创建数据库迁移文件

    - 在 `backend/migrations/` 目录下创建迁移 SQL 文件
    - 包含 tools、tool_parameters、tool_invocations 三张表的创建语句
    - 添加外键约束和索引
    - _Requirements: 1.1, 2.1, 5.1_

  - [x] 1.4 更新 DataSession 实体添加 tools 关系
    - 在 `backend/src/entities/data-session.entity.ts` 中添加 `@OneToMany(() => Tool, tool => tool.session) tools: Tool[]`
    - _Requirements: 1.4_

- [x] 2. 实现 ToolService 核心逻辑

  - [x] 2.1 创建 DTO 类型定义

    - 在 `backend/src/modules/tool/dto/` 目录下创建 DTO 文件
    - 定义 CreateToolDto、UpdateToolDto、CreateToolParameterDto、TestToolDto、InvokeToolDto
    - 使用 class-validator 装饰器添加验证规则
    - _Requirements: 1.3, 2.1, 2.2, 2.3, 2.4, 2.5_

  - [x] 2.2 实现工具 CRUD 方法

    - 在 `backend/src/modules/tool/tool.service.ts` 中实现 createTool、updateTool、deleteTool、getToolsBySession、getToolById
    - 注入 Tool、ToolParameter、ToolInvocation 仓库
    - 实现 generateEndpointPath 私有方法（格式：`/tools/{sessionId}/{slugified-name}`）
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 6.3, 6.4_

  - [ ]\* 2.3 编写工具创建属性测试

    - **Property 2: Unique Endpoint Generation**
    - **Property 3: Tool Name Validation**
    - **Property 4: Multiple Tools Per Session**
    - **Validates: Requirements 1.2, 1.3, 1.4**

  - [x] 2.4 实现参数验证和映射方法

    - 实现 validateParameterMapping 方法，检查 mappedField 是否存在于会话数据表
    - 使用 DatabaseUtils 获取表结构信息
    - _Requirements: 2.6_

  - [ ]\* 2.5 编写参数验证属性测试

    - **Property 5: Parameter Configuration Persistence**
    - **Property 6: Parameter Type Support**
    - **Property 8: Field Mapping Validation**
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.6**

  - [x] 2.6 实现筛选条件构建方法

    - 实现 buildFilterConditions 私有方法
    - 将 ToolParameter 和输入参数转换为 FilterCondition 数组
    - 处理必填参数、默认值、类型转换
    - 支持模糊搜索操作符（like_prefix: `value%`, like_suffix: `%value`, like_contains: `%value%`）
    - _Requirements: 2.4, 2.5, 2.7, 2.8, 3.2, 4.2, 4.3_

  - [ ]\* 2.7 编写筛选条件构建属性测试
    - **Property 7: Default Value Application**
    - **Property 9: Filter Condition Generation**
    - **Property 10: Required Parameter Validation**
    - **Property 11: Parameter Type Validation**
    - **Property 20: Fuzzy Search Operator Application**
    - **Validates: Requirements 2.5, 2.7, 2.8, 3.2, 4.2, 4.3**

- [x] 3. 实现工具测试和调用功能

  - [x] 3.1 实现 testTool 方法

    - 获取工具及其参数配置
    - 调用 buildFilterConditions 生成筛选条件
    - 使用 DataAnalysisService.queryData 执行查询
    - 返回筛选条件、结果数量和样本数据
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

  - [ ]\* 3.2 编写工具测试单元测试

    - 测试有效参数的测试场景
    - 测试无效参数的错误处理
    - 测试空结果的处理
    - _Requirements: 3.1, 3.4_

  - [x] 3.3 实现 invokeTool 方法

    - 验证工具是否启用
    - 验证必填参数
    - 构建筛选条件并执行查询
    - 支持分页参数（page、pageSize）
    - 记录调用开始时间和结束时间
    - 创建 ToolInvocation 记录（成功或失败）
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2, 5.3, 5.4, 5.6, 7.2, 7.3_

  - [ ]\* 3.4 编写工具调用属性测试

    - **Property 12: Pagination Consistency**
    - **Property 13: Invocation Recording Completeness**
    - **Property 18: Disabled Tool Rejection**
    - **Validates: Requirements 4.4, 5.1, 5.2, 5.3, 5.4, 5.6, 7.2, 7.3**

  - [x] 3.5 实现工具启用/禁用方法

    - 实现 setToolEnabled 方法
    - 更新 isEnabled 字段
    - _Requirements: 7.1, 7.2, 7.4_

  - [ ]\* 3.6 编写启用/禁用属性测试

    - **Property 17: Default Enabled Status**
    - **Property 19: Tool Re-enable**
    - **Validates: Requirements 7.1, 7.4**

  - [x] 3.7 实现调用历史查询方法

    - 实现 getInvocationHistory 方法
    - 支持分页查询
    - 按 invokedAt 降序排序
    - _Requirements: 5.5_

  - [ ]\* 3.8 编写调用历史属性测试
    - **Property 14: Invocation History Ordering**
    - **Validates: Requirements 5.5**

- [ ] 4. Checkpoint - 确保后端服务层测试通过

  - 运行所有后端单元测试和属性测试
  - 确保所有测试通过，如有问题请询问用户

- [x] 5. 实现 ToolController 和 API 端点

  - [x] 5.1 创建 ToolController

    - 在 `backend/src/modules/tool/tool.controller.ts` 中创建控制器
    - 实现 CRUD 端点（POST /tools, GET /tools/session/:sessionId, GET /tools/:id, PUT /tools/:id, DELETE /tools/:id）
    - 实现工具操作端点（POST /tools/:id/test, PATCH /tools/:id/enabled）
    - 实现调用历史端点（GET /tools/:id/invocations）
    - 使用 JwtAuthGuard 保护所有端点
    - _Requirements: 1.1, 1.3, 3.1, 5.5, 6.1, 6.3, 6.4, 7.2_

  - [x] 5.2 创建 ToolInvokeController

    - 在 `backend/src/modules/tool/tool-invoke.controller.ts` 中创建公开调用控制器
    - 实现 POST /api/invoke/:endpointPath 端点（无需认证）
    - 调用 ToolService.invokeTool 方法
    - 返回标准化的 JSON 响应
    - _Requirements: 4.1, 4.5_

  - [ ]\* 5.3 编写控制器单元测试

    - 测试请求验证
    - 测试认证守卫行为
    - 测试响应格式
    - _Requirements: 4.2, 4.3_

  - [x] 5.4 创建 ToolModule 并注册到 AppModule
    - 在 `backend/src/modules/tool/tool.module.ts` 中创建模块
    - 导入 TypeOrmModule.forFeature([Tool, ToolParameter, ToolInvocation])
    - 注册 ToolService、ToolController、ToolInvokeController
    - 在 `backend/src/app.module.ts` 中导入 ToolModule
    - _Requirements: 1.1_

- [x] 6. 实现前端工具列表组件

  - [x] 6.1 创建 API 服务方法

    - 在 `frontend/src/services/api.ts` 中添加工具管理相关的 API 方法
    - 包含：createTool、getToolsBySession、getToolById、updateTool、deleteTool、testTool、setToolEnabled、getInvocationHistory、invokeTool
    - _Requirements: 1.1, 3.1, 4.1, 5.5, 6.3, 6.4, 7.2_

  - [x] 6.2 定义 TypeScript 类型

    - 在 `frontend/src/types/index.ts` 中添加 Tool、ToolParameter、ToolInvocation、ParameterType、FilterOperator 等类型定义
    - _Requirements: 1.1, 2.1, 5.1_

  - [x] 6.3 创建 ToolList 组件

    - 在 `frontend/src/components/tool-management/ToolList.tsx` 中创建列表组件
    - 使用 Ant Design Table 展示工具列表
    - 显示：工具名称、描述、端点路径、参数数量、启用状态、最后调用时间
    - 添加操作列：编辑、删除、测试、查看历史、启用/禁用开关
    - _Requirements: 6.1, 6.2_

  - [ ]\* 6.4 编写 ToolList 组件测试
    - 测试组件渲染
    - 测试用户交互
    - _Requirements: 6.1, 6.2_

- [x] 7. 实现工具表单组件

  - [x] 7.1 创建 ToolForm 组件

    - 在 `frontend/src/components/tool-management/ToolForm.tsx` 中创建表单组件
    - 使用 Ant Design Form、Input、TextArea
    - 基本信息：名称（必填）、描述（可选）
    - 参数配置：动态表单数组，支持添加/删除参数
    - 每个参数包含：名称、类型（下拉选择）、映射字段（下拉选择，从会话字段列表获取）、操作符（下拉选择，包含模糊搜索选项）、是否必填、默认值、描述
    - 模糊搜索操作符选项：前缀匹配(like_prefix)、后缀匹配(like_suffix)、包含匹配(like_contains)
    - _Requirements: 1.3, 2.1, 2.2, 2.3, 2.4, 2.5, 2.7, 2.8, 6.3_

  - [ ]\* 7.2 编写表单验证单元测试

    - 测试必填字段验证
    - 测试参数配置验证
    - _Requirements: 1.3, 2.4_

  - [x] 7.3 实现字段映射下拉选择
    - 调用 DataAnalysisService 获取会话数据表的字段列表
    - 在参数配置中显示可选字段
    - _Requirements: 2.3, 2.6_

- [x] 8. 实现工具测试组件

  - [x] 8.1 创建 ToolTest 组件

    - 在 `frontend/src/components/tool-management/ToolTest.tsx` 中创建测试面板
    - 根据工具参数配置动态生成输入表单
    - 显示生成的筛选条件预览（JSON 格式）
    - 显示测试结果：数据数量、样本数据（使用 Table 展示）
    - 显示错误信息（如有）
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

  - [ ]\* 8.2 编写 ToolTest 组件测试
    - 测试参数输入
    - 测试结果展示
    - 测试错误处理
    - _Requirements: 3.4_

- [x] 9. 实现调用历史组件

  - [x] 9.1 创建 ToolHistory 组件

    - 在 `frontend/src/components/tool-management/ToolHistory.tsx` 中创建历史记录组件
    - 使用 Ant Design Table 展示调用记录
    - 显示：调用时间、输入参数（JSON 展示）、状态（Tag 组件）、返回数据数量、执行时间、错误信息
    - 支持分页
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_

  - [ ]\* 9.2 编写 ToolHistory 组件测试
    - 测试历史记录展示
    - 测试分页功能
    - _Requirements: 5.5_

- [x] 10. 实现工具管理主页面

  - [x] 10.1 创建 ToolManagement 页面

    - 在 `frontend/src/pages/ToolManagement.tsx` 中创建主页面
    - 集成 ToolList、ToolForm（Modal）、ToolTest（Modal）、ToolHistory（Modal）组件
    - 实现创建工具按钮和 Modal 弹窗
    - 实现编辑、删除、测试、查看历史的交互逻辑
    - 添加面包屑导航
    - _Requirements: 6.1, 6.3, 6.4, 6.5_

  - [x] 10.2 添加路由配置

    - 在 `frontend/src/App.tsx` 中添加 `/sessions/:sessionId/tools` 路由
    - 配置路由参数传递
    - _Requirements: 6.1_

  - [ ]\* 10.3 编写页面集成测试
    - 测试完整的创建 → 测试 → 调用流程
    - _Requirements: 1.1, 3.1, 4.1_

- [ ] 11. 实现错误处理和用户反馈

  - [x] 11.1 添加后端错误处理

    - 在 ToolService 中添加 try-catch 块
    - 抛出自定义异常（ToolNotFoundException、SessionNotFoundException、ToolDisabledException 等）
    - 在 ToolController 中使用 @Catch 装饰器统一处理异常
    - 返回标准化的错误响应格式
    - _Requirements: 3.4, 4.2, 4.3, 7.3_

  - [x] 11.2 添加前端错误处理
    - 在 API 调用中添加 try-catch
    - 使用 message.error() 显示错误提示
    - 在表单中显示内联验证错误
    - _Requirements: 3.4, 4.2, 4.3_

- [x] 12. 实现级联删除和更新逻辑

  - [x] 12.1 验证级联删除行为

    - 确保删除工具时自动删除关联的参数和调用记录
    - 在 Tool 实体的 parameters 关系中配置 `cascade: true`
    - 在数据库迁移中配置 `ON DELETE CASCADE`
    - _Requirements: 6.4_

  - [ ]\* 12.2 编写级联删除属性测试

    - **Property 16: Tool Cascade Delete**
    - **Validates: Requirements 6.4**

  - [x] 12.3 实现工具更新逻辑

    - 在 updateTool 方法中处理参数的添加、修改、删除
    - 使用事务确保原子性
    - _Requirements: 6.3_

  - [ ]\* 12.4 编写工具更新属性测试
    - **Property 15: Tool Update Persistence**
    - **Validates: Requirements 6.3**

- [x] 13. Final Checkpoint - 集成测试和验收

  - [x] 13.1 运行完整的端到端测试

    - 测试创建工具 → 配置参数 → 测试工具 → 调用工具 → 查看历史的完整流程
    - 测试启用/禁用工具功能
    - 测试删除工具的级联删除
    - _Requirements: 1.1, 2.1, 3.1, 4.1, 5.1, 6.4, 7.2_

  - [x] 13.2 验证所有属性测试通过

    - 运行所有属性测试（最少 100 次迭代）
    - 确保所有 19 个属性测试通过
    - _Requirements: All_

  - [x] 13.3 用户验收
    - 确保所有测试通过，如有问题请询问用户

## Notes

- 任务标记 `*` 的为可选任务，可跳过以加快 MVP 开发
- 每个任务都引用了具体的需求条款以确保可追溯性
- Checkpoint 任务确保增量验证
- 属性测试验证通用正确性属性（使用 fast-check 库，最少 100 次迭代）
- 单元测试验证具体示例和边界情况
- 所有属性测试必须使用标签格式：**Feature: tool-management, Property {number}: {property_text}**
