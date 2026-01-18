import React, { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Layout,
  Card,
  Button,
  Space,
  message,
  Spin,
  Typography,
  Breadcrumb,
} from "antd";
import { ArrowLeftOutlined, PlusOutlined } from "@ant-design/icons";
import {
  ToolList,
  ToolForm,
  ToolTest,
  ToolHistory,
} from "../components/tool-management";
import api, {
  CreateToolRequest,
  UpdateToolRequest,
  createTool,
  getToolsBySession,
  updateTool,
  deleteTool,
  setToolEnabled,
} from "../services/api";
import { Tool, DataSession } from "../types";

const { Content } = Layout;
const { Title } = Typography;

// Field info type for ToolForm
interface FieldInfo {
  name: string;
  label: string;
  type: string;
}

const ToolManagementPage: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();

  const [session, setSession] = useState<DataSession | null>(null);
  const [tools, setTools] = useState<Tool[]>([]);
  const [loading, setLoading] = useState(true);
  const [fields, setFields] = useState<FieldInfo[]>([]);
  const [formLoading, setFormLoading] = useState(false);

  // Modal states
  const [formVisible, setFormVisible] = useState(false);
  const [testVisible, setTestVisible] = useState(false);
  const [historyVisible, setHistoryVisible] = useState(false);
  const [editingTool, setEditingTool] = useState<Tool | null>(null);
  const [selectedTool, setSelectedTool] = useState<Tool | null>(null);

  // Load session info
  const loadSession = useCallback(async () => {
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
  }, [sessionId, navigate]);

  // Load tools
  const loadTools = useCallback(async () => {
    if (!sessionId) return;
    try {
      const response = await getToolsBySession(sessionId);
      if (response.data.success) {
        setTools(response.data.data);
      }
    } catch (error: any) {
      message.error(`加载工具列表失败: ${error.message}`);
    }
  }, [sessionId]);

  // Load session fields for parameter mapping
  const loadFields = useCallback(async () => {
    if (!sessionId) return;
    try {
      const response = await api.get(`/data-analysis/schema/${sessionId}`);
      if (response.data.success && response.data.data?.columns) {
        const fieldInfos: FieldInfo[] = response.data.data.columns.map(
          (col: any) => ({
            name: col.name,
            label: col.label || col.name,
            type: col.type || "string",
          })
        );
        setFields(fieldInfos);
      }
    } catch (error: any) {
      console.error("加载字段列表失败:", error);
    }
  }, [sessionId]);

  // Initial load
  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      await Promise.all([loadSession(), loadTools(), loadFields()]);
      setLoading(false);
    };
    loadData();
  }, [loadSession, loadTools, loadFields]);

  // Refresh tools
  const handleRefresh = async () => {
    setLoading(true);
    await loadTools();
    setLoading(false);
    message.success("工具列表已刷新");
  };

  // Go back
  const handleGoBack = () => {
    navigate(`/view/${sessionId}`);
  };

  // Create tool
  const handleCreate = () => {
    setEditingTool(null);
    setFormVisible(true);
  };

  // Edit tool
  const handleEdit = (tool: Tool) => {
    setEditingTool(tool);
    setFormVisible(true);
  };

  // Delete tool
  const handleDelete = async (tool: Tool) => {
    try {
      await deleteTool(tool.id);
      message.success("工具已删除");
      loadTools();
    } catch (error: any) {
      message.error(`删除失败: ${error.message}`);
    }
  };

  // Test tool
  const handleTest = (tool: Tool) => {
    setSelectedTool(tool);
    setTestVisible(true);
  };

  // View history
  const handleViewHistory = (tool: Tool) => {
    setSelectedTool(tool);
    setHistoryVisible(true);
  };

  // Toggle enabled
  const handleToggleEnabled = async (tool: Tool, enabled: boolean) => {
    try {
      await setToolEnabled(tool.id, enabled);
      message.success(enabled ? "工具已启用" : "工具已禁用");
      loadTools();
    } catch (error: any) {
      message.error(`操作失败: ${error.message}`);
    }
  };

  // Form submit
  const handleFormSubmit = async (
    values: CreateToolRequest | UpdateToolRequest
  ) => {
    try {
      setFormLoading(true);
      if (editingTool) {
        await updateTool(editingTool.id, values as UpdateToolRequest);
        message.success("工具已更新");
      } else {
        await createTool(values as CreateToolRequest);
        message.success("工具已创建");
      }
      setFormVisible(false);
      loadTools();
    } catch (error: any) {
      message.error(
        `保存失败: ${error.response?.data?.message || error.message}`
      );
    } finally {
      setFormLoading(false);
    }
  };

  if (loading && !session) {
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

  return (
    <Content style={{ padding: "24px" }}>
      {/* Breadcrumb */}
      <Breadcrumb style={{ marginBottom: 16 }}>
        <Breadcrumb.Item>
          <a onClick={() => navigate("/sessions")}>会话列表</a>
        </Breadcrumb.Item>
        <Breadcrumb.Item>
          <a onClick={() => navigate(`/view/${sessionId}`)}>
            {session?.name || "会话详情"}
          </a>
        </Breadcrumb.Item>
        <Breadcrumb.Item>工具管理</Breadcrumb.Item>
      </Breadcrumb>

      {/* Header */}
      <div
        style={{
          marginBottom: 16,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={handleGoBack}>
            返回
          </Button>
          <Title level={3} style={{ margin: 0 }}>
            工具管理 - {session?.name}
          </Title>
        </Space>
        <Space>
          <Button type="primary" icon={<PlusOutlined />} onClick={handleCreate}>
            新建工具
          </Button>
        </Space>
      </div>

      {/* Tool List */}
      <Card>
        <ToolList
          sessionId={sessionId || ""}
          tools={tools}
          loading={loading}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onTest={handleTest}
          onViewHistory={handleViewHistory}
          onToggleEnabled={handleToggleEnabled}
          onRefresh={handleRefresh}
        />
      </Card>

      {/* Tool Form Modal */}
      <ToolForm
        visible={formVisible}
        tool={editingTool}
        sessionId={sessionId || ""}
        fields={fields}
        onSubmit={handleFormSubmit}
        onCancel={() => setFormVisible(false)}
        loading={formLoading}
      />

      {/* Tool Test Modal */}
      <ToolTest
        visible={testVisible}
        tool={selectedTool}
        onClose={() => setTestVisible(false)}
      />

      {/* Tool History Modal */}
      <ToolHistory
        visible={historyVisible}
        tool={selectedTool}
        onClose={() => setHistoryVisible(false)}
      />
    </Content>
  );
};

export default ToolManagementPage;
