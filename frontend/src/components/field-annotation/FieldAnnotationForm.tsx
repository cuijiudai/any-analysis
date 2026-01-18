import React, { useState, useEffect } from "react";
import {
  Form,
  Button,
  Card,
  Progress,
  message,
  Space,
  Typography,
  Divider,
  Badge,
} from "antd";
import {
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  BulbOutlined,
  SaveOutlined,
  ArrowRightOutlined,
} from "@ant-design/icons";
import { FieldInfo, FieldAnnotation } from "../../types";
import { FieldList } from "./FieldList";
import api from "../../services/api";

const { Title, Text } = Typography;

interface FieldAnnotationFormProps {
  sessionId: string;
  onComplete: () => void;
  onBack?: () => void;
}

interface AnnotationProgress {
  totalFields: number;
  annotatedFields: number;
  progress: number;
  missingAnnotations: string[];
}

export const FieldAnnotationForm: React.FC<FieldAnnotationFormProps> = ({
  sessionId,
  onComplete,
  onBack,
}) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fields, setFields] = useState<FieldInfo[]>([]);
  const [progress, setProgress] = useState<AnnotationProgress>({
    totalFields: 0,
    annotatedFields: 0,
    progress: 0,
    missingAnnotations: [],
  });

  // 加载字段信息
  useEffect(() => {
    loadFields();
    loadProgress();
  }, [sessionId]);

  const loadFields = async () => {
    setLoading(true);
    try {
      const response = await api.get(`/field-annotation/fields/${sessionId}`);
      const fieldsData = response.data.fields || [];

      console.log("[FieldAnnotationForm] 加载的字段数据:", fieldsData);

      setFields(fieldsData);

      // 初始化表单值
      const initialValues: Record<string, any> = {};
      fieldsData.forEach(
        (field: FieldInfo & { annotation?: FieldAnnotation }) => {
          if (field.annotation) {
            // 使用 label（字段标注/中文名称）
            console.log(`[FieldAnnotationForm] 字段 ${field.name}:`, {
              label: field.annotation.label,
              mappedName: field.annotation.mappedName,
              description: field.annotation.description,
            });
            initialValues[`${field.name}_label`] =
              field.annotation.label || field.suggestedLabel;
            initialValues[`${field.name}_description`] =
              field.annotation.description;
            initialValues[`${field.name}_displayOrder`] =
              field.annotation.displayOrder || 0;
            initialValues[`${field.name}_isVisible`] =
              field.annotation.isVisible !== false;
          } else {
            initialValues[`${field.name}_label`] = field.suggestedLabel;
          }
        }
      );

      console.log("[FieldAnnotationForm] 初始化表单值:", initialValues);
      form.setFieldsValue(initialValues);
    } catch (error) {
      console.error("加载字段信息失败:", error);
      message.error("加载字段信息失败");
    } finally {
      setLoading(false);
    }
  };

  const loadProgress = async () => {
    try {
      const response = await api.get(`/field-annotation/progress/${sessionId}`);
      setProgress(response.data);
    } catch (error) {
      console.error("加载进度信息失败:", error);
    }
  };

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);

      // 构建标注数据，包含字段类型
      const annotations: FieldAnnotation[] = fields.map((field) => {
        const label = values[`${field.name}_label`] || field.suggestedLabel;
        // 获取字段类型：优先使用 annotation 中的类型，其次使用 field.type
        const fieldType = field.annotation?.fieldType || field.type;
        // 原始字段名：优先使用 annotation 中保存的原始字段名
        const originalFieldName = field.annotation?.fieldName || field.name;
        return {
          fieldName: originalFieldName, // 原始字段名（API返回的字段名）
          label: label,
          mappedName: field.name, // 入库字段名（数据库列名）
          description: values[`${field.name}_description`] || undefined,
          displayOrder: values[`${field.name}_displayOrder`] || 0,
          isVisible: values[`${field.name}_isVisible`] !== false,
          enabled: true, // 默认启用
          fieldType: fieldType, // 包含字段类型
        };
      });

      console.log("[FieldAnnotationForm] 保存标注:", annotations);

      // 批量保存标注
      await api.post(`/field-annotation/batch-save`, {
        sessionId: sessionId,
        annotations: annotations,
      });

      message.success("字段标注保存成功！");

      // 重新加载字段和进度
      await loadFields();
      await loadProgress();
    } catch (error) {
      console.error("保存标注失败:", error);
      message.error("保存标注失败");
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async () => {
    try {
      // 先保存当前标注
      await handleSave();

      message.success("字段标注已保存，进入数据分析！");
      onComplete();
    } catch (error) {
      console.error("完成标注失败:", error);
      message.error("保存标注失败");
    }
  };

  const handleAutoSuggest = async () => {
    try {
      setLoading(true);
      const response = await api.get(
        `/field-annotation/suggestions/${sessionId}`
      );
      const suggestions = response.data.suggestions || [];

      // 应用建议到表单
      const newValues: Record<string, any> = {};
      suggestions.forEach((suggestion: any) => {
        newValues[`${suggestion.fieldName}_label`] = suggestion.suggestedLabel;
      });

      form.setFieldsValue(newValues);
      message.success("已应用智能标注建议");
    } catch (error) {
      console.error("获取标注建议失败:", error);
      message.error("获取标注建议失败");
    } finally {
      setLoading(false);
    }
  };

  const handleFieldTypeChange = async (fieldName: string, newType: string) => {
    try {
      // 调用API更新字段类型
      await api.post("/field-annotation/update-type", {
        sessionId,
        fieldName,
        fieldType: newType,
      });

      // 更新本地字段信息
      setFields((prevFields) =>
        prevFields.map((field) =>
          field.name === fieldName ? { ...field, type: newType } : field
        )
      );

      message.success(`字段 ${fieldName} 的类型已更新为 ${newType}`);
    } catch (error) {
      console.error("更新字段类型失败:", error);
      message.error("更新字段类型失败");
    }
  };

  const handleSortFields = () => {
    const values = form.getFieldsValue();

    // 排序逻辑：
    // 1. 先按 isVisible 排序，可见的（true）排在前面
    // 2. 再按 displayOrder 排序，数字越小越靠前
    setFields((prevFields) => {
      const sortedFields = [...prevFields].sort((a, b) => {
        const visibleA = values[`${a.name}_isVisible`] !== false;
        const visibleB = values[`${b.name}_isVisible`] !== false;

        // 先按可见性排序
        if (visibleA !== visibleB) {
          return visibleB ? 1 : -1; // true 排在前面
        }

        // 可见性相同，按 displayOrder 排序
        const orderA = values[`${a.name}_displayOrder`] || 0;
        const orderB = values[`${b.name}_displayOrder`] || 0;
        return orderA - orderB;
      });
      return sortedFields;
    });
  };

  return (
    <div className="field-annotation-form">
      <Card
        style={{
          borderRadius: 12,
          boxShadow: "0 2px 8px rgba(0, 0, 0, 0.06)",
        }}
      >
        {/* <div className="annotation-header" style={{ marginBottom: 24 }}>
          <div
            style={{ display: "flex", alignItems: "center", marginBottom: 8 }}
          >
            <Badge
              count="2"
              style={{
                backgroundColor: "#52c41a",
                marginRight: 12,
                fontSize: 12,
                minWidth: 20,
                height: 20,
                lineHeight: "20px",
              }}
            />
            <Title level={3} style={{ margin: 0, color: "#52c41a" }}>
              字段标注
            </Title>
          </div>
          <Text type="secondary" style={{ fontSize: 14, lineHeight: 1.6 }}>
            为数据字段添加有意义的标注，以便更好地理解和分析数据。
            完成标注后可以进入数据分析步骤。
          </Text>
        </div> */}

        {/* 操作按钮 */}
        <div className="action-buttons" style={{ marginBottom: 24 }}>
          <Space size="middle">
            <Button
              type="dashed"
              icon={<BulbOutlined />}
              onClick={handleAutoSuggest}
              loading={loading}
              style={{ borderColor: "#faad14", color: "#faad14" }}
            >
              智能标注建议
            </Button>
            <Button
              type="primary"
              ghost
              icon={<SaveOutlined />}
              onClick={handleSave}
              loading={saving}
            >
              保存标注
            </Button>
          </Space>
        </div>

        <Divider style={{ margin: "24px 0" }} />

        {/* 字段列表 */}
        <Form form={form} layout="vertical">
          <FieldList
            fields={fields}
            loading={loading}
            form={form}
            onFieldTypeChange={handleFieldTypeChange}
            onSortFields={handleSortFields}
          />
        </Form>

        {/* 底部操作按钮 */}
        <div
          className="form-actions"
          style={{
            marginTop: 32,
            padding: "16px 0",
            borderTop: "1px solid #f0f0f0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            {onBack && (
              <Button onClick={onBack} size="large">
                上一步
              </Button>
            )}
          </div>
          <Button
            type="primary"
            size="large"
            icon={<ArrowRightOutlined />}
            onClick={handleComplete}
            loading={saving}
            style={{
              background: "linear-gradient(135deg, #52c41a 0%, #389e0d 100%)",
              border: "none",
              boxShadow: "0 2px 8px rgba(82, 196, 26, 0.3)",
            }}
          >
            数据分析
          </Button>
        </div>
      </Card>
    </div>
  );
};
