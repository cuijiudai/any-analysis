import React from "react";
import {
  Card,
  Typography,
  Badge,
  Space,
  Button,
  Divider,
  Row,
  Col,
  Progress,
  Alert,
  Tooltip,
  Switch,
  Modal,
} from "antd";
import {
  SettingOutlined,
  RocketOutlined,
  CheckCircleOutlined,
  ArrowRightOutlined,
} from "@ant-design/icons";
import FetchConfigForm from "./FetchConfigForm";
import DataPreview from "./DataPreview";
import FetchedDataPreview from "./FetchedDataPreview";
import EnhancedFieldSelector from "./EnhancedFieldSelector";
import { FetchConfig, SmokeTestResponse } from "../../types";
import api from "../../services/api";

const { Title, Text } = Typography;

interface FetchStatus {
  status: "pending" | "running" | "completed" | "failed";
  progress?: number;
  totalPages?: number;
  completedPages?: number;
  totalRecords?: number;
  error?: string;
}

interface FetchConfigWrapperProps {
  initialValues?: Partial<FetchConfig>;
  initialFieldMappings?: Record<
    string,
    {
      mappedName: string;
      enabled: boolean;
      type?: string;
      displayOrder?: number;
      isVisible?: boolean;
      description?: string;
    }
  >; // 初始字段映射
  currentConfig?: FetchConfig; // 当前配置（从表单实时获取）
  fieldMappings?: Record<
    string,
    {
      mappedName: string;
      enabled: boolean;
      type?: string;
      displayOrder?: number;
      isVisible?: boolean;
      description?: string;
    }
  >; // 当前字段映射
  formValid?: boolean; // 表单是否有效
  onConfigChange?: (config: FetchConfig) => void;
  onSmokeTestComplete?: (result: SmokeTestResponse) => void;
  onStartFetch?: (
    config: FetchConfig,
    options?: { rebuildTable?: boolean }
  ) => void;
  onSaveConfig?: (config: FetchConfig) => void;
  loading?: boolean;
  fetchStatus?: FetchStatus | null;
  smokeTestResult?: SmokeTestResponse | null;
  onEnterAnnotation?: () => void;
  onEnterDataAnalysis?: () => void;
  sessionId?: string; // 添加sessionId用于显示历史数据
  onDataCleared?: () => void;
  onFieldMappingsChange?: (
    mappings: Record<
      string,
      {
        mappedName: string;
        enabled: boolean;
        type?: string;
        displayOrder?: number;
        isVisible?: boolean;
        description?: string;
      }
    >
  ) => void;
}

