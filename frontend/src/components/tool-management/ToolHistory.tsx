import React, { useState, useEffect, useCallback } from "react";
import {
  Modal,
  Table,
  Tag,
  Typography,
  Space,
  Empty,
  Tooltip,
  Button,
} from "antd";
import {
  HistoryOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import type { ColumnsType, TablePaginationConfig } from "antd/es/table";
import { Tool, ToolInvocation, PaginatedResult } from "../../types";
import { getInvocationHistory } from "../../services/api";
import dayjs from "dayjs";

const { Text } = Typography;

// 组件 Props
export interface ToolHistoryProps {
  visible: boolean;
  tool: Tool | null;
  onClose: () => void;
}

export const ToolHistory: React.FC<ToolHistoryProps> = ({
  visible,
  tool,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<ToolInvocation[]>([]);
  const [pagination, setPagination] = useState<TablePaginationConfig>({
    current: 1,
    pageSize: 10,
    total: 0,
    showSizeChanger: true,
    showQuickJumper: true,
    pageSizeOptions: ["10", "20", "50"],
    showTotal: (total) => `共 ${total} 条记录`,
  });

  // 加载调用历史数据
  const loadHistory = useCallback(
    async (page: number = 1, pageSize: number = 10) => {
      if (!tool) return;

      try {
        setLoading(true);
        const response = await getInvocationHistory(tool.id, page, pageSize);
        const result = response.data.data as PaginatedResult<ToolInvocation>;

        setData(result.data);
        setPagination((prev) => ({
          ...prev,
          current: result.page,
          pageSize: result.pageSize,
          total: result.total,
        }));
      } catch (err: any) {
        console.error("加载调用历史失败:", err);
        setData([]);
      } finally {
        setLoading(false);
      }
    },
    [tool]
  );

  // 当弹窗打开时加载数据
  useEffect(() => {
    if (visible && tool) {
      loadHistory(1, pagination.pageSize as number);
    }
  }, [visible, tool]);

  // 处理分页变化
  const handleTableChange = (newPagination: TablePaginationConfig) => {
    loadHistory(newPagination.current || 1, newPagination.pageSize || 10);
  };

  // 刷新数据
  const handleRefresh = () => {
    loadHistory(pagination.current || 1, pagination.pageSize as number);
  };

  // 关闭弹窗
  const handleClose = () => {
    setData([]);
    setPagination((prev) => ({
      ...prev,
      current: 1,
      total: 0,
    }));
    onClose();
  };

  // 格式化日期时间
  const formatDateTime = (dateStr: string) => {
    return dayjs(dateStr).format("YYYY-MM-DD HH:mm:ss");
  };

  // 渲染 JSON 参数
  const renderInputParams = (params: Record<string, any>) => {
    if (!params || Object.keys(params).length === 0) {
      return <Text type="secondary">无参数</Text>;
    }

    const jsonStr = JSON.stringify(params, null, 2);
    const shortStr =
      JSON.stringify(params).length > 50
        ? JSON.stringify(params).substring(0, 50) + "..."
        : JSON.stringify(params);

    return (
      <Tooltip
        title={
          <pre
            style={{
              margin: 0,
              maxHeight: 300,
              overflow: "auto",
              fontSize: 12,
            }}
          >
            {jsonStr}
          </pre>
        }
        overlayStyle={{ maxWidth: 500 }}
      >
        <Text
          code
          style={{ cursor: "pointer", fontSize: 12 }}
          ellipsis={{ tooltip: false }}
        >
          {shortStr}
        </Text>
      </Tooltip>
    );
  };

  // 表格列配置
  const columns: ColumnsType<ToolInvocation> = [
    {
      title: "调用时间",
      dataIndex: "invokedAt",
      key: "invokedAt",
      width: 180,
      render: (value: string) => (
        <Text style={{ fontSize: 13 }}>{formatDateTime(value)}</Text>
      ),
    },
    {
      title: "输入参数",
      dataIndex: "inputParams",
      key: "inputParams",
      width: 200,
      render: (value: Record<string, any>) => renderInputParams(value),
    },
    {
      title: "状态",
      dataIndex: "status",
      key: "status",
      width: 100,
      align: "center",
      render: (status: "success" | "failed") => {
        if (status === "success") {
          return (
            <Tag icon={<CheckCircleOutlined />} color="success">
              成功
            </Tag>
          );
        }
        return (
          <Tag icon={<CloseCircleOutlined />} color="error">
            失败
          </Tag>
        );
      },
    },
    {
      title: "返回数据数量",
      dataIndex: "resultCount",
      key: "resultCount",
      width: 120,
      align: "center",
      render: (value: number | null) => {
        if (value === null || value === undefined) {
          return <Text type="secondary">-</Text>;
        }
        return <Text strong>{value}</Text>;
      },
    },
    {
      title: "执行时间",
      dataIndex: "executionTimeMs",
      key: "executionTimeMs",
      width: 120,
      align: "center",
      render: (value: number | null) => {
        if (value === null || value === undefined) {
          return <Text type="secondary">-</Text>;
        }
        return (
          <Text>
            {value} <Text type="secondary">ms</Text>
          </Text>
        );
      },
    },
    {
      title: "错误信息",
      dataIndex: "errorMessage",
      key: "errorMessage",
      width: 200,
      ellipsis: true,
      render: (value: string | null) => {
        if (!value) {
          return <Text type="secondary">-</Text>;
        }
        return (
          <Tooltip title={value}>
            <Text type="danger" ellipsis style={{ maxWidth: 180 }}>
              {value}
            </Text>
          </Tooltip>
        );
      },
    },
  ];

  return (
    <Modal
      title={
        <Space>
          <HistoryOutlined />
          调用历史 - {tool?.name}
        </Space>
      }
      open={visible}
      onCancel={handleClose}
      width={1000}
      footer={[
        <Button key="refresh" icon={<ReloadOutlined />} onClick={handleRefresh}>
          刷新
        </Button>,
        <Button key="close" type="primary" onClick={handleClose}>
          关闭
        </Button>,
      ]}
      destroyOnClose
    >
      {data.length === 0 && !loading ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="暂无调用记录"
        />
      ) : (
        <Table
          columns={columns}
          dataSource={data}
          rowKey="id"
          loading={loading}
          pagination={pagination}
          onChange={handleTableChange}
          size="middle"
          scroll={{ x: 900 }}
        />
      )}
    </Modal>
  );
};

export default ToolHistory;
