import React from "react";
import {
  Table,
  Button,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
  Empty,
  Popconfirm,
  message,
} from "antd";
import {
  EditOutlined,
  DeleteOutlined,
  PlayCircleOutlined,
  HistoryOutlined,
  CopyOutlined,
  ReloadOutlined,
  ApiOutlined,
  CodeOutlined,
} from "@ant-design/icons";
import type { ColumnsType } from "antd/es/table";
import { Tool } from "../../types";

const { Text, Paragraph } = Typography;

export interface ToolListProps {
  sessionId: string;
  tools: Tool[];
  loading: boolean;
  onEdit: (tool: Tool) => void;
  onDelete: (tool: Tool) => void;
  onTest: (tool: Tool) => void;
  onViewHistory: (tool: Tool) => void;
  onToggleEnabled: (tool: Tool, enabled: boolean) => void;
  onRefresh: () => void;
}

export const ToolList: React.FC<ToolListProps> = ({
  sessionId,
  tools,
  loading,
  onEdit,
  onDelete,
  onTest,
  onViewHistory,
  onToggleEnabled,
  onRefresh,
}) => {
  // 生成完整的端点 URL
  const getEndpointUrl = (tool: Tool): string => {
    return `/api/tool/${sessionId}/${tool.id}`;
  };

  // 复制端点路径到剪贴板
  const handleCopyEndpoint = async (tool: Tool) => {
    try {
      const fullUrl = `${window.location.origin}${getEndpointUrl(tool)}`;
      await navigator.clipboard.writeText(fullUrl);
      message.success("端点 URL 已复制到剪贴板");
    } catch (error) {
      message.error("复制失败");
    }
  };

  // 生成 curl 命令
  const generateCurlCommand = (tool: Tool): string => {
    const fullUrl = `${window.location.origin}${getEndpointUrl(tool)}`;
    const params: Record<string, string> = {};

    // 为每个参数生成示例值
    tool.parameters?.forEach((param) => {
      if (param.isRequired) {
        // 根据参数类型生成示例值
        switch (param.type) {
          case "number":
            params[param.name] = param.defaultValue || "0";
            break;
          case "boolean":
            params[param.name] = param.defaultValue || "true";
            break;
          case "date":
            params[param.name] =
              param.defaultValue || new Date().toISOString().split("T")[0];
            break;
          case "array":
            params[param.name] = param.defaultValue || "[]";
            break;
          default:
            params[param.name] = param.defaultValue || `<${param.name}>`;
        }
      } else if (param.defaultValue) {
        params[param.name] = param.defaultValue;
      }
    });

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
  const handleCopyCurl = async (tool: Tool) => {
    try {
      const curlCommand = generateCurlCommand(tool);
      await navigator.clipboard.writeText(curlCommand);
      message.success("Curl 命令已复制，可直接导入 Postman");
    } catch (error) {
      message.error("复制失败");
    }
  };

  // 格式化时间显示
  const formatDateTime = (dateString: string | null | undefined): string => {
    if (!dateString) {
      return "-";
    }
    try {
      const date = new Date(dateString);
      return date.toLocaleString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return "-";
    }
  };

  // 表格列配置
  const columns: ColumnsType<Tool> = [
    {
      title: "工具名称",
      dataIndex: "name",
      key: "name",
      width: 180,
      ellipsis: true,
      render: (name: string, record: Tool) => (
        <Space direction="vertical" size={0}>
          <Text strong style={{ fontSize: 14 }}>
            <ApiOutlined style={{ marginRight: 8, color: "#1890ff" }} />
            {name}
          </Text>
          {record.description && (
            <Paragraph
              type="secondary"
              ellipsis={{ rows: 1, tooltip: record.description }}
              style={{ marginBottom: 0, fontSize: 12 }}
            >
              {record.description}
            </Paragraph>
          )}
        </Space>
      ),
    },
    {
      title: "端点路径",
      key: "endpointPath",
      width: 280,
      ellipsis: true,
      render: (_: any, record: Tool) => {
        const endpointUrl = getEndpointUrl(record);
        return (
          <Space>
            <Text
              code
              style={{ fontSize: 12 }}
              ellipsis={{ tooltip: endpointUrl }}
            >
              {endpointUrl}
            </Text>
            <Tooltip title="复制完整 URL">
              <Button
                type="text"
                size="small"
                icon={<CopyOutlined />}
                onClick={() => handleCopyEndpoint(record)}
              />
            </Tooltip>
          </Space>
        );
      },
    },
    {
      title: "参数数量",
      dataIndex: "parameters",
      key: "parametersCount",
      width: 100,
      align: "center",
      render: (parameters: Tool["parameters"]) => (
        <Tag color="blue">{parameters?.length || 0} 个参数</Tag>
      ),
    },
    {
      title: "启用状态",
      dataIndex: "isEnabled",
      key: "isEnabled",
      width: 100,
      align: "center",
      render: (isEnabled: boolean, record: Tool) => (
        <Switch
          checked={isEnabled}
          onChange={(checked) => onToggleEnabled(record, checked)}
          checkedChildren="启用"
          unCheckedChildren="禁用"
        />
      ),
    },
    {
      title: "最后调用时间",
      dataIndex: "lastInvokedAt",
      key: "lastInvokedAt",
      width: 180,
      render: (lastInvokedAt: string | null | undefined) => (
        <Text type="secondary" style={{ fontSize: 12 }}>
          {formatDateTime(lastInvokedAt)}
        </Text>
      ),
    },
    {
      title: "操作",
      key: "actions",
      width: 240,
      fixed: "right",
      render: (_: any, record: Tool) => (
        <Space size="small">
          <Tooltip title="编辑">
            <Button
              type="text"
              size="small"
              icon={<EditOutlined />}
              onClick={() => onEdit(record)}
            />
          </Tooltip>
          <Tooltip title="测试">
            <Button
              type="text"
              size="small"
              icon={<PlayCircleOutlined />}
              onClick={() => onTest(record)}
            />
          </Tooltip>
          <Tooltip title="复制 Curl">
            <Button
              type="text"
              size="small"
              icon={<CodeOutlined />}
              onClick={() => handleCopyCurl(record)}
            />
          </Tooltip>
          <Tooltip title="调用历史">
            <Button
              type="text"
              size="small"
              icon={<HistoryOutlined />}
              onClick={() => onViewHistory(record)}
            />
          </Tooltip>
          <Popconfirm
            title="确认删除"
            description={`确定要删除工具 "${record.name}" 吗？此操作将同时删除所有调用历史记录。`}
            onConfirm={() => onDelete(record)}
            okText="删除"
            cancelText="取消"
            okButtonProps={{ danger: true }}
          >
            <Tooltip title="删除">
              <Button
                type="text"
                size="small"
                danger
                icon={<DeleteOutlined />}
              />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  // 空状态渲染
  const emptyContent = (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description="暂无工具"
      style={{ padding: "40px 0" }}
    >
      <Text type="secondary">
        点击上方"创建工具"按钮来创建您的第一个 API 工具
      </Text>
    </Empty>
  );

  return (
    <div className="tool-list">
      <div
        style={{
          marginBottom: 16,
          display: "flex",
          justifyContent: "flex-end",
        }}
      >
        <Button icon={<ReloadOutlined />} onClick={onRefresh} loading={loading}>
          刷新
        </Button>
      </div>
      <Table<Tool>
        columns={columns}
        dataSource={tools}
        rowKey="id"
        loading={loading}
        pagination={{
          showSizeChanger: true,
          showQuickJumper: true,
          showTotal: (total) => `共 ${total} 个工具`,
          defaultPageSize: 10,
          pageSizeOptions: ["10", "20", "50"],
        }}
        locale={{
          emptyText: emptyContent,
        }}
        scroll={{ x: 1000 }}
        size="middle"
      />
    </div>
  );
};

export default ToolList;