export const FetchConfigWrapper: React.FC<FetchConfigWrapperProps> = ({
  initialValues,
  initialFieldMappings,
  currentConfig,
  fieldMappings,
  formValid = false,
  onConfigChange,
  onSmokeTestComplete,
  onStartFetch,
  onSaveConfig,
  loading = false,
  fetchStatus,
  smokeTestResult,
  onEnterAnnotation,
  onEnterDataAnalysis,
  sessionId,
  onDataCleared,
  onFieldMappingsChange,
}) => {
  const [loadedFields, setLoadedFields] = React.useState<
    Array<{ name: string; type: string; sampleValues: any[] }>
  >([]);
  const [loadingFields, setLoadingFields] = React.useState(false);
  const [isFormValid, setIsFormValid] = React.useState(formValid);
  const [rebuildTable, setRebuildTable] = React.useState(false);

  console.log(
    "[FetchConfigWrapper] initialFieldMappings:",
    initialFieldMappings
  );
  console.log("[FetchConfigWrapper] smokeTestResult:", smokeTestResult);
  console.log("[FetchConfigWrapper] fetchStatus:", fetchStatus);
  console.log("[FetchConfigWrapper] currentConfig:", currentConfig);
  console.log("[FetchConfigWrapper] fieldMappings:", fieldMappings);

  // 检查模块2的显示条件
  const shouldShowModule2 =
    smokeTestResult || fetchStatus?.status === "completed";
  console.log("[FetchConfigWrapper] 模块2显示条件:", {
    hasSmokeTestResult: !!smokeTestResult,
    fetchStatusCompleted: fetchStatus?.status === "completed",
    shouldShowModule2,
  });

  // 当数据已拉取时，从后端加载字段信息（包括样本数据）
  React.useEffect(() => {
    const loadFields = async () => {
      if (fetchStatus?.status === "completed" && sessionId) {
        console.log("[FetchConfigWrapper] 加载字段信息（包括样本数据）...");
        setLoadingFields(true);
        try {
          const response = await api.get(
            `/field-annotation/fields/${sessionId}`
          );
          if (response.data.success && response.data.fields) {
            console.log(
              "[FetchConfigWrapper] 加载到的字段:",
              response.data.fields
            );
            const fields = response.data.fields.map((field: any) => ({
              name: field.name,
              type: field.type || "string",
              sampleValues: field.sampleValues || [], // 保留完整的样本值数组
            }));
            setLoadedFields(fields);
            console.log(
              "[FetchConfigWrapper] 处理后的字段（含样本数据）:",
              fields
            );

            // 重要：不要覆盖现有的字段配置！
            // 如果已经有 initialFieldMappings，说明用户已经配置过字段，不应该被覆盖
            if (
              !initialFieldMappings ||
              Object.keys(initialFieldMappings).length === 0
            ) {
              console.log(
                "[FetchConfigWrapper] 没有现有字段配置，可以创建默认配置"
              );
              // 只有在没有现有配置时才创建默认配置
              // 这个逻辑已经在下面的渲染逻辑中处理了
            } else {
              console.log("[FetchConfigWrapper] 保留现有字段配置，不覆盖");
            }
          }
        } catch (error) {
          console.error("[FetchConfigWrapper] 加载字段失败:", error);
        } finally {
          setLoadingFields(false);
        }
      }
    };
    loadFields();
  }, [fetchStatus?.status, sessionId]);

  return (
    <div className="fetch-config-wrapper">
      {/* 配置表单 */}
      <div style={{ marginBottom: 16 }}>
        <FetchConfigForm
          initialValues={initialValues}
          initialFieldMappings={initialFieldMappings}
          onConfigChange={onConfigChange}
          onSmokeTestComplete={onSmokeTestComplete}
          onStartFetch={onStartFetch}
          onSaveConfig={onSaveConfig}
          onFormValidChange={setIsFormValid}
          loading={loading}
          onFieldMappingsChange={onFieldMappingsChange}
        />
      </div>

      {/* 数据预览和进度 */}
      <div>
        {/* 拉取进度显示 */}
        {fetchStatus?.status === "running" && (
          <Card
            title="数据拉取进度"
            style={{
              marginBottom: 16,
              borderRadius: 12,
              boxShadow: "0 2px 8px rgba(0, 0, 0, 0.06)",
            }}
          >
            <div style={{ textAlign: "center", padding: "20px" }}>
              <Progress
                type="circle"
                percent={fetchStatus.progress || 0}
                status="active"
                format={(percent) => `${percent}%`}
                strokeColor={{
                  "0%": "#1890ff",
                  "100%": "#52c41a",
                }}
              />
              <div style={{ marginTop: 16 }}>
                <Text strong>正在拉取数据...</Text>
                {fetchStatus.completedPages && fetchStatus.totalPages && (
                  <div style={{ marginTop: 8 }}>
                    <Text type="secondary">
                      已完成 {fetchStatus.completedPages} /{" "}
                      {fetchStatus.totalPages} 页
                    </Text>
                  </div>
                )}
                {fetchStatus.totalRecords && (
                  <div>
                    <Text type="secondary">
                      已获取 {fetchStatus.totalRecords} 条记录
                    </Text>
                  </div>
                )}
              </div>
            </div>
          </Card>
        )}

        {/* 拉取完成状态 */}
        {/* {fetchStatus?.status === 'completed' && (
            <Card 
              style={{ 
                marginBottom: 16,
                borderRadius: 12,
                boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)'
              }}
            >
              <Alert
                type="success"
                message="数据拉取完成"
                description={`成功拉取 ${fetchStatus.totalRecords || 0} 条记录`}
                action={
                  <Space>
                    {onEnterAnnotation && (
                      <Button 
                        type="primary" 
                        icon={<ArrowRightOutlined />}
                        onClick={onEnterAnnotation}
                        style={{
                          background: 'linear-gradient(135deg, #52c41a 0%, #389e0d 100%)',
                          border: 'none'
                        }}
                      >
                        进入字段标注
                      </Button>
                    )}
                    {onEnterDataAnalysis && (
                      <Button onClick={onEnterDataAnalysis}>
                        查看数据
                      </Button>
                    )}
                  </Space>
                }
                showIcon
                icon={<CheckCircleOutlined />}
                closable
              />
            </Card>
          )} */}

        {/* 拉取失败状态 */}
        {fetchStatus?.status === "failed" && fetchStatus.error && (
          <Card
            style={{
              marginBottom: 16,
              borderRadius: 12,
              boxShadow: "0 2px 8px rgba(0, 0, 0, 0.06)",
            }}
          >
            <Alert
              type="error"
              message="数据拉取失败"
              description={fetchStatus.error}
              showIcon
            />
          </Card>
        )}

        {/* 模块2：数据预览 + 字段配置与标注 */}
        {/* 显示条件：进行了冒烟测试 或 已经拉取过数据 或 有保存的字段映射 */}
        {(smokeTestResult ||
          fetchStatus?.status === "completed" ||
          (initialFieldMappings &&
            Object.keys(initialFieldMappings).length > 0)) && (
          <div>
            {/* 数据预览：
                1) 刚做了测试拉取 → 只展示本次冒烟样本
                2) 已正式入库且无新的冒烟结果 → 展示正式库数据
                3) 其它 → 空态 / 已保存字段配置 */}
            {smokeTestResult ? (
              <DataPreview
                testResult={smokeTestResult}
                initialFieldMappings={initialFieldMappings}
                onFieldMappingsChange={onFieldMappingsChange}
                sessionId={sessionId}
              />
            ) : fetchStatus?.status === "completed" && sessionId ? (
              <>
                <FetchedDataPreview
                  sessionId={sessionId}
                  height={500}
                  onDataCleared={onDataCleared}
                />
                {/* 字段配置与标注 - 只在已拉取数据时显示 */}
                {(() => {
                  const hasFieldMappings =
                    initialFieldMappings &&
                    Object.keys(initialFieldMappings).length > 0;
                  const hasLoadedFields = loadedFields.length > 0;
                  const shouldShow = hasFieldMappings || hasLoadedFields;

                  console.log("[FetchConfigWrapper] FieldSelector 显示条件:", {
                    hasInitialFieldMappings: !!initialFieldMappings,
                    keysLength: initialFieldMappings
                      ? Object.keys(initialFieldMappings).length
                      : 0,
                    hasLoadedFields,
                    loadedFieldsLength: loadedFields.length,
                    willShow: shouldShow,
                  });

                  if (!shouldShow) return null;

                  // 使用 loadedFields（包含样本数据），如果有 initialFieldMappings 则合并配置
                  let fields = loadedFields;
                  let value: NonNullable<
                    React.ComponentProps<typeof EnhancedFieldSelector>["value"]
                  > = {};

                  if (hasLoadedFields) {
                    // 如果有 initialFieldMappings，将其配置合并到字段中
                    if (hasFieldMappings) {
                      value = initialFieldMappings;
                      console.log(
                        "[FetchConfigWrapper] 使用 loadedFields（含样本数据）+ initialFieldMappings（配置）"
                      );
                    } else {
                      // 没有 initialFieldMappings，创建默认配置
                      const defaultMappings: Record<
                        string,
                        {
                          mappedName: string;
                          enabled: boolean;
                          type: string;
                          displayOrder: number;
                          isVisible: boolean;
                          description: string;
                        }
                      > = {};
                      loadedFields.forEach((field, index) => {
                        defaultMappings[field.name] = {
                          mappedName: field.name,
                          enabled: true,
                          type: field.type,
                          displayOrder: index + 1,
                          isVisible: true,
                          description: "",
                        };
                      });
                      value = defaultMappings;
                      console.log(
                        "[FetchConfigWrapper] 使用 loadedFields + 默认配置"
                      );
                    }
                  } else if (hasFieldMappings) {
                    // 只有 initialFieldMappings，没有 loadedFields（不应该发生，但作为后备）
                    fields = Object.keys(initialFieldMappings).map((key) => ({
                      name: key,
                      type: initialFieldMappings[key].type || "string",
                      sampleValues: [], // 空数组而不是 null
                    }));
                    value = initialFieldMappings;
                    console.log(
                      "[FetchConfigWrapper] 只有 initialFieldMappings（无样本数据）"
                    );
                  }

                  return (
                    <div style={{ marginTop: 16 }}>
                      <Card size="small" loading={loadingFields}>
                        <EnhancedFieldSelector
                          fields={fields}
                          value={value}
                          onChange={onFieldMappingsChange || (() => {})}
                          // 已入库后仍允许改去重字段等配置，便于再次「开始拉取」
                          readonly={false}
                        />
                      </Card>
                    </div>
                  );
                })()}
              </>
            ) : (
              /* DataPreview 内部已经包含 FieldSelector，不需要额外添加 */
              <DataPreview
                testResult={smokeTestResult || undefined}
                initialFieldMappings={initialFieldMappings}
                onFieldMappingsChange={onFieldMappingsChange}
                sessionId={sessionId}
              />
            )}

            {/* 操作按钮 */}
            <Card size="small" style={{ marginTop: 16 }}>
              <Row gutter={16}>
                <Col span={12}>
                  <Tooltip title={!isFormValid ? "请先完成API配置" : ""}>
                    <Button
                      block
                      disabled={!isFormValid}
                      onClick={() => {
                        // 使用 currentConfig 或 initialValues
                        const config =
                          currentConfig || (initialValues as FetchConfig);
                        if (!config || !config.apiUrl) {
                          console.warn(
                            "[FetchConfigWrapper] 配置为空，无法保存"
                          );
                          return;
                        }
                        if (onSaveConfig) {
                          // 清理不需要的字段
                          const cleanConfig: FetchConfig = {
                            apiUrl: config.apiUrl,
                            method: config.method || "GET",
                            headers: config.headers || {},
                            queryParams: config.queryParams || [],
                            enablePagination: config.enablePagination || false,
                            paginationType: config.paginationType,
                            pageField: config.pageField,
                            totalField: config.totalField,
                            pageSize: config.pageSize,
                            stepSize: config.stepSize,
                            name: config.name,
                            dataPath: config.dataPath,
                            // fieldMappings 通过 WorkflowPage 单独保存到 field_annotations 表
                          };
                          onSaveConfig(cleanConfig);
                        }
                      }}
                    >
                      保存配置
                    </Button>
                  </Tooltip>
                </Col>
                <Col span={12}>
                  <div style={{ marginBottom: 8 }}>
                    <Space>
                      <Switch
                        checked={rebuildTable}
                        onChange={setRebuildTable}
                        disabled={loading}
                      />
                      <Text>清空表结构</Text>
                    </Space>
                  </div>
                  <Tooltip
                    title={
                      !isFormValid
                        ? "请先完成API配置"
                        : fieldMappings &&
                          Object.keys(fieldMappings).length > 0 &&
                          Object.values(fieldMappings).filter((m) => m.enabled)
                            .length === 0
                        ? "请至少选择一个字段进行入库"
                        : rebuildTable
                        ? "将删除现有表的全部字段和数据，按当前配置重建后再拉取"
                        : ""
                    }
                  >
                    <Button
                      type="primary"
                      block
                      loading={loading}
                      disabled={
                        !isFormValid ||
                        (fieldMappings &&
                          Object.keys(fieldMappings).length > 0 &&
                          Object.values(fieldMappings).filter((m) => m.enabled)
                            .length === 0)
                      }
                      onClick={() => {
                        // 使用 currentConfig 或 initialValues
                        const config =
                          currentConfig || (initialValues as FetchConfig);
                        if (!config || !config.apiUrl) {
                          console.warn(
                            "[FetchConfigWrapper] 配置为空，无法开始拉取"
                          );
                          return;
                        }
                        if (!onStartFetch) {
                          return;
                        }
                        // 清理不需要的字段
                        const cleanConfig: FetchConfig = {
                          apiUrl: config.apiUrl,
                          method: config.method || "GET",
                          headers: config.headers || {},
                          queryParams: config.queryParams || [],
                          enablePagination: config.enablePagination || false,
                          paginationType: config.paginationType,
                          pageField: config.pageField,
                          totalField: config.totalField,
                          pageSize: config.pageSize,
                          stepSize: config.stepSize,
                          name: config.name,
                          dataPath: config.dataPath,
                        };
                        const startFetch = () => {
                          onStartFetch(cleanConfig, {
                            rebuildTable,
                          });
                        };
                        if (!rebuildTable) {
                          startFetch();
                          return;
                        }
                        Modal.confirm({
                          title: "清空表结构并重新拉取",
                          content:
                            "将删除现有数据表的全部字段和已入库数据，按当前字段配置重建表结构后再拉取。此操作不可恢复。",
                          okText: "清空并拉取",
                          okType: "danger",
                          cancelText: "取消",
                          onOk: startFetch,
                        });
                      }}
                    >
                      开始拉取
                    </Button>
                  </Tooltip>
                </Col>
              </Row>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
};

export default FetchConfigWrapper;
