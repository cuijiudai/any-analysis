import React, { useEffect } from "react";
import {
  Modal,
  Form,
  Input,
  Select,
  Switch,
  Button,
  Space,
  Card,
  Row,
  Col,
  Divider,
  Typography,
} from "antd";
import {
  PlusOutlined,
  MinusCircleOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import { Tool, ParameterType, ToolFilterOperator } from "../../types";
import {
  CreateToolRequest,
  UpdateToolRequest,
  CreateToolParameterRequest,
} from "../../services/api";

const { TextArea } = Input;
const { Text } = Typography;

// 字段信息类型
interface FieldInfo {
  name: string;
  label: string;
  type: string;
}

// 组件 Props
export interface ToolFormProps {
  visible: boolean;
  tool?: Tool | null; // 编辑时传入现有工具
  sessionId: string;
  fields: FieldInfo[]; // 会话数据表的字段列表
  onSubmit: (values: CreateToolRequest | UpdateToolRequest) => Promise<void>;
  onCancel: () => void;
  loading?: boolean;
}

// 参数类型选项
const parameterTypeOptions: Array<{ value: ParameterType; label: string }> = [
  { value: "string", label: "字符串" },
  { value: "number", label: "数字" },
  { value: "boolean", label: "布尔值" },
  { value: "date", label: "日期" },
  { value: "array", label: "数组" },
];

// 操作符选项
const operatorOptions: Array<{
  value: ToolFilterOperator;
  label: string;
  description?: string;
}> = [
  { value: "eq", label: "等于", description: "精确匹配" },
  { value: "ne", label: "不等于", description: "排除匹配" },
  { value: "gt", label: "大于", description: "数值比较" },
  { value: "lt", label: "小于", description: "数值比较" },
  { value: "gte", label: "大于等于", description: "数值比较" },
  { value: "lte", label: "小于等于", description: "数值比较" },
  { value: "in", label: "包含于", description: "值在列表中" },
  { value: "like", label: "模糊匹配", description: "通用模糊搜索" },
  { value: "like_prefix", label: "前缀匹配", description: "以指定值开头" },
  { value: "like_suffix", label: "后缀匹配", description: "以指定值结尾" },
  { value: "like_contains", label: "包含匹配", description: "包含指定值" },
  { value: "between", label: "区间", description: "在两个值之间" },
  { value: "is_null", label: "为空", description: "值为空" },
  { value: "is_not_null", label: "不为空", description: "值不为空" },
];

// 表单值类型
interface FormValues {
  name: string;
  description?: string;
  parameters?: Array<{
    name: string;
    type: ParameterType;
    mappedField: string;
    operator: ToolFilterOperator;
    isRequired: boolean;
    defaultValue?: string;
    description?: string;
  }>;
}

export const ToolForm: React.FC<ToolFormProps> = ({
  visible,
  tool,
  sessionId,
  fields,
  onSubmit,
  onCancel,
  loading = false,
}) => {
  const [form] = Form.useForm<FormValues>();
  const isEditMode = !!tool;

  // 编辑模式下回显数据
  useEffect(() => {
    if (visible && tool) {
      form.setFieldsValue({
        name: tool.name,
        description: tool.description || undefined,
        parameters: tool.parameters?.map((param) => ({
          name: param.name,
          type: param.type,
          mappedField: param.mappedField,
          operator: param.operator,
          isRequired: param.isRequired,
          defaultValue: param.defaultValue || undefined,
          description: param.description || undefined,
        })),
      });
    } else if (visible && !tool) {
      form.resetFields();
    }
  }, [visible, tool, form]);

  // 处理表单提交
  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();

      // 构建参数数据
      const parameters: CreateToolParameterRequest[] | undefined =
        values.parameters?.map((param, index) => ({
          name: param.name,
          type: param.type,
          mappedField: param.mappedField,
          operator: param.operator,
          isRequired: param.isRequired || false,
          defaultValue: param.defaultValue,
          description: param.description,
          displayOrder: index,
          fuzzySearchEnabled: [
            "like",
            "like_prefix",
            "like_suffix",
            "like_contains",
          ].includes(param.operator),
        }));

      if (isEditMode) {
        // 更新模式
        const updateData: UpdateToolRequest = {
          name: values.name,
          description: values.description,
          parameters,
        };
        await onSubmit(updateData);
      } else {
        // 创建模式
        const createData: CreateToolRequest = {
          sessionId,
          name: values.name,
          description: values.description,
          parameters,
        };
        await onSubmit(createData);
      }
    } catch (error) {
      console.error("表单验证失败:", error);
    }
  };

  // 处理取消
  const handleCancel = () => {
    form.resetFields();
    onCancel();
  };

  return (
    <Modal
      title={
        <Space>
          <SettingOutlined />
          {isEditMode ? `编辑工具 - ${tool?.name}` : "创建工具"}
        </Space>
      }
      open={visible}
      onCancel={handleCancel}
      width={900}
      footer={[
        <Button key="cancel" onClick={handleCancel}>
          取消
        </Button>,
        <Button
          key="submit"
          type="primary"
          onClick={handleSubmit}
          loading={loading}
        >
          {isEditMode ? "更新" : "创建"}
        </Button>,
      ]}
      destroyOnClose
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          parameters: [],
        }}
      >
        {/* 基本信息 */}
        <Card title="基本信息" size="small" style={{ marginBottom: 16 }}>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="name"
                label="工具名称"
                rules={[
                  { required: true, message: "请输入工具名称" },
                  { max: 255, message: "名称不能超过255个字符" },
                ]}
              >
                <Input placeholder="请输入工具名称" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="description" label="描述">
                <TextArea
                  placeholder="请输入工具描述（可选）"
                  rows={1}
                  maxLength={1000}
                  showCount
                />
              </Form.Item>
            </Col>
          </Row>
        </Card>

        {/* 参数配置 */}
        <Card
          title="参数配置"
          size="small"
          extra={
            <Text type="secondary" style={{ fontSize: 12 }}>
              配置工具的输入参数，每个参数映射到数据表的筛选条件
            </Text>
          }
        >
          <Form.List name="parameters">
            {(formFields, { add, remove }) => (
              <>
                {formFields.map((formField, index) => (
                  <Card
                    key={formField.key}
                    size="small"
                    style={{ marginBottom: 12, backgroundColor: "#fafafa" }}
                    title={
                      <Space>
                        <Text strong>参数 {index + 1}</Text>
                      </Space>
                    }
                    extra={
                      <Button
                        type="text"
                        danger
                        icon={<MinusCircleOutlined />}
                        onClick={() => remove(formField.name)}
                      >
                        删除
                      </Button>
                    }
                  >
                    <Row gutter={16}>
                      {/* 第一行：参数名称、类型、映射字段 */}
                      <Col span={8}>
                        <Form.Item
                          {...formField}
                          name={[formField.name, "name"]}
                          label="参数名称"
                          rules={[
                            { required: true, message: "请输入参数名称" },
                            { max: 100, message: "名称不能超过100个字符" },
                            {
                              pattern: /^[a-zA-Z_][a-zA-Z0-9_]*$/,
                              message:
                                "参数名称只能包含字母、数字和下划线，且不能以数字开头",
                            },
                          ]}
                        >
                          <Input placeholder="如: keyword, startDate" />
                        </Form.Item>
                      </Col>
                      <Col span={8}>
                        <Form.Item
                          {...formField}
                          name={[formField.name, "type"]}
                          label="参数类型"
                          rules={[
                            { required: true, message: "请选择参数类型" },
                          ]}
                        >
                          <Select placeholder="选择类型">
                            {parameterTypeOptions.map((option) => (
                              <Select.Option
                                key={option.value}
                                value={option.value}
                              >
                                {option.label}
                              </Select.Option>
                            ))}
                          </Select>
                        </Form.Item>
                      </Col>
                      <Col span={8}>
                        <Form.Item
                          {...formField}
                          name={[formField.name, "mappedField"]}
                          label="映射字段"
                          rules={[
                            { required: true, message: "请选择映射字段" },
                          ]}
                        >
                          <Select
                            placeholder="选择数据表字段"
                            showSearch
                            optionFilterProp="children"
                          >
                            {fields.length > 0 ? (
                              fields.map((f: FieldInfo) => (
                                <Select.Option key={f.name} value={f.name}>
                                  {f.label} ({f.name}) - {f.type}
                                </Select.Option>
                              ))
                            ) : (
                              <Select.Option disabled value="">
                                暂无可用字段
                              </Select.Option>
                            )}
                          </Select>
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={16}>
                      {/* 第二行：操作符、是否必填、默认值 */}
                      <Col span={8}>
                        <Form.Item
                          {...formField}
                          name={[formField.name, "operator"]}
                          label="操作符"
                          rules={[{ required: true, message: "请选择操作符" }]}
                        >
                          <Select placeholder="选择操作符">
                            {operatorOptions.map((option) => (
                              <Select.Option
                                key={option.value}
                                value={option.value}
                                title={option.description}
                              >
                                {option.label}
                                {option.description && (
                                  <Text
                                    type="secondary"
                                    style={{ fontSize: 11, marginLeft: 8 }}
                                  >
                                    ({option.description})
                                  </Text>
                                )}
                              </Select.Option>
                            ))}
                          </Select>
                        </Form.Item>
                      </Col>
                      <Col span={4}>
                        <Form.Item
                          {...formField}
                          name={[formField.name, "isRequired"]}
                          label="是否必填"
                          valuePropName="checked"
                          initialValue={false}
                        >
                          <Switch checkedChildren="是" unCheckedChildren="否" />
                        </Form.Item>
                      </Col>
                      <Col span={12}>
                        <Form.Item
                          {...formField}
                          name={[formField.name, "defaultValue"]}
                          label="默认值"
                        >
                          <Input placeholder="参数默认值（可选）" />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={16}>
                      {/* 第三行：参数描述 */}
                      <Col span={24}>
                        <Form.Item
                          {...formField}
                          name={[formField.name, "description"]}
                          label="参数描述"
                        >
                          <Input placeholder="参数描述（可选，用于生成 API 文档）" />
                        </Form.Item>
                      </Col>
                    </Row>
                  </Card>
                ))}

                <Button
                  type="dashed"
                  onClick={() =>
                    add({
                      isRequired: false,
                    })
                  }
                  block
                  icon={<PlusOutlined />}
                >
                  添加参数
                </Button>
              </>
            )}
          </Form.List>

          {/* 操作符说明 */}
          <Divider style={{ margin: "16px 0" }} />
          <Card
            size="small"
            title="操作符说明"
            style={{ backgroundColor: "#f5f5f5" }}
          >
            <Row gutter={[16, 8]}>
              <Col span={8}>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  <strong>比较操作符：</strong>
                  eq(等于)、ne(不等于)、gt(大于)、lt(小于)、gte(大于等于)、lte(小于等于)
                </Text>
              </Col>
              <Col span={8}>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  <strong>模糊搜索：</strong>
                  like(通用)、like_prefix(前缀)、like_suffix(后缀)、like_contains(包含)
                </Text>
              </Col>
              <Col span={8}>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  <strong>其他：</strong>
                  in(包含于列表)、between(区间)、is_null(为空)、is_not_null(不为空)
                </Text>
              </Col>
            </Row>
          </Card>
        </Card>
      </Form>
    </Modal>
  );
};

export default ToolForm;
