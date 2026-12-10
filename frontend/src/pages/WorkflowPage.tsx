import React, { useState, useEffect } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import {
  Layout,
  Card,
  Button,
  Space,
  message,
  Spin,
  Typography,
  Row,
  Col,
  Statistic,
  Progress,
  Alert,
} from "antd";
import {
  ArrowLeftOutlined,
  ReloadOutlined,
  SettingOutlined,
  RocketOutlined,
} from "@ant-design/icons";
import { DataAnalysisWrapper } from "../components/data-analysis/DataAnalysisWrapper";
// FieldAnnotationForm 已移除，字段标注功能已整合到数据配置步骤
import { FetchConfigWrapper } from "../components/data-fetch";
import WorkflowSteps from "../components/common/WorkflowSteps";
import api from "../services/api";
import { DataSession, FetchConfig, SmokeTestResponse } from "../types";

const { Content } = Layout;
const { Title, Text } = Typography;

interface FetchStatus {
  status: "pending" | "running" | "completed" | "failed";
  progress?: number;
  totalPages?: number;
  completedPages?: number;
  pagesProcessed?: number;
  totalRecords?: number;
  error?: string;
}

interface DataStats {
  totalRecords: number;
  totalFields: number;
  tableSize: string;
  created: string;
}

const WorkflowPage: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [session, setSession] = useState<DataSession | null>(null);
  const [fetchStatus, setFetchStatus] = useState<FetchStatus | null>(null);
  const [dataStats, setDataStats] = useState<DataStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchLoading, setFetchLoading] = useState(false);
  const [currentStep, setCurrentStep] = useState<string>("config"); // 'config' | 'data'
  const [currentConfig, setCurrentConfig] = useState<FetchConfig | null>(null);
  const [smokeTestResult, setSmokeTestResult] =
    useState<SmokeTestResponse | null>(null);
  const [progressInterval, setProgressInterval] = useState<ReturnType<
    typeof setInterval
  > | null>(null);
  const [fieldMappings, setFieldMappings] = useState<
    Record<
      string,
      {
        mappedName: string; // 入库字段名/数据库列名
        enabled: boolean;
        type?: string;
        displayOrder?: number;
        isVisible?: boolean;
        label?: string; // 字段标签（中文名称）
        description?: string; // 字段描述
        isCustomField?: boolean; // 是否为用户手动添加的字段
        processingCode?: string; // JS处理代码
        processingParams?: string[]; // 处理函数的参数字段列表
        isUniqueKey?: boolean; // 是否为去重字段
        isIndexed?: boolean; // 是否建普通索引
      }
    >
  >({});

  // 加载会话信息
  const loadSession = async () => {
    if (!sessionId) return;

    try {
      const response = await api.get(`/data-session/${sessionId}`);
      if (response.data.success) {
        setSession(response.data.data);
      } else {
        message.error("加载会话信息失败");
        navigate("/sessions");
      }
    } catch (error: any) {
      message.error(`加载会话失败: ${error.message}`);
      navigate("/sessions");
    }
  };

  // 加载拉取状态
  const loadFetchStatus = async () => {
    if (!sessionId) return;

    try {
      const response = await api.get(`/data-fetch/status/${sessionId}`);
      if (response.data.success) {
        setFetchStatus(response.data.data);
      }
    } catch (error: any) {
      console.error("加载拉取状态失败:", error);
    }
  };

  // 加载数据统计
  const loadDataStats = async () => {
    if (!sessionId) return;

    try {
      const response = await api.get(`/data-analysis/stats/${sessionId}`);
      if (response.data.success) {
        setDataStats(response.data.data);
      }
    } catch (error: any) {
      console.error("加载数据统计失败:", error);
    }
  };

  // 加载拉取配置
  const loadFetchConfig = async () => {
    console.log("[WorkflowPage] loadFetchConfig 开始, sessionId:", sessionId);
    if (!sessionId) {
      console.log("[WorkflowPage] sessionId 为空，跳过加载");
      return;
    }

    try {
      // 加载拉取配置
      console.log(
        "[WorkflowPage] 请求配置:",
        `/data-fetch/config/${sessionId}`
      );
      const configResponse = await api.get(`/data-fetch/config/${sessionId}`);
      console.log("[WorkflowPage] 加载配置响应:", configResponse.data);
      if (configResponse.data.success) {
        const config = configResponse.data.data;
        console.log("[WorkflowPage] 配置数据:", config);

        // 确保 queryParams 是数组格式
        if (config.queryParams && !Array.isArray(config.queryParams)) {
          console.warn("[WorkflowPage] queryParams 不是数组，转换为数组格式");
          config.queryParams = Object.entries(config.queryParams).map(
            ([key, value]) => ({
              key,
              value: value as string,
            })
          );
        }

        setCurrentConfig(config);
      }

      // 加载字段标注（新的统一数据源）
      try {
        console.log(
          "[WorkflowPage] 请求字段标注:",
          `/field-annotation/fields/${sessionId}`
        );
        const annotationsResponse = await api.get(
          `/field-annotation/fields/${sessionId}`
        );
        console.log("[WorkflowPage] 字段标注响应:", annotationsResponse.data);
        if (
          annotationsResponse.data.success &&
          annotationsResponse.data.fields
        ) {
          const fields = annotationsResponse.data.fields;
          console.log("[WorkflowPage] 加载的字段标注:", fields);

          // 转换为 fieldMappings 格式
          const mappings: Record<string, any> = {};
          fields.forEach((field: any) => {
            const fieldName = field.name; // 原始字段名
            console.log(
              "[WorkflowPage] 处理字段:",
              fieldName,
              "有annotation:",
              !!field.annotation
            );
            if (field.annotation) {
              console.log("[WorkflowPage] annotation内容:", field.annotation);
              // 使用原始字段名作为 key
              mappings[fieldName] = {
                mappedName: field.annotation.mappedName || fieldName, // 数据库列名
                label: field.annotation.label || "", // 字段标注（中文名称）
                enabled:
                  field.annotation.enabled !== undefined
                    ? field.annotation.enabled
                    : true,
                type: field.annotation.fieldType || field.type,
                displayOrder: field.annotation.displayOrder || 0,
                isVisible:
                  field.annotation.isVisible !== undefined
                    ? field.annotation.isVisible
                    : true,
                description: field.annotation.description,
                isCustomField: field.annotation.isCustomField || false,
                processingCode: field.annotation.processingCode || "",
                processingParams: field.annotation.processingParams
                  ? typeof field.annotation.processingParams === "string"
                    ? JSON.parse(field.annotation.processingParams)
                    : field.annotation.processingParams
                  : [],
                isUniqueKey: field.annotation.isUniqueKey || false,
                isIndexed: field.annotation.isIndexed || false,
              };
              console.log(
                "[WorkflowPage] 映射结果:",
                fieldName,
                "->",
                mappings[fieldName]
              );
            } else {
              console.log("[WorkflowPage] 字段没有annotation，跳过");
            }
          });

          if (Object.keys(mappings).length > 0) {
            console.log("[WorkflowPage] 设置 fieldMappings:", mappings);
            setFieldMappings(mappings);
          } else {
            console.log("[WorkflowPage] mappings 为空，不设置 fieldMappings");
          }
        } else {
          console.log("[WorkflowPage] 字段标注响应无效或没有 fields");
        }
      } catch (annotationError) {
        console.log(
          "[WorkflowPage] 加载字段标注失败（可能还没有标注）:",
          annotationError
        );
      }
    } catch (error: any) {
      // 配置不存在是正常的，不需要报错
      console.log("[WorkflowPage] 拉取配置不存在，将创建新配置:", error);
    }

    console.log("[WorkflowPage] loadFetchConfig 完成");
  };

  // 初始加载数据（仅在 sessionId 变化时）
  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      await Promise.all([
        loadSession(),
        loadFetchStatus(),
        loadDataStats(),
        loadFetchConfig(),
      ]);
      setLoading(false);
    };

    if (sessionId) {
      loadData();
    }
  }, [sessionId]);

  // 根据 URL 参数更新当前步骤（不触发数据加载）
  useEffect(() => {
    const step = searchParams.get("step");
    if (step === "data") {
      setCurrentStep("data");
    } else {
      setCurrentStep("config");
    }
  }, [searchParams]);

  // 监控拉取进度
  useEffect(() => {
    if (fetchStatus?.status === "running" && !progressInterval) {
      const interval = setInterval(async () => {
        await loadFetchStatus();
      }, 2000); // 每2秒检查一次进度

      setProgressInterval(interval);
    } else if (fetchStatus?.status !== "running" && progressInterval) {
      clearInterval(progressInterval);
      setProgressInterval(null);
    }

    // 根据拉取状态自动调整当前步骤
    if (fetchStatus?.status === "completed" && currentStep === "config") {
      // 如果拉取完成且当前在配置步骤，保持在配置步骤，让用户手动选择下一步
      // setCurrentStep('data');
    }

    return () => {
      if (progressInterval) {
        clearInterval(progressInterval);
      }
    };
  }, [fetchStatus?.status]);

  // 刷新数据
  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadFetchStatus(), loadDataStats(), loadFetchConfig()]);
    setRefreshing(false);
  };

  // 返回会话列表
  const handleGoBack = () => {
    navigate("/sessions");
  };

  // 获取当前步骤
  const getCurrentStep = () => {
    switch (currentStep) {
      case "config":
        return 0;
      case "annotation":
        return 1;
      case "data":
        return 2;
      default:
        return 0;
    }
  };

  // 获取已完成的步骤
  const getCompletedSteps = () => {
    const completed: number[] = [];

    // 如果有数据拉取完成，则第一步完成
    if (fetchStatus?.status === "completed") {
      completed.push(0);
    }

    // 只有当前在数据分析步骤时，字段标注才算完成
    if (currentStep === "data") {
      completed.push(0, 1);
    }

    return completed;
  };

  // 处理配置变化
  const handleConfigChange = (config: FetchConfig) => {
    setCurrentConfig(config);
  };

  // 处理冒烟测试完成
  const handleSmokeTestComplete = (result: SmokeTestResponse) => {
    setSmokeTestResult(result);
  };

  // 开始数据拉取
  const handleStartFetch = async (
    config: FetchConfig,
    options?: { rebuildTable?: boolean }
  ) => {
    try {
      setFetchLoading(true);

      console.log("[WorkflowPage] 开始拉取 - fieldMappings:", fieldMappings);
      console.log("[WorkflowPage] 开始拉取 - config:", config);

      // 准备字段标注数据（只发送用户选择的字段）
      const fieldAnnotations = fieldMappings
        ? Object.entries(fieldMappings)
            .filter(([_, mapping]) => mapping.enabled) // 只发送启用的字段
            .map(([fieldName, mapping]) => ({
              fieldName,
              label: mapping.label || fieldName,
              mappedName: mapping.mappedName || fieldName,
              enabled: mapping.enabled,
              type: mapping.type,
              displayOrder: mapping.displayOrder,
              isVisible: mapping.isVisible !== false,
              description: mapping.description,
              // 如果有处理代码，则认为是自定义字段
              isCustomField:
                mapping.isCustomField ||
                !!(mapping.processingCode && mapping.processingCode.trim()),
              processingCode: mapping.processingCode || "",
              processingParams: mapping.processingParams || [],
              isUniqueKey: mapping.isUniqueKey || false,
              isIndexed: mapping.isIndexed || false,
            }))
        : [];

      const dedupeFields = fieldAnnotations
        .filter((item) => item.isUniqueKey)
        .map((item) => item.mappedName || item.fieldName);
      if (dedupeFields.length === 0) {
        message.warning(
          "未开启去重字段，重复拉取会追加重复数据。建议开启如 REPORT_DATE + SECURITY_CODE"
        );
      } else {
        message.info(
          `将按去重字段跳过重复入库: ${dedupeFields.join(", ")}（联合键已存在则不入库）`
        );
      }

      // 保存配置（包含 fieldAnnotations）
      const configResponse = await api.post("/data-fetch/configure", {
        ...config,
        sessionId,
        fieldAnnotations, // 只发送用户选择的字段标注
      });

      if (!configResponse.data.success) {
        throw new Error(configResponse.data.error || "保存配置失败");
      }

      // 字段标注已经在配置保存时一起处理了
      console.log("[WorkflowPage] 字段标注已随配置一起保存");

      // 开始拉取（后端同步执行至完成）
      setSmokeTestResult(null);
      setFetchStatus({ status: "running", progress: 0 });

      const executeResponse = await api.post("/data-fetch/execute", {
        sessionId,
        rebuildTable: options?.rebuildTable === true,
      });

      if (executeResponse.data.success) {
        const totalRecords =
          executeResponse.data.data?.totalRecords ??
          executeResponse.data.totalRecords ??
          0;
        const pagesProcessed =
          executeResponse.data.data?.pagesProcessed ??
          executeResponse.data.pagesProcessed;

        setSmokeTestResult(null);
        setFetchStatus({
          status: "completed",
          totalRecords,
          pagesProcessed,
          progress: 100,
        });
        message.success(
          `数据拉取完成，共入库 ${totalRecords} 条记录`
        );

        // 刷新状态与统计，确保数据预览切到库内数据
        await Promise.all([loadFetchStatus(), loadDataStats()]);
      } else {
        throw new Error(executeResponse.data.message || "开始拉取失败");
      }
    } catch (error: any) {
      message.error(`开始拉取失败: ${error.message}`);
    } finally {
      setFetchLoading(false);
    }
  };

  // 处理字段标注完成
  // 字段标注步骤已移除，直接从配置跳到数据分析

  // 步骤切换函数（移除字段标注步骤）
  const handleStepChange = (stepIndex: number) => {
    const stepMap = ["config", "data"]; // 只保留配置和数据分析两步
    const step = stepMap[stepIndex];
    setCurrentStep(step);

    // 为每个步骤设置对应的URL参数
    if (step === "config") {
      navigate(`/workflow/${sessionId}`, { replace: true });
    } else if (step === "data") {
      navigate(`/workflow/${sessionId}?step=data`, { replace: true });
    }
  };

  if (loading) {
    return (
      <Content
        style={{
          padding: "24px",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Spin size="large" />
      </Content>
    );
  }

  if (!session) {
    return (
      <Content style={{ padding: "24px", background: "#fff" }}>
        <Card>
          <div style={{ textAlign: "center", padding: "40px" }}>
            <Text type="secondary">会话不存在或已被删除</Text>
            <br />
            <Button
              type="primary"
              onClick={handleGoBack}
              style={{ marginTop: 16 }}
            >
              返回会话列表
            </Button>
          </div>
        </Card>
      </Content>
    );
  }

  return (
    <Content style={{ padding: "24px" }}>
      {/* 顶部操作栏 */}
      <div
        style={{
          marginBottom: 16,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={handleGoBack}></Button>
          <Title level={3} style={{ margin: 0 }}>
            {session.name}
          </Title>
        </Space>
      </div>

      {/* 步骤条 */}
      <WorkflowSteps
        current={getCurrentStep()}
        onChange={handleStepChange}
        completedSteps={getCompletedSteps()}
      />

      {fetchStatus?.error && (
        <Card style={{ marginBottom: 16 }}>
          <Alert
            type="error"
            message="拉取失败"
            description={fetchStatus.error}
            showIcon
          />
        </Card>
      )}

      {/* 数据拉取配置步骤 */}
      {currentStep === "config" && (
        <FetchConfigWrapper
          initialValues={
            currentConfig
              ? { ...currentConfig, name: session?.name }
              : session?.name
              ? { name: session.name }
              : undefined
          }
          initialFieldMappings={fieldMappings}
          currentConfig={currentConfig || undefined}
          fieldMappings={fieldMappings}
          onConfigChange={handleConfigChange}
          onSmokeTestComplete={handleSmokeTestComplete}
          onStartFetch={handleStartFetch}
          onSaveConfig={async (config) => {
            try {
              console.log("[WorkflowPage] 保存配置 - config:", config);

              // 记录接收到的 queryParams 顺序
              if (config.queryParams && Array.isArray(config.queryParams)) {
                console.log(
                  "[WorkflowPage] 接收到的 queryParams 顺序:",
                  config.queryParams.map((p: any) => p.key).join(", ")
                );
                console.log(
                  "[WorkflowPage] 接收到的 queryParams 内容:",
                  JSON.stringify(config.queryParams)
                );
              }

              // 准备字段标注数据（只发送用户选择的字段）
              const fieldAnnotations = fieldMappings
                ? Object.entries(fieldMappings)
                    .filter(([_, mapping]) => mapping.enabled) // 只发送启用的字段
                    .map(([fieldName, mapping]) => ({
                      fieldName,
                      label: mapping.label || fieldName,
                      mappedName: mapping.mappedName || fieldName,
                      enabled: mapping.enabled,
                      type: mapping.type,
                      displayOrder: mapping.displayOrder,
                      isVisible: mapping.isVisible !== false,
                      description: mapping.description,
                      isCustomField: mapping.isCustomField || false,
                      processingCode: mapping.processingCode || "",
                      processingParams: mapping.processingParams || [],
                      isUniqueKey: mapping.isUniqueKey || false,
                      isIndexed: mapping.isIndexed || false,
                    }))
                : [];

              // 保存API配置（包含 fieldAnnotations）
              await api.post("/data-fetch/configure", {
                ...config,
                sessionId,
                fieldAnnotations, // 只发送用户选择的字段标注
              });

              console.log("[WorkflowPage] 配置和字段标注保存成功");

              message.success("配置保存成功");

              // 重新加载配置和字段标注
              console.log("[WorkflowPage] 保存成功，重新加载配置");
              await loadFetchConfig();
              // 重新加载会话信息以更新名称
              await loadSession();
              console.log(
                "[WorkflowPage] 重新加载完成，当前 fieldMappings:",
                fieldMappings
              );
            } catch (error: any) {
              message.error(`保存失败: ${error.message}`);
            }
          }}
          loading={fetchLoading}
          fetchStatus={fetchStatus}
          smokeTestResult={smokeTestResult}
          onEnterDataAnalysis={() => handleStepChange(1)}
          sessionId={sessionId}
          onDataCleared={() => {
            setFetchStatus((current) =>
              current ? { ...current, totalRecords: 0 } : current
            );
            void loadDataStats();
          }}
          onFieldMappingsChange={setFieldMappings}
        />
      )}

      {/* 数据分析 */}
      {currentStep === "data" && sessionId && (
        <>
          {fetchStatus?.status === "completed" ? (
            <DataAnalysisWrapper
              sessionId={sessionId}
              onBack={() => handleStepChange(0)}
            />
          ) : (
            <Card>
              <div style={{ textAlign: "center", padding: "40px" }}>
                <Text type="secondary">数据拉取尚未完成</Text>
                <br />
                <Text type="secondary">请先完成数据拉取后再进行数据分析</Text>
                <br />
                <Button
                  type="primary"
                  onClick={() => handleStepChange(0)}
                  style={{ marginTop: 16 }}
                >
                  返回数据配置
                </Button>
              </div>
            </Card>
          )}
        </>
      )}

      {/* 等待状态 */}
      {fetchStatus?.status === "pending" && (
        <Card>
          <div style={{ textAlign: "center", padding: "40px" }}>
            <Text type="secondary">数据拉取尚未开始</Text>
            <br />
            <Text type="secondary">请返回配置页面开始数据拉取</Text>
          </div>
        </Card>
      )}

      {/* 拉取中状态 */}
      {fetchStatus?.status === "running" && (
        <Card title="数据拉取进度">
          <div style={{ textAlign: "center", padding: "40px" }}>
            <Progress
              type="circle"
              percent={fetchStatus.progress || 0}
              status="active"
            />
            <div style={{ marginTop: 16 }}>
              <Text>正在拉取数据...</Text>
              {fetchStatus.completedPages && fetchStatus.totalPages && (
                <div>
                  <Text type="secondary">
                    已完成 {fetchStatus.completedPages} /{" "}
                    {fetchStatus.totalPages} 页
                  </Text>
                </div>
              )}
            </div>
          </div>
        </Card>
      )}
    </Content>
  );
};

export default WorkflowPage;
