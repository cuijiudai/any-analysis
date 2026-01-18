import React, { useState, useEffect } from "react";
import {
  Form,
  Input,
  Tag,
  Tooltip,
  Typography,
  FormInstance,
  Dropdown,
  Button,
  Menu,
  InputNumber,
  Switch,
} from "antd";
import {
  InfoCircleOutlined,
  BulbOutlined,
  DownOutlined,
  EyeOutlined,
  EyeInvisibleOutlined,
} from "@ant-design/icons";
import { FieldInfo, FieldAnnotation } from "../../types";
import {
  FieldType,
  FIELD_TYPE_LABELS,
  FIELD_TYPE_COLORS,
} from "../../types/field-types";

const { Text } = Typography;

interface FieldListProps {
  fields: (FieldInfo & { annotation?: FieldAnnotation })[];
  loading: boolean;
  form: FormInstance;
  onFieldTypeChange?: (fieldName: string, newType: string) => void;
  onSortFields?: () => void;
}

export const FieldList: React.FC<FieldListProps> = ({
  fields,
  loading,
  form,
  onFieldTypeChange,
  onSortFields,
}) => {
  // 使用状态管理每个字段的当前类型
  const [fieldTypes, setFieldTypes] = useState<Record<string, string>>({});

  // 初始化字段类型状态
  useEffect(() => {
    const initialTypes: Record<string, string> = {};
    fields.forEach((field) => {
      initialTypes[field.name] = field.annotation?.fieldType || field.type;
    });
    setFieldTypes(initialTypes);
  }, [fields]);

  // 支持的数据类型选项
  const dataTypeOptions = Object.values(FieldType).map((type) => ({
    value: type,
    label: FIELD_TYPE_LABELS[type],
    color: FIELD_TYPE_COLORS[type],
  }));

  const getFieldTypeColor = (type: string): string => {
    return FIELD_TYPE_COLORS[type as FieldType] || "default";
  };

  const handleFieldTypeChange = (fieldName: string, newType: string) => {
    // 更新本地状态
    setFieldTypes((prev) => ({
      ...prev,
      [fieldName]: newType,
    }));
    // 调用父组件的回调
    onFieldTypeChange?.(fieldName, newType);
  };

  const formatSampleValues = (values: any[]): string => {
    if (!values || values.length === 0) return "无样本数据";

    const displayValues = values.slice(0, 3).map((value) => {
      if (value === null || value === undefined) return "null";
      if (typeof value === "string" && value.length > 20) {
        return `${value.substring(0, 20)}...`;
      }
      return String(value);
    });

    const result = displayValues.join(", ");
    if (values.length > 3) {
      return `${result} ... (共${values.length}个样本)`;
    }
    return result;
  };

  if (loading) {
    return (
      <div style={{ textAlign: "center", padding: 40 }}>
        <Text type="secondary">正在加载字段信息...</Text>
      </div>
    );
  }

  if (fields.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: 40 }}>
        <Text type="secondary">暂无字段信息</Text>
      </div>
    );
  }

  return (
    <div className="field-list">
      <div style={{ marginBottom: 16 }}>
        <Text strong>共 {fields.length} 个字段需要标注</Text>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {fields.map((field, index) => (
          <div
            key={field.name}
            style={{
              display: "flex",
              alignItems: "flex-start",
              padding: "12px 16px",
              border: field.annotation
                ? "1px solid #52c41a"
                : "1px solid #d9d9d9",
              borderRadius: "8px",
              backgroundColor: field.annotation ? "#f6ffed" : "#fafafa",
              gap: "16px",
            }}
          >
            {/* 排序序号 */}
            <div style={{ minWidth: "60px" }}>
              <Form.Item
                name={`${field.name}_displayOrder`}
                style={{ margin: 0 }}
                initialValue={field.annotation?.displayOrder ?? index + 1}
              >
                <InputNumber
                  min={1}
                  size="small"
                  style={{ width: "55px" }}
                  controls={false}
                  title="显示顺序"
                  onFocus={(e) => {
                    // 记录聚焦时的原始值
                    e.target.dataset.originalValue = e.target.value;
                  }}
                  onBlur={(e) => {
                    // 使用 setTimeout 确保 Form 已经更新了值
                    setTimeout(() => {
                      const formValues = form.getFieldsValue();
                      const newOrder = formValues[`${field.name}_displayOrder`];
                      const originalValue = e.target.dataset.originalValue;
                      const currentOrder = originalValue
                        ? parseInt(originalValue)
                        : field.annotation?.displayOrder ?? index + 1;

                      if (!newOrder || isNaN(newOrder)) return;

                      // 如果顺序没有变化，不做处理
                      if (newOrder === currentOrder) return;

                      // 调整其他字段的 displayOrder
                      fields.forEach((f) => {
                        if (f.name === field.name) return; // 跳过当前字段

                        const fieldOrder =
                          formValues[`${f.name}_displayOrder`] ?? 0;

                        if (newOrder < currentOrder) {
                          // 向前移动（例如 9 -> 6）
                          // 原来在 [6, 9) 之间的字段都要 +1
                          if (
                            fieldOrder >= newOrder &&
                            fieldOrder < currentOrder
                          ) {
                            form.setFieldValue(
                              `${f.name}_displayOrder`,
                              fieldOrder + 1
                            );
                          }
                        } else {
                          // 向后移动（例如 6 -> 9）
                          // 原来在 (6, 9] 之间的字段都要 -1
                          if (
                            fieldOrder > currentOrder &&
                            fieldOrder <= newOrder
                          ) {
                            form.setFieldValue(
                              `${f.name}_displayOrder`,
                              fieldOrder - 1
                            );
                          }
                        }
                      });

                      // 触发排序
                      onSortFields?.();
                    }, 0);
                  }}
                />
              </Form.Item>
            </div>

            {/* 显示开关 */}
            <div style={{ minWidth: "50px", paddingTop: "4px" }}>
              <Form.Item
                name={`${field.name}_isVisible`}
                valuePropName="checked"
                style={{ margin: 0 }}
                initialValue={field.annotation?.isVisible !== false}
              >
                <Switch
                  size="small"
                  checkedChildren={<EyeOutlined />}
                  unCheckedChildren={<EyeInvisibleOutlined />}
                  title="点击切换显示/隐藏"
                  onChange={() => onSortFields?.()}
                />
              </Form.Item>
            </div>

            {/* 字段名称和类型 */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                minWidth: "200px",
                paddingTop: "4px",
              }}
            >
              <Tooltip
                title={
                  <div>
                    <div>
                      <strong>入库字段名:</strong> {field.name}
                    </div>
                    <div>
                      <strong>样本数据:</strong>{" "}
                      {formatSampleValues(field.sampleValues)}
                    </div>
                  </div>
                }
                placement="topLeft"
              >
                <Text strong style={{ fontSize: 16, cursor: "help" }}>
                  {field.annotation?.fieldName || field.name}
                </Text>
              </Tooltip>

              <div style={{ marginLeft: 12 }}>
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
                      handleFieldTypeChange(field.name, key),
                  }}
                  trigger={["click"]}
                >
                  <Button size="small" style={{ minWidth: 100 }}>
                    <Tag
                      color={getFieldTypeColor(
                        fieldTypes[field.name] || field.type
                      )}
                      style={{ margin: 0 }}
                    >
                      {FIELD_TYPE_LABELS[fieldTypes[field.name] as FieldType] ||
                        FIELD_TYPE_LABELS[field.type as FieldType] ||
                        field.type}
                    </Tag>
                    <DownOutlined style={{ marginLeft: 4 }} />
                  </Button>
                </Dropdown>
              </div>
            </div>

            {/* 字段标注和描述输入框 */}
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <Form.Item
                name={`${field.name}_label`}
                rules={[
                  { required: true, message: "请输入字段标注" },
                  { max: 100, message: "标注长度不能超过100个字符" },
                ]}
                style={{ margin: 0 }}
              >
                <Input
                  placeholder="请输入字段的中文标注（如：用户姓名、产品编号）"
                  suffix={
                    field.suggestedLabel && (
                      <Tooltip title={`智能建议: ${field.suggestedLabel}`}>
                        <BulbOutlined style={{ color: "#faad14" }} />
                      </Tooltip>
                    )
                  }
                />
              </Form.Item>
            </div>

            {/* 状态标识 */}
            <div
              style={{
                minWidth: "60px",
                textAlign: "right",
                paddingTop: "4px",
              }}
            >
              {field.annotation && (
                <Tag color="success" icon={<InfoCircleOutlined />}>
                  已标注
                </Tag>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
