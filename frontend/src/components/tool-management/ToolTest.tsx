import React, { useState, useMemo } from "react";
import {
  Modal,
  Form,
  Input,
  InputNumber,
  Switch,
  DatePicker,
  Button,
  Space,
  Card,
  Typography,
  Table,
  Alert,
  Spin,
  Divider,
  Tag,
  Empty,
} from "antd";
import {
  PlayCircleOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  CodeOutlined,
} from "@ant-design/icons";
import type { ColumnsType } from "antd/es/table";
import { Tool, ToolParameter, TestToolResult } from "../../types";
import { testTool } from "../../services/api";
import { message } from "antd";

const { Text, Paragraph } = Typography;

// 组件 Props
export interface ToolTestProps {
  visible: boolean;
  tool: Tool | null;
  onClose: () => void;
}

export const ToolTest: React.FC<ToolTestProps> = ({
  visible,
  tool,
  onClose,
}) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [testResult, setTestResult] = useState<TestToolResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 重置状态
  const resetState = () => {
    form.resetFields();
    setTestResult(null);
    setError(null);
    setLoading(false);
  };

  // 关闭弹窗
  const handleClose = () => {
    resetState();
    onClose();
  };

  // 执行测试
  const handleTest = async () => {
    if (!tool) return;

    try {
      setLoading(true);
      setError(null);
      setTestResult(null);

      const values = await form.validateFields();

      // 处理参数值
      const params: Record<string, any> = {};
      tool.parameters?.forEach((param) => {
        const value = values[param.name];
        if (value !== undefined && value !== null && value !== "") {
          // 处理日期类型
          if (param.type === "date" && value) {
            params[param.name] = value.format("YYYY-MM-DD");
          }
          // 处理数组类型（逗号分隔）
          else if (param.type === "array" && typeof value === "string") {
            params[param.name] = value
              .split(",")
              .map((v: string) => v.trim())
              .filter((v: string) => v);
          } else {
            params[param.name] = value;
          }
        }
      });

      const response = await testTool(tool.id, params);
      const result = response.data.data as TestToolResult;

      if (result.success) {
        setTestResult(result);
      } else {
        setError(result.error || "测试失败");
      }
    } catch (err: any) {
      const errorMessage =
        err.response?.data?.message ||
        err.response?.data?.error?.message ||
        err.message ||
        "测试请求失败";
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  // 根据参数类型渲染输入控件
  const renderParameterInput = (param: ToolParameter) => {
    const commonProps = {
      placeholder: param.description || `请输入${param.name}`,
      style: { width: "100%" },
    };

    switch (param.type) {
      case "number":
        return <InputNumber {...commonProps} />;
      case "boolean":
        return <Switch checkedChildren="是" unCheckedChildren="否" />;
      case "date":
        return (
          <DatePicker
            {...commonProps}
            format="YYYY-MM-DD"
            placeholder={param.description || `请选择${param.name}`}
          />
        );
      case "array":
        return (
          <Input
            {...commonProps}
            placeholder={
              param.description || `请输入${param.name}（多个值用逗号分隔）`
            }
          />
        );
      case "string":
      default:
        return <Input {...commonProps} />;
    }
  };

  // 动态生成样本数据表格列
  const sampleDataColumns: ColumnsType<any> = useMemo(() => {
    if (!testResult?.sampleData || testResult.sampleData.length === 0) {
      return [];
    }

    const firstRow = testResult.sampleData[0];
    const keys = Object.keys(firstRow);

    return keys.map((key) => ({
      title: key,
      dataIndex: key,
      key: key,
      width: 150,
      ellipsis: true,
      render: (value: any) => {
        if (value === null || value === undefined) {
          return <Text type="secondary">-</Text>;
        }
        if (typeof value === "object") {
          return (
            <Text ellipsis={{ tooltip: JSON.stringify(value) }}>
              {JSON.stringify(value)}
            </Text>
          );
        }
        if (typeof value === "boolean") {
          return value ? (
            <Tag color="green">是</Tag>
          ) : (
            <Tag color="red">否</Tag>
          );
        }
        return (
          <Text ellipsis={{ tooltip: String(value) }}>{String(value)}</Text>
        );
      },
    }));
  }, [testResult?.sampleData]);

  // 格式化筛选条件为 JSON 字符串
  const filterConditionsJson = useMemo(() => {
    if (!testResult?.filterConditions) return "";
    return JSON.stringify(testResult.filterConditions, null, 2);
  }, [testResult?.filterConditions]);

  // 获取参数的初始值
  const getInitialValue = (param: ToolParameter) => {
    if (param.defaultValue === null || param.defaultValue === undefined) {
      return undefined;
    }

    switch (param.type) {
      case "number":
        return Number(param.defaultValue);
      case "boolean":
        return param.defaultValue === "true";
      default:
        return param.defaultValue;
    }
  };

  // 获取当前表单参数值
  const getCurrentParams = (): Record<string, any> => {
    if (!tool) return {};

    const values = form.getFieldsValue();
    const params: Record<string, any> = {};

    tool.parameters?.forEach((param) => {
      const value = values[param.name];
      if (value !== undefined && value !== null && value !== "") {
        // 处理日期类型
        if (param.type === "date" && value) {
          params[param.name] = value.format
            ? value.format("YYYY-MM-DD")
            : value;
        }
        // 处理数组类型（逗号分隔）
        else if (param.type === "array" && typeof value === "string") {
          params[param.name] = value
            .split(",")
            .map((v: string) => v.trim())
            .filter((v: string) => v);
        } else {
          params[param.name] = value;
        }
      }
    });

    return params;
  };

  // 生成 curl 命令
  const generateCurlCommand = (): string => {
    if (!tool) return "";

    const fullUrl = `${window.location.origin}/api/tool/${tool.sessionId}/${tool.id}`;
    const params = getCurrentParams();

    const body = {
      params,
      page: 1,
      pageSize: 20,
    };

    const curlCommand = `curl -X POST '${fullUrl}' \\
  -H 'Content-Type: application/json' \\
  -d '${JSON.stringify(body, null, 2)}'`;

    return curlCommand;
  };

  // 复制 curl 命令到剪贴板
  const handleCopyCurl = async () => {
    try {
      const curlCommand = generateCurlCommand();
      await navigator.clipboard.writeText(curlCommand);
      message.success("Curl 命令已复制，可直接导入 Postman");
    } catch (error) {
      message.error("复制失败");
    }
  };

  return (
    <Modal
      title={
        <Space>
          <PlayCircleOutlined />
          测试工具 - {tool?.name}
        </Space>
      }
      open={visible}
      onCancel={handleClose}
      width={900}
      footer={[
        <Button key="cancel" onClick={handleClose}>
          关闭
        </Button>,
        <Button key="curl" icon={<CodeOutlined />} onClick={handleCopyCurl}>
          复制 Curl
        </Button>,
        <Button
          key="test"
          type="primary"
          icon={<PlayCircleOutlined />}
          onClick={handleTest}
          loading={loading}
        >
          执行测试
        </Button>,
      ]}
      destroyOnClose
    >
      <Spin spinning={loading}>
        {/* 参数输入表单 */}
        <Card title="参数输入" size="small" style={{ marginBottom: 16 }}>
          {tool?.parameters && tool.parameters.length > 0 ? (
            <Form
              form={form}
              layout="vertical"
              initialValues={tool.parameters.reduce((acc, param) => {
                const initialValue = getInitialValue(param);
                if (initialValue !== undefined) {
                  acc[param.name] = initialValue;
                }
                return acc;
              }, {} as Record<string, any>)}
            >
              {tool.parameters
                .sort((a, b) => a.displayOrder - b.displayOrder)
                .map((param) => (
                  <Form.Item
                    key={param.id}
                    name={param.name}
                    label={
                      <Space>
                        <Text strong>{param.name}</Text>
                        <Tag color="blue">{param.type}</Tag>
                        <Tag>{param.operator}</Tag>
                        {param.isRequired && <Tag color="red">必填</Tag>}
                      </Space>
                    }
                    rules={[
                      {
                        required: param.isRequired,
                        message: `请输入${param.name}`,
                      },
                    ]}
                    valuePropName={
                      param.type === "boolean" ? "checked" : "value"
                    }
                    extra={
                      <Space direction="vertical" size={0}>
                        {param.description && (
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            {param.description}
                          </Text>
                        )}
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          映射字段: {param.mappedField}
                          {param.defaultValue &&
                            ` | 默认值: ${param.defaultValue}`}
                        </Text>
                      </Space>
                    }
                  >
                    {renderParameterInput(param)}
                  </Form.Item>
                ))}
            </Form>
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="该工具没有配置参数"
            />
          )}
        </Card>

        {/* 错误信息 */}
        {error && (
          <Alert
            message="测试失败"
            description={error}
            type="error"
            showIcon
            icon={<CloseCircleOutlined />}
            style={{ marginBottom: 16 }}
            closable
            onClose={() => setError(null)}
          />
        )}

        {/* 测试结果 */}
        {testResult && (
          <>
            {/* 成功提示 */}
            <Alert
              message="测试成功"
              description={`查询返回 ${testResult.resultCount} 条数据`}
              type="success"
              showIcon
              icon={<CheckCircleOutlined />}
              style={{ marginBottom: 16 }}
            />

            {/* 筛选条件预览 */}
            <Card
              title="生成的筛选条件"
              size="small"
              style={{ marginBottom: 16 }}
            >
              {testResult.filterConditions &&
              testResult.filterConditions.length > 0 ? (
                <Paragraph>
                  <pre
                    style={{
                      backgroundColor: "#f5f5f5",
                      padding: 12,
                      borderRadius: 4,
                      overflow: "auto",
                      maxHeight: 200,
                      margin: 0,
                      fontSize: 12,
                    }}
                  >
                    <code>{filterConditionsJson}</code>
                  </pre>
                </Paragraph>
              ) : (
                <Text type="secondary">无筛选条件</Text>
              )}
            </Card>

            {/* 样本数据 */}
            <Card title="样本数据" size="small">
              <Space style={{ marginBottom: 12 }}>
                <Text>
                  数据数量: <Text strong>{testResult.resultCount}</Text> 条
                </Text>
                <Divider type="vertical" />
                <Text type="secondary">
                  显示前 {testResult.sampleData?.length || 0} 条样本数据
                </Text>
              </Space>

              {testResult.sampleData && testResult.sampleData.length > 0 ? (
                <Table
                  columns={sampleDataColumns}
                  dataSource={testResult.sampleData.map((item, index) => ({
                    ...item,
                    _key: index,
                  }))}
                  rowKey="_key"
                  size="small"
                  scroll={{ x: "max-content" }}
                  pagination={false}
                />
              ) : (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="无样本数据"
                />
              )}
            </Card>
          </>
        )}
      </Spin>
    </Modal>
  );
};

export default ToolTest;
