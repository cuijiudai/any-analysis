import React, { useState, useEffect } from "react";
import {
  Table,
  Input,
  Switch,
  Card,
  Typography,
  Space,
  Button,
  message,
  Dropdown,
  Tag,
  Tooltip,
  InputNumber,
  Modal,
  Form,
  Select,
  Drawer,
} from "antd";
import {
  DownOutlined,
  BulbOutlined,
  EyeOutlined,
  EyeInvisibleOutlined,
  InfoCircleOutlined,
  PlusOutlined,
  CodeOutlined,
  DeleteOutlined,
  PlayCircleOutlined,
} from "@ant-design/icons";
import { CodeEditor } from "../common/CodeEditor";
import type { ColumnsType } from "antd/es/table";
import {
  FieldType,
  FIELD_TYPE_LABELS,
  FIELD_TYPE_COLORS,
} from "../../types/field-types";
import api from "../../services/api";

const { Title, Text } = Typography;
const { Option } = Select;

interface FieldInfo {
  name: string;
  type: string;
  sampleValues: any[];
}

interface FieldMapping {
  originalName: string;
  mappedName: string; // 入库字段名/数据库列名
  enabled: boolean;
  type: string;
  sampleValues: any[];
  displayOrder: number;
  isVisible: boolean;
  label?: string; // 字段标签（中文名称）
  isCustomField?: boolean; // 是否为用户手动添加的字段
  processingCode?: string; // JS处理代码
  processingParams?: string[]; // 处理函数的参数字段列表
  isUniqueKey?: boolean; // 是否为唯一索引字段
  isIndexed?: boolean; // 是否为普通索引字段
}

interface FieldSelectorProps {
  fields: FieldInfo[];
  value?: Record<
    string,
    {
      mappedName: string;
      enabled: boolean;
      type?: string;
      displayOrder?: number;
      isVisible?: boolean;
      label?: string;
      isCustomField?: boolean;
      processingCode?: string;
      processingParams?: string[];
      isUniqueKey?: boolean;
      isIndexed?: boolean;
    }
  >;
  onChange?: (
    value: Record<
      string,
      {
        mappedName: string;
        enabled: boolean;
        type?: string;
        displayOrder?: number;
        isVisible?: boolean;
        label?: string;
        isCustomField?: boolean;
        processingCode?: string;
        processingParams?: string[];
        isUniqueKey?: boolean;
        isIndexed?: boolean;
      }
    >
  ) => void;
  smartSuggestions?: Record<string, string>;
  readonly?: boolean;
}

