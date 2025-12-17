# 字段处理功能增强

## 概述

我们成功实现了对"字段配置与标注"功能的全面增强，支持：

1. ✅ 手动添加自定义字段
2. ✅ 修复入库字段名清空后自动填充的 bug
3. ✅ 每个字段支持 JS 代码处理
4. ✅ 每个字段支持选择参数（多选），按顺序传入 JS 函数

## 功能详情

### 1. 手动添加自定义字段

- **功能**：用户可以添加不存在于原始数据中的自定义字段
- **用途**：用于计算字段、组合字段、转换字段等
- **界面**：点击"添加字段"按钮，弹出模态框输入字段信息
- **字段属性**：
  - 字段名称（唯一标识）
  - 入库字段名（数据库列名）
  - 字段标签（中文显示名）
  - 字段类型（数据类型）

### 2. 修复入库字段名清空 bug

- **问题**：之前清空入库字段名后会自动填充原始字段名
- **解决**：修改 Input 组件的 onChange 逻辑，只在用户主动输入时更新
- **效果**：现在可以完全清空入库字段名，不会自动回填

### 3. JS 代码处理功能

- **功能**：每个字段都可以配置 JavaScript 处理代码
- **用途**：数据转换、计算、格式化、条件判断等
- **界面**：点击"配置"按钮打开代码编辑器抽屉
- **安全性**：使用 vm2 沙箱环境，限制危险操作
- **工具函数**：提供 formatDate、formatNumber、formatString、calculate 等实用函数

### 4. 参数选择功能

- **功能**：为每个字段选择处理函数的参数字段
- **支持**：多选，按选择顺序传入函数
- **限制**：只能选择原始字段作为参数（不包括自定义字段）
- **访问**：在 JS 代码中使用 param0、param1、param2...访问参数

## 技术实现

### 后端实现

#### 1. 数据库结构更新

```sql
-- 为 field_annotations 表添加新字段
ALTER TABLE `field_annotations`
ADD COLUMN `is_custom_field` BOOLEAN DEFAULT FALSE COMMENT '是否为用户手动添加的字段',
ADD COLUMN `processing_code` TEXT NULL COMMENT 'JS处理代码',
ADD COLUMN `processing_params` JSON NULL COMMENT '处理函数的参数字段列表';
```

#### 2. 字段处理服务

- **文件**：`backend/src/common/field-processor/field-processor.service.ts`
- **功能**：
  - 安全的 JS 代码执行（vm2 沙箱）
  - 代码验证和测试
  - 工具函数提供
  - 错误处理和超时控制

#### 3. API 端点

- `POST /data-fetch/validate-processing-code` - 验证 JS 代码
- `POST /data-fetch/test-processing-code` - 测试 JS 代码
- `GET /data-fetch/processing-code-examples` - 获取代码示例

#### 4. 数据处理集成

- 在数据拉取时自动应用字段处理
- 支持自定义字段的创建和处理
- 保持原有字段映射功能的兼容性

### 前端实现

#### 1. 增强的字段选择器

- **文件**：`frontend/src/components/data-fetch/EnhancedFieldSelector.tsx`
- **功能**：
  - 自定义字段添加
  - 代码编辑器集成
  - 参数选择界面
  - 代码测试功能

#### 2. 代码编辑器

- **文件**：`frontend/src/components/common/CodeEditor.tsx`
- **功能**：简单的代码编辑器，支持语法高亮

#### 3. 数据结构更新

- 扩展 fieldMappings 接口支持新属性
- 更新所有相关组件的类型定义
- 保持向后兼容性

## 使用示例

### 1. 字符串拼接

```javascript
// 将两个字段拼接
return param0 + "-" + param1;
```

### 2. 数值计算

```javascript
// 计算总价
return (param0 || 0) + (param1 || 0);
```

### 3. 条件判断

```javascript
// 根据分数分级
if (param0 > 100) {
  return "高";
} else if (param0 > 50) {
  return "中";
} else {
  return "低";
}
```

### 4. 日期格式化

```javascript
// 格式化日期
return utils.formatDate(param0, "YYYY-MM-DD");
```

### 5. 数值格式化

```javascript
// 保留2位小数
return utils.formatNumber(param0, 2);
```

## 安全考虑

1. **沙箱环境**：使用 vm2 创建安全的执行环境
2. **关键词过滤**：禁止使用危险的 JavaScript 关键词
3. **超时控制**：限制代码执行时间为 1 秒
4. **错误处理**：捕获并记录所有执行错误
5. **参数验证**：验证代码语法和参数有效性

## 测试功能

- **代码验证**：检查语法和安全性
- **实时测试**：使用样本数据测试代码
- **结果预览**：显示处理结果和错误信息
- **参数展示**：显示测试时使用的参数值

## 兼容性

- ✅ 向后兼容现有字段映射功能
- ✅ 支持原有的字段标注和显示设置
- ✅ 保持现有 API 接口不变
- ✅ 数据库迁移安全无损

## 部署状态

- ✅ 后端服务运行正常（端口 3001）
- ✅ 前端应用运行正常（端口 3000）
- ✅ 数据库迁移已完成
- ✅ 所有新功能已集成到现有工作流

## 下一步

用户现在可以：

1. 访问 http://localhost:3000 使用应用
2. 在字段配置步骤中添加自定义字段
3. 为任何字段配置 JS 处理代码
4. 选择参数字段并测试代码
5. 正常进行数据拉取，系统会自动应用字段处理

所有功能已经完全集成到现有的工作流中，用户体验流畅且功能强大。