const EnhancedFieldSelector: React.FC<FieldSelectorProps> = ({
  fields,
  value = {},
  onChange,
  smartSuggestions = {},
  readonly = false,
}) => {
  const [fieldMappings, setFieldMappings] = useState<FieldMapping[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [addFieldModalVisible, setAddFieldModalVisible] = useState(false);
  const [codeEditorVisible, setCodeEditorVisible] = useState(false);
  const [currentEditingField, setCurrentEditingField] =
    useState<FieldMapping | null>(null);
  const [addFieldForm] = Form.useForm();
  const [codeForm] = Form.useForm();
  const [testResult, setTestResult] = useState<any>(null);
  const [testLoading, setTestLoading] = useState(false);

  // 初始化字段映射
  useEffect(() => {
    console.log("[EnhancedFieldSelector] 初始化 - fields:", fields);
    console.log("[EnhancedFieldSelector] 初始化 - value:", value);

    // 合并原始字段和自定义字段
    const allMappings: FieldMapping[] = [];

    // 添加原始字段
    if (fields && fields.length > 0) {
      fields.forEach((field, index) => {
        const fieldValue = value?.[field.name];

        allMappings.push({
          originalName: field.name,
          mappedName:
            fieldValue?.mappedName !== undefined
              ? fieldValue.mappedName
              : field.name,
          enabled:
            fieldValue?.enabled !== undefined ? fieldValue.enabled : true,
          type: fieldValue?.type || field.type,
          sampleValues: field.sampleValues || [],
          displayOrder: fieldValue?.displayOrder || index + 1,
          isVisible:
            fieldValue?.isVisible !== undefined ? fieldValue.isVisible : true,
          label: fieldValue?.label || "",
          // 如果字段有处理代码，则认为是自定义字段
          isCustomField:
            fieldValue?.isCustomField ||
            !!(fieldValue?.processingCode && fieldValue.processingCode.trim()),
          processingCode: fieldValue?.processingCode || "",
          processingParams: fieldValue?.processingParams || [],
          isUniqueKey: fieldValue?.isUniqueKey || false,
          isIndexed: fieldValue?.isIndexed || false,
        });
      });
    }

    // 添加自定义字段（从value中找到但不在fields中的字段）
    if (value) {
      Object.keys(value).forEach((fieldName) => {
        const fieldValue = value[fieldName];
        if (
          fieldValue.isCustomField &&
          !fields.find((f) => f.name === fieldName)
        ) {
          allMappings.push({
            originalName: fieldName,
            mappedName:
              fieldValue.mappedName !== undefined
                ? fieldValue.mappedName
                : fieldName,
            enabled:
              fieldValue.enabled !== undefined ? fieldValue.enabled : true,
            type: fieldValue.type || "string",
            sampleValues: [],
            displayOrder: fieldValue.displayOrder || allMappings.length + 1,
            isVisible:
              fieldValue.isVisible !== undefined ? fieldValue.isVisible : true,
            label: fieldValue.label || "",
            isCustomField: true,
            processingCode: fieldValue.processingCode || "",
            processingParams: fieldValue.processingParams || [],
            isUniqueKey: fieldValue.isUniqueKey || false,
            isIndexed: fieldValue.isIndexed || false,
          });
        }
      });
    }

    // 按照 displayOrder 排序
    allMappings.sort((a, b) => a.displayOrder - b.displayOrder);

    setFieldMappings(allMappings);

    // 初始化选中的行（enabled 为 true 的字段）
    const selected = allMappings
      .filter((m) => m.enabled)
      .map((m) => m.originalName);
    setSelectedRowKeys(selected);
  }, [fields, value]);

  // 通知父组件字段映射变化
  const notifyChange = (mappings: FieldMapping[]) => {
    const result: Record<
      string,
      {
        mappedName: string;
        enabled: boolean;
        type?: string;
        displayOrder?: number;
        isVisible?: boolean;
        label?: string;
        isCustomField?: boolean;
        processingCode?: string;
        processingParams?: string[];
        isUniqueKey?: boolean;
        isIndexed?: boolean;
      }
    > = {};
    mappings.forEach((mapping) => {
      result[mapping.originalName] = {
        mappedName: mapping.mappedName,
        enabled: mapping.enabled,
        type: mapping.type,
        displayOrder: mapping.displayOrder,
        isVisible: mapping.isVisible,
        label: mapping.label,
        isCustomField: mapping.isCustomField,
        processingCode: mapping.processingCode,
        processingParams: mapping.processingParams,
        isUniqueKey: mapping.isUniqueKey,
        isIndexed: mapping.isIndexed,
      };
    });
    onChange?.(result);
  };

  // 更新字段映射
  const updateFieldMapping = (
    originalName: string,
    updates: Partial<FieldMapping>
  ) => {
    const newMappings = fieldMappings.map((mapping) =>
      mapping.originalName === originalName
        ? { ...mapping, ...updates }
        : mapping
    );

    // 如果更新了 displayOrder，重新排序
    if (updates.displayOrder !== undefined) {
      newMappings.sort((a, b) => a.displayOrder - b.displayOrder);
    }

    setFieldMappings(newMappings);
    notifyChange(newMappings);
  };

  // 处理行选择变化
  const handleSelectChange = (newSelectedRowKeys: React.Key[]) => {
    setSelectedRowKeys(newSelectedRowKeys);

    // 更新 enabled 状态
    const newMappings = fieldMappings.map((mapping) => ({
      ...mapping,
      enabled: newSelectedRowKeys.includes(mapping.originalName),
    }));
    setFieldMappings(newMappings);
    notifyChange(newMappings);
  };

  // 添加自定义字段
  const handleAddCustomField = () => {
    addFieldForm.validateFields().then((values) => {
      const newField: FieldMapping = {
        originalName: values.fieldName,
        mappedName: values.fieldName, // 字段名称同时作为入库字段名
        enabled: true,
        type: values.type || "string",
        sampleValues: [],
        displayOrder: fieldMappings.length + 1,
        isVisible: true,
        label: values.label || "",
        isCustomField: true,
        processingCode: values.processingCode || "",
        processingParams: values.processingParams || [],
      };

      const newMappings = [...fieldMappings, newField];
      setFieldMappings(newMappings);
      setSelectedRowKeys([...selectedRowKeys, newField.originalName]);
      notifyChange(newMappings);

      setAddFieldModalVisible(false);
      addFieldForm.resetFields();
      message.success("自定义字段添加成功，请记得保存配置");
    });
  };

  // 删除字段
  const handleDeleteField = (originalName: string) => {
    Modal.confirm({
      title: "确认删除",
      content: "确定要删除这个字段吗？",
      onOk: () => {
        const newMappings = fieldMappings.filter(
          (m) => m.originalName !== originalName
        );
        const newSelectedKeys = selectedRowKeys.filter(
          (key) => key !== originalName
        );

        setFieldMappings(newMappings);
        setSelectedRowKeys(newSelectedKeys);
        notifyChange(newMappings);
        message.success("字段删除成功");
      },
    });
  };

  // 打开代码编辑器
  const handleOpenCodeEditor = (field: FieldMapping) => {
    setCurrentEditingField(field);
    codeForm.setFieldsValue({
      processingCode: field.processingCode || "",
      processingParams: field.processingParams || [],
    });
    setCodeEditorVisible(true);
    setTestResult(null);
  };

  // 测试处理代码
  const handleTestCode = async () => {
    try {
      const values = await codeForm.validateFields();
      setTestLoading(true);

      // 构造测试数据
      const testData: Record<string, any> = {};
      if (values.processingParams && values.processingParams.length > 0) {
        values.processingParams.forEach((paramField: string) => {
          const sourceField = fieldMappings.find(
            (f) => f.originalName === paramField
          );
          if (sourceField && sourceField.sampleValues.length > 0) {
            testData[paramField] = sourceField.sampleValues[0];
          } else {
            testData[paramField] = `sample_${paramField}`;
          }
        });
      }

      const response = await api.post("/data-fetch/test-processing-code", {
        code: values.processingCode,
        params: values.processingParams || [],
        testData,
      });

      if (response.data.success) {
        setTestResult({
          success: true,
          result: response.data.data.result,
          testData,
        });
        message.success("代码测试成功");
      } else {
        setTestResult({
          success: false,
          error: response.data.error,
          testData,
        });
        message.error("代码测试失败");
      }
    } catch (error: any) {
      setTestResult({
        success: false,
        error: error.message,
        testData: {},
      });
      message.error("代码测试失败");
    } finally {
      setTestLoading(false);
    }
  };

  // 保存处理代码
  const handleSaveProcessingCode = () => {
    codeForm.validateFields().then((values) => {
      if (currentEditingField) {
        updateFieldMapping(currentEditingField.originalName, {
          processingCode: values.processingCode || "",
          processingParams: values.processingParams || [],
        });
        setCodeEditorVisible(false);
        setCurrentEditingField(null);
        message.success("处理代码保存成功");
      }
    });
  };

  // 重置所有字段名
  const handleResetNames = () => {
    const newMappings = fieldMappings.map((mapping) => ({
      ...mapping,
      mappedName: mapping.originalName,
    }));
    setFieldMappings(newMappings);
    notifyChange(newMappings);
    message.success("已重置所有字段名");
  };

  // 支持的数据类型选项
  const dataTypeOptions = Object.values(FieldType).map((type) => ({
    value: type,
    label: FIELD_TYPE_LABELS[type],
    color: FIELD_TYPE_COLORS[type],
  }));

  const getFieldTypeColor = (type: string): string => {
    return FIELD_TYPE_COLORS[type as FieldType] || "default";
  };

  // 获取可用的参数字段（原始字段，不包括自定义字段）
  const getAvailableParamFields = () => {
    return fieldMappings
      .filter((f) => !f.isCustomField)
      .map((f) => ({
        label: `${f.originalName} (${f.label || f.originalName})`,
        value: f.originalName,
      }));
  };

  const columns: ColumnsType<FieldMapping> = [
    {
      title: (
        <Tooltip title="决定字段在表格中的显示顺序">
          <span>
            顺序 <InfoCircleOutlined style={{ fontSize: 12, color: "#999" }} />
          </span>
        </Tooltip>
      ),
      dataIndex: "displayOrder",
      key: "displayOrder",
      width: 80,
      align: "center",
      render: (order: number, record) => (
        <InputNumber
          value={order}
          min={1}
          size="small"
          style={{ width: "60px" }}
          controls={false}
          disabled={!record.enabled}
          onChange={(value) => {
            if (value) {
              updateFieldMapping(record.originalName, { displayOrder: value });
            }
          }}
        />
      ),
    },
    {
      title: (
        <Tooltip title="控制字段在数据分析时是否默认显示">
          <span>
            显示 <InfoCircleOutlined style={{ fontSize: 12, color: "#999" }} />
          </span>
        </Tooltip>
      ),
      dataIndex: "isVisible",
      key: "isVisible",
      width: 70,
      align: "center",
      render: (isVisible: boolean, record) => (
        <Switch
          checked={isVisible}
          size="small"
          disabled={!record.enabled}
          checkedChildren={<EyeOutlined />}
          unCheckedChildren={<EyeInvisibleOutlined />}
          onChange={(checked) =>
            updateFieldMapping(record.originalName, { isVisible: checked })
          }
        />
      ),
    },
    {
      title: (
        <Tooltip title="唯一索引：该字段值不允许重复，用于数据去重">
          <span>
            唯一 <InfoCircleOutlined style={{ fontSize: 12, color: "#999" }} />
          </span>
        </Tooltip>
      ),
      dataIndex: "isUniqueKey",
      key: "isUniqueKey",
      width: 60,
      align: "center",
      render: (isUniqueKey: boolean, record) => (
        <Switch
          checked={isUniqueKey}
          size="small"
          disabled={!record.enabled || readonly}
          onChange={(checked) => {
            // 如果设置为唯一索引，自动取消普通索引
            const updates: Partial<FieldMapping> = { isUniqueKey: checked };
            if (checked) {
              updates.isIndexed = false;
            }
            updateFieldMapping(record.originalName, updates);
          }}
        />
      ),
    },
    {
      title: (
        <Tooltip title="普通索引：加速该字段的查询，适用于经常作为筛选条件的字段">
          <span>
            索引 <InfoCircleOutlined style={{ fontSize: 12, color: "#999" }} />
          </span>
        </Tooltip>
      ),
      dataIndex: "isIndexed",
      key: "isIndexed",
      width: 60,
      align: "center",
      render: (isIndexed: boolean, record) => (
        <Switch
          checked={isIndexed}
          size="small"
          disabled={!record.enabled || readonly || record.isUniqueKey}
          onChange={(checked) =>
            updateFieldMapping(record.originalName, { isIndexed: checked })
          }
        />
      ),
    },
    {
      title: "原始字段名",
      dataIndex: "originalName",
      key: "originalName",
      width: 150,
      render: (text: string, record) => {
        const formatSampleValues = (values: any[]): string => {
          if (!values || values.length === 0) return "无样本数据";

          const formatted = values.map((value) => {
            if (value === null || value === undefined) return "null";
            if (typeof value === "object") return JSON.stringify(value);
            const strValue = String(value);
            return strValue.length > 50
              ? `${strValue.substring(0, 50)}...`
              : strValue;
          });

          return formatted.join(", ");
        };

        return (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Tooltip
              title={
                <div>
                  <div>
                    <strong>
                      样本数据 ({record.sampleValues?.length || 0} 个):
                    </strong>
                  </div>
                  <div
                    style={{
                      marginTop: 4,
                      maxWidth: 400,
                      wordBreak: "break-all",
                    }}
                  >
                    {formatSampleValues(record.sampleValues)}
                  </div>
                </div>
              }
              placement="topLeft"
            >
              <Text code style={{ fontSize: 12, cursor: "help" }}>
                {text}
              </Text>
            </Tooltip>
            {record.isCustomField && (
              <Tag color="blue" style={{ fontSize: "12px" }}>
                自定义
              </Tag>
            )}
          </div>
        );
      },
    },
    {
      title: (
        <Tooltip title="用于数据分析时的类型推断和验证">
          <span>
            字段类型{" "}
            <InfoCircleOutlined style={{ fontSize: 12, color: "#999" }} />
          </span>
        </Tooltip>
      ),
      dataIndex: "type",
      key: "type",
      width: 120,
      render: (type: string, record) => (
        <Dropdown
          menu={{
            items: dataTypeOptions.map((option) => ({
              key: option.value,
              label: (
                <Tag color={option.color} style={{ margin: 0 }}>
                  {option.label}
                </Tag>
              ),
            })),
            onClick: ({ key }) =>
              updateFieldMapping(record.originalName, { type: key }),
          }}
          trigger={["click"]}
          disabled={!record.enabled}
        >
          <Button
            size="small"
            style={{ minWidth: 100 }}
            disabled={!record.enabled}
          >
            <Tag color={getFieldTypeColor(type)} style={{ margin: 0 }}>
              {FIELD_TYPE_LABELS[type as FieldType] || type}
            </Tag>
            <DownOutlined style={{ marginLeft: 4 }} />
          </Button>
        </Dropdown>
      ),
    },
    {
      title: (
        <Tooltip title="入库时的字段名称（数据库列名），建议使用英文或拼音">
          <span>
            入库字段名{" "}
            <InfoCircleOutlined style={{ fontSize: 12, color: "#999" }} />
          </span>
        </Tooltip>
      ),
      dataIndex: "mappedName",
      key: "mappedName",
      width: 200,
      render: (text: string, record) => (
        <Input
          value={text}
          onChange={(e) => {
            // 修复清空后自动填充的bug：只有在用户主动输入时才更新
            const newValue = e.target.value;
            updateFieldMapping(record.originalName, { mappedName: newValue });
          }}
          placeholder="如: user_name, product_id"
          disabled={!record.enabled || readonly}
          size="small"
        />
      ),
    },
    {
      title: (
        <Tooltip title="字段的中文标签，用于数据展示和理解">
          <span>
            字段标签（中文）{" "}
            <InfoCircleOutlined style={{ fontSize: 12, color: "#999" }} />
          </span>
        </Tooltip>
      ),
      dataIndex: "label",
      key: "label",
      width: 200,
      render: (text: string, record) => {
        const suggestion = smartSuggestions[record.originalName];

        return (
          <Input
            value={text}
            onChange={(e) =>
              updateFieldMapping(record.originalName, { label: e.target.value })
            }
            placeholder={suggestion || "如: 用户姓名, 产品编号"}
            disabled={!record.enabled}
            size="small"
            suffix={
              suggestion && (
                <Tooltip title={`智能建议: ${suggestion}`}>
                  <BulbOutlined style={{ color: "#faad14", cursor: "help" }} />
                </Tooltip>
              )
            }
          />
        );
      },
    },
    {
      title: (
        <Tooltip title="字段的样本数据，帮助理解字段内容">
          <span>
            示例值{" "}
            <InfoCircleOutlined style={{ fontSize: 12, color: "#999" }} />
          </span>
        </Tooltip>
      ),
      dataIndex: "sampleValues",
      key: "sampleValues",
      width: 200,
      ellipsis: true,
      render: (values: any[]) => {
        const formatValues = (vals: any[]): string => {
          if (!vals || vals.length === 0) return "无样本数据";

          const formatted = vals.slice(0, 3).map((val) => {
            if (val === null || val === undefined) return "null";
            if (typeof val === "object") return JSON.stringify(val);
            const strValue = String(val);
            return strValue.length > 20
              ? `${strValue.substring(0, 20)}...`
              : strValue;
          });

          const result = formatted.join(", ");
          if (vals.length > 3) {
            return `${result} ... (共${vals.length}个)`;
          }
          return result;
        };

        const formatFullValues = (vals: any[]): string => {
          if (!vals || vals.length === 0) return "无样本数据";

          return vals
            .map((val) => {
              if (val === null || val === undefined) return "null";
              if (typeof val === "object") return JSON.stringify(val);
              return String(val);
            })
            .join(", ");
        };

        const displayValue = formatValues(values);
        const fullValue = formatFullValues(values);

        return (
          <Tooltip title={fullValue} placement="topLeft">
            <Text
              style={{ fontSize: 12, color: "#666" }}
              ellipsis={{ tooltip: false }}
            >
              {!values || values.length === 0 ? (
                <Text type="secondary" italic>
                  无样本数据
                </Text>
              ) : (
                displayValue
              )}
            </Text>
          </Tooltip>
        );
      },
    },
    {
      title: (
        <Tooltip title="JS代码处理，支持数据转换和计算">
          <span>
            处理代码{" "}
            <InfoCircleOutlined style={{ fontSize: 12, color: "#999" }} />
          </span>
        </Tooltip>
      ),
      key: "processingCode",
      width: 120,
      align: "center",
      render: (_, record) => (
        <Space>
          <Button
            size="small"
            icon={<CodeOutlined />}
            onClick={() => handleOpenCodeEditor(record)}
            disabled={!record.enabled}
            type={record.processingCode ? "primary" : "default"}
          >
            {record.processingCode ? "已配置" : "配置"}
          </Button>
        </Space>
      ),
    },
    {
      title: "操作",
      key: "actions",
      width: 80,
      align: "center",
      render: (_, record) => (
        <Space>
          {record.isCustomField && (
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              onClick={() => handleDeleteField(record.originalName)}
              disabled={readonly}
            />
          )}
        </Space>
      ),
    },
  ];

  const enabledCount = fieldMappings.filter((m) => m.enabled).length;
  const visibleCount = fieldMappings.filter(
    (m) => m.enabled && m.isVisible
  ).length;
  const totalCount = fieldMappings.length;

  return (
    <Card size="small">
      <div style={{ marginBottom: 16 }}>
        <Space style={{ width: "100%", justifyContent: "space-between" }}>
          <div>
            <Title
              level={5}
              style={{ margin: 0, display: "inline-block", marginRight: 16 }}
            >
              字段配置与标注
            </Title>
            <Space size="large">
              <Text type="secondary">
                入库: {enabledCount} / {totalCount}
              </Text>
              <Text type="secondary">
                显示: {visibleCount} / {enabledCount}
              </Text>
            </Space>
          </div>
          <Space>
            <Button
              size="small"
              icon={<PlusOutlined />}
              onClick={() => setAddFieldModalVisible(true)}
              disabled={readonly}
            >
              添加字段
            </Button>
            <Button size="small" onClick={handleResetNames}>
              重置字段名
            </Button>
          </Space>
        </Space>
      </div>

      <Table
        columns={columns}
        dataSource={fieldMappings}
        rowKey="originalName"
        rowSelection={
          readonly
            ? undefined
            : {
                selectedRowKeys,
                onChange: handleSelectChange,
                selections: [
                  Table.SELECTION_ALL,
                  Table.SELECTION_INVERT,
                  Table.SELECTION_NONE,
                ],
              }
        }
        pagination={false}
        size="small"
        scroll={{ y: 400 }}
        bordered
      />

      <div style={{ marginTop: 12, fontSize: 12, color: "#999" }}>
        <Text type="secondary">
          {readonly
            ? "💡 提示：数据已入库，字段选择和入库字段名不可修改。可以编辑字段标签、类型、显示顺序、处理代码等。"
            : "💡 提示：勾选的字段会保存到数据库，未勾选的字段不会入库。支持添加自定义字段和JS代码处理。"}
        </Text>
      </div>

      {/* 添加自定义字段模态框 */}
      <Modal
        title="添加自定义字段"
        open={addFieldModalVisible}
        onOk={handleAddCustomField}
        onCancel={() => {
          setAddFieldModalVisible(false);
          addFieldForm.resetFields();
        }}
        width={600}
      >
        <Form form={addFieldForm} layout="vertical">
          <Form.Item
            name="fieldName"
            label="字段名称"
            tooltip="字段的唯一标识，同时作为数据库列名，建议使用英文或拼音"
            rules={[
              { required: true, message: "请输入字段名称" },
              {
                validator: (_, value) => {
                  if (
                    value &&
                    fieldMappings.find((f) => f.originalName === value)
                  ) {
                    return Promise.reject("字段名称已存在");
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <Input placeholder="如: calculated_field, total_amount" />
          </Form.Item>
          <Form.Item name="label" label="字段标签（中文）">
            <Input placeholder="如: 计算字段, 总金额" />
          </Form.Item>
          <Form.Item name="type" label="字段类型" initialValue="string">
            <Select>
              {dataTypeOptions.map((option) => (
                <Option key={option.value} value={option.value}>
                  <Tag color={option.color}>{option.label}</Tag>
                </Option>
              ))}
            </Select>
          </Form.Item>
        </Form>
      </Modal>

      {/* 代码编辑器抽屉 */}
      <Drawer
        title={`字段处理代码 - ${currentEditingField?.originalName}`}
        placement="right"
        width={800}
        open={codeEditorVisible}
        onClose={() => {
          setCodeEditorVisible(false);
          setCurrentEditingField(null);
          setTestResult(null);
        }}
        extra={
          <Space>
            <Button
              icon={<PlayCircleOutlined />}
              onClick={handleTestCode}
              loading={testLoading}
            >
              测试代码
            </Button>
            <Button type="primary" onClick={handleSaveProcessingCode}>
              保存
            </Button>
          </Space>
        }
      >
        <Form form={codeForm} layout="vertical">
          <Form.Item
            name="processingParams"
            label="选择参数字段"
            tooltip="选择作为函数参数的字段，按顺序传入处理函数"
          >
            <Select
              mode="multiple"
              placeholder="选择参数字段"
              options={getAvailableParamFields()}
              allowClear
            />
          </Form.Item>

          <Form.Item
            name="processingCode"
            label="处理代码"
            tooltip={
              <div style={{ maxWidth: 400 }}>
                <div>编写JavaScript代码处理字段值</div>
                <div
                  style={{
                    marginTop: 8,
                    padding: "6px 10px",
                    background: "rgba(255,255,255,0.15)",
                    borderRadius: 4,
                    fontWeight: 500,
                  }}
                >
                  <div>📌 参数按选择顺序传入：param0, param1...</div>
                  <div>📌 必须使用 return 返回结果</div>
                </div>
                <div
                  style={{
                    marginTop: 8,
                    fontFamily: "monospace",
                    fontSize: 11,
                    color: "rgba(255,255,255,0.85)",
                  }}
                >
                  <div style={{ color: "#8c8c8c" }}>// 字符串拼接</div>
                  <div>return param0 + "-" + param1;</div>
                  <div style={{ marginTop: 4, color: "#8c8c8c" }}>
                    // 数值计算
                  </div>
                  <div>return (param0 || 0) + (param1 || 0);</div>
                  <div style={{ marginTop: 4, color: "#8c8c8c" }}>
                    // 条件判断
                  </div>
                  <div>if (param0 &gt; 100) return "高";</div>
                  <div style={{ marginTop: 4, color: "#8c8c8c" }}>
                    // 工具函数
                  </div>
                  <div>utils.formatDate(param0, "YYYY-MM-DD")</div>
                  <div>utils.formatNumber(param0, 2)</div>
                </div>
              </div>
            }
          >
            <CodeEditor
              placeholder="// 使用 return 返回结果，如: return param0 + param1;"
              rows={12}
            />
          </Form.Item>
        </Form>

        {/* 测试结果 */}
        {testResult && (
          <Card
            title="测试结果"
            size="small"
            style={{ marginTop: 16 }}
            type={testResult.success ? "inner" : undefined}
          >
            <div style={{ marginBottom: 8 }}>
              <Text strong>测试数据：</Text>
              <pre
                style={{
                  fontSize: 12,
                  background: "#f5f5f5",
                  padding: 8,
                  borderRadius: 4,
                }}
              >
                {JSON.stringify(testResult.testData, null, 2)}
              </pre>
            </div>
            <div>
              <Text strong>执行结果：</Text>
              {testResult.success ? (
                <pre
                  style={{
                    fontSize: 12,
                    background: "#f6ffed",
                    padding: 8,
                    borderRadius: 4,
                    color: "#52c41a",
                  }}
                >
                  {JSON.stringify(testResult.result, null, 2)}
                </pre>
              ) : (
                <pre
                  style={{
                    fontSize: 12,
                    background: "#fff2f0",
                    padding: 8,
                    borderRadius: 4,
                    color: "#ff4d4f",
                  }}
                >
                  {testResult.error}
                </pre>
              )}
            </div>
          </Card>
        )}
      </Drawer>
    </Card>
  );
};

export default EnhancedFieldSelector;
