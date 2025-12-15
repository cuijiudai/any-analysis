import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Table,
  Card,
  Button,
  Space,
  Tooltip,
  message,
  Typography,
  Tag,
  Dropdown,
  Checkbox,
  InputNumber,
  Modal,
  Input,
} from "antd";
import {
  DownloadOutlined,
  ReloadOutlined,
  SettingOutlined,
  BarChartOutlined,
  SaveOutlined,
} from "@ant-design/icons";
import type { ColumnsType, TableProps } from "antd/es/table";
import { Resizable } from "react-resizable";
import "react-resizable/css/styles.css";
import api from "../../services/api";

const { Text, Title } = Typography;

// 可调整大小的列头组件
const ResizableTitle = (props: any) => {
  const { onResize, width, ...restProps } = props;

  if (!width) {
    return <th {...restProps} />;
  }

  return (
    <Resizable
      width={width}
      height={0}
      handle={
        <span
          className="react-resizable-handle"
          onClick={(e) => {
            e.stopPropagation();
          }}
        />
      }
      onResize={onResize}
      draggableOpts={{ enableUserSelectHack: false }}
    >
      <th {...restProps} />
    </Resizable>
  );
};

export interface FieldAnnotation {
  id: string;
  sessionId: string;
  fieldName: string;
  fieldType: string;
  label: string;
  description?: string;
  displayOrder?: number;
  isVisible?: boolean;
  createdAt: string;
}

export interface FieldInfo {
  name: string;
  label: string;
  type: string;
  suggestedLabel: string;
  sampleValues: any[];
  annotation?: FieldAnnotation;
}

export interface FilterCondition {
  field: string;
  operator:
    | "eq"
    | "ne"
    | "gt"
    | "lt"
    | "gte"
    | "lte"
    | "in"
    | "like"
    | "between"
    | "is_null"
    | "is_not_null";
  value?: any;
  values?: any[];
}

export interface SortCondition {
  field: string;
  direction: "ASC" | "DESC";
}

export interface DataTableProps {
  sessionId: string;
  height?: number;
  showToolbar?: boolean;
  showPagination?: boolean;
  defaultPageSize?: number;
  filters?: FilterCondition[];
  onRowSelect?: (selectedRows: any[]) => void;
  onDataChange?: (data: any[], total?: number) => void;
  onFiltersChange?: (filters: FilterCondition[]) => void;
  onSortsChange?: (sorts: SortCondition[]) => void;
  onCreateChart?: () => void;
  totalCount?: number;
  onViewsChange?: () => void;
  // 视图配置
  initialVisibleColumns?: string[];
  initialColumnOrder?: string[];
  initialColumnWidths?: Record<string, number>;
  initialSorts?: SortCondition[];
  initialPageSize?: number;
}

export const DataTable: React.FC<DataTableProps> = ({
  sessionId,
  height = 600,
  showToolbar = true,
  showPagination = true,
  defaultPageSize = 20,
  filters: externalFilters = [],
  onRowSelect,
  onDataChange,
  onFiltersChange,
  onSortsChange,
  onCreateChart,
  totalCount,
  onViewsChange,
  initialVisibleColumns,
  initialColumnOrder,
  initialColumnWidths,
  initialSorts,
  initialPageSize,
}) => {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any[]>([]);
  const [fields, setFields] = useState<FieldInfo[]>([]);
  const [total, setTotal] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [sorts, setSorts] = useState<SortCondition[]>([]);

  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  // 列显示/隐藏状态
  const [visibleColumns, setVisibleColumns] = useState<string[]>([]);

  // 列顺序状态
  const [columnOrder, setColumnOrder] = useState<string[]>([]);

  // 列宽状态
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});

  // 保存视图相关状态
  const [saveViewModalVisible, setSaveViewModalVisible] = useState(false);
  const [viewName, setViewName] = useState("");
  const [savingView, setSavingView] = useState(false);

  // 使用外部传入的筛选条件
  const allFilters = useMemo(() => {
    return externalFilters;
  }, [externalFilters]);

  // 应用初始视图配置
  useEffect(() => {
    if (initialVisibleColumns && initialVisibleColumns.length > 0) {
      setVisibleColumns(initialVisibleColumns);
    }
  }, [initialVisibleColumns]);

  useEffect(() => {
    if (initialColumnOrder && initialColumnOrder.length > 0) {
      setColumnOrder(initialColumnOrder);
    }
  }, [initialColumnOrder]);

  useEffect(() => {
    if (initialColumnWidths && Object.keys(initialColumnWidths).length > 0) {
      setColumnWidths(initialColumnWidths);
    }
  }, [initialColumnWidths]);

  useEffect(() => {
    if (initialSorts && initialSorts.length > 0) {
      setSorts(initialSorts);
    }
  }, [initialSorts]);

  useEffect(() => {
    if (initialPageSize && initialPageSize > 0) {
      setPageSize(initialPageSize);
      // 重置到第一页，避免页码超出范围
      setCurrentPage(1);
    }
  }, [initialPageSize]);

  // 加载数据
  const loadData = useCallback(async () => {
    if (!sessionId) return;

    setLoading(true);
    try {
      const response = await api.post("/data-analysis/query", {
        sessionId,
        page: currentPage,
        pageSize,
        filters: allFilters.length > 0 ? allFilters : undefined,
        sorts: sorts.length > 0 ? sorts : undefined,
      });

      if (response.data.success) {
        // 确保 data 始终是数组
        const responseData = response.data.data || [];
        const dataArray = Array.isArray(responseData) ? responseData : [];

        setData(dataArray);
        const loadedFields = response.data.fields || [];
        setFields(loadedFields);
        setTotal(response.data.total || 0);

        // 初始化列显示状态（如果还没有初始化）
        if (visibleColumns.length === 0 && loadedFields.length > 0) {
          // 排序逻辑：
          // 1. 先按 isVisible 排序，可见的（true）排在前面
          // 2. 再按 displayOrder 排序，数字越小越靠前
          const sortedFields = [...loadedFields].sort(
            (a: FieldInfo, b: FieldInfo) => {
              const visibleA = a.annotation?.isVisible !== false;
              const visibleB = b.annotation?.isVisible !== false;

              // 先按可见性排序
              if (visibleA !== visibleB) {
                return visibleB ? 1 : -1; // true 排在前面
              }

              // 可见性相同，按 displayOrder 排序
              const orderA = a.annotation?.displayOrder ?? 999;
              const orderB = b.annotation?.displayOrder ?? 999;
              return orderA - orderB;
            }
          );

          const fieldNames = sortedFields.map((f: FieldInfo) => f.name);

          // 根据字段标注的 isVisible 设置可见列
          const visibleFieldNames = sortedFields
            .filter((f: FieldInfo) => f.annotation?.isVisible !== false)
            .map((f: FieldInfo) => f.name);

          setColumnOrder(fieldNames);
          setVisibleColumns(visibleFieldNames);
        }

        // 通知父组件数据变化，传递当前页数据和总数
        onDataChange?.(dataArray, response.data.total || 0);
      } else {
        message.error("加载数据失败");
      }
    } catch (error) {
      console.error("加载数据失败:", error);
      message.error("加载数据失败");
    } finally {
      setLoading(false);
    }
  }, [sessionId, currentPage, pageSize, allFilters, sorts, onDataChange]);

  // 初始加载
  useEffect(() => {
    loadData();
  }, [loadData]);

  // 处理表格变化（分页、排序、筛选）
  const handleTableChange: TableProps<any>["onChange"] = (
    pagination,
    _tableFilters,
    sorter
  ) => {
    // 处理分页
    if (pagination) {
      setCurrentPage(pagination.current || 1);
      setPageSize(pagination.pageSize || defaultPageSize);
    }

    // 处理排序
    const newSorts: SortCondition[] = [];
    if (sorter && !Array.isArray(sorter)) {
      if (sorter.field && sorter.order) {
        newSorts.push({
          field: String(sorter.field),
          direction: sorter.order === "ascend" ? "ASC" : "DESC",
        });
      }
    }
    setSorts(newSorts);
    // 通知父组件排序变化
    if (onSortsChange) {
      onSortsChange(newSorts);
    }
  };

  // 清除所有筛选
  const clearAllFilters = () => {
    onFiltersChange?.([]);
    setCurrentPage(1);
  };

  // 导出数据
  const exportData = async () => {
    try {
      setLoading(true);
      const response = await api.post("/data-analysis/export", {
        sessionId,
        filters: allFilters.length > 0 ? allFilters : undefined,
        sorts: sorts.length > 0 ? sorts : undefined,
      });

      if (response.data.success) {
        // 创建CSV内容，使用当前表格显示的列顺序和可见性
        const csvContent = generateCSV(
          response.data.data,
          response.data.fields,
          visibleColumns,
          columnOrder
        );

        // 下载文件
        const blob = new Blob([csvContent], {
          type: "text/csv;charset=utf-8;",
        });
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.setAttribute("href", url);
        link.setAttribute(
          "download",
          `data_export_${new Date().getTime()}.csv`
        );
        link.style.visibility = "hidden";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        message.success("数据导出成功");
      }
    } catch (error) {
      console.error("导出数据失败:", error);
      message.error("导出数据失败");
    } finally {
      setLoading(false);
    }
  };

  // 生成CSV内容
  const generateCSV = (
    data: any[],
    fields: FieldInfo[],
    visibleColumns: string[],
    columnOrder: string[]
  ): string => {
    // 按照当前表格显示的列顺序和可见性过滤字段
    const orderedVisibleFields = columnOrder
      .map((name) => fields.find((f) => f.name === name))
      .filter(
        (f): f is FieldInfo =>
          f !== undefined && visibleColumns.includes(f.name)
      );

    // 生成表头（使用字段的标签）
    const headers = orderedVisibleFields.map((field) => field.label).join(",");

    // 生成数据行
    const rows = data.map((row) =>
      orderedVisibleFields
        .map((field) => {
          const value = row[field.name];
          // 处理包含逗号或引号的值
          if (
            typeof value === "string" &&
            (value.includes(",") || value.includes('"'))
          ) {
            return `"${value.replace(/"/g, '""')}"`;
          }
          return value || "";
        })
        .join(",")
    );

    return [headers, ...rows].join("\n");
  };

  // 保存视图
  const handleSaveView = async () => {
    if (!viewName.trim()) {
      message.warning("请输入视图名称");
      return;
    }

    setSavingView(true);
    try {
      const response = await api.post("/data-analysis/view/save", {
        sessionId,
        name: viewName.trim(),
        filters: allFilters,
        sorts,
        visibleColumns,
        columnOrder,
        columnWidths,
        pageSize,
      });

      if (response.data.success) {
        message.success("视图保存成功");
        setSaveViewModalVisible(false);
        setViewName("");

        // 通知父组件刷新视图列表
        onViewsChange?.();
      }
    } catch (error) {
      console.error("保存视图失败:", error);
      message.error("保存视图失败");
    } finally {
      setSavingView(false);
    }
  };

  // 处理列宽调整
  const handleResize =
    (fieldName: string) =>
    (e: any, { size }: any) => {
      setColumnWidths((prev) => ({
        ...prev,
        [fieldName]: size.width,
      }));
    };

  // 构建表格列（根据列顺序和可见性）
  const columns: ColumnsType<any> = useMemo(() => {
    // 按照 columnOrder 排序字段
    const orderedFields = columnOrder
      .map((name) => fields.find((f) => f.name === name))
      .filter((f): f is FieldInfo => f !== undefined);

    // 只显示可见的列
    return orderedFields
      .filter((field) => visibleColumns.includes(field.name))
      .map((field: FieldInfo) => ({
        title: field.label,
        dataIndex: field.name,
        key: field.name,
        width: columnWidths[field.name] || 150,
        sorter: true,
        ellipsis: {
          showTitle: false,
        },
        onHeaderCell: (column: any) => ({
          width: column.width,
          onResize: handleResize(field.name),
        }),
        render: (value: any) => (
          <Tooltip placement="topLeft" title={value}>
            {formatCellValue(value, field.type)}
          </Tooltip>
        ),
      }));
  }, [fields, columnOrder, visibleColumns, columnWidths]);

  // 格式化单元格值
  const formatCellValue = (value: any, type: string): React.ReactNode => {
    if (value === null || value === undefined) {
      return <Text type="secondary">-</Text>;
    }

    switch (type) {
      case "date":
      case "datetime":
        return new Date(value).toLocaleString();
      case "boolean":
        return value ? "是" : "否";
      case "url":
        return (
          <a href={value} target="_blank" rel="noopener noreferrer">
            {value}
          </a>
        );
      case "email":
        return <a href={`mailto:${value}`}>{value}</a>;
      default:
        return String(value);
    }
  };

  // 行选择配置
  const rowSelection = onRowSelect
    ? {
        selectedRowKeys,
        onChange: (newSelectedRowKeys: React.Key[], newSelectedRows: any[]) => {
          setSelectedRowKeys(newSelectedRowKeys);
          onRowSelect(newSelectedRows);
        },
      }
    : undefined;

  return (
    <Card>
      {showToolbar && (
        <div
          style={{
            marginBottom: 16,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Space>
            <Title level={5} style={{ margin: 0 }}>
              数据表格
            </Title>

            {allFilters.length > 0 && (
              <Tag color="blue">{allFilters.length} 个筛选条件</Tag>
            )}
            {selectedRowKeys.length > 0 && (
              <Tag color="green">已选择 {selectedRowKeys.length} 行</Tag>
            )}

            {onCreateChart && (
              <Button
                type="primary"
                icon={<BarChartOutlined />}
                onClick={onCreateChart}
              >
                创建图表
                {totalCount !== undefined &&
                  totalCount > 0 &&
                  ` (${totalCount}条数据)`}
              </Button>
            )}

            <Button
              icon={<SaveOutlined />}
              onClick={() => setSaveViewModalVisible(true)}
            >
              保存视图
            </Button>
          </Space>

          <Space>
            {allFilters.length > 0 && (
              <Button onClick={clearAllFilters}>清除筛选</Button>
            )}
            <Button
              icon={<ReloadOutlined />}
              onClick={loadData}
              loading={loading}
            >
              刷新
            </Button>
            <Button
              icon={<DownloadOutlined />}
              onClick={exportData}
              loading={loading}
            >
              导出CSV
            </Button>
            <Dropdown
              menu={{
                items: [
                  {
                    key: "columns",
                    type: "group",
                    label: "显示/隐藏列",
                    children: [
                      {
                        key: "column-settings",
                        label: (
                          <div
                            style={{
                              padding: "8px 12px",
                              maxHeight: 300,
                              overflowY: "auto",
                              minWidth: 250,
                            }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Checkbox
                              checked={visibleColumns.length === fields.length}
                              indeterminate={
                                visibleColumns.length > 0 &&
                                visibleColumns.length < fields.length
                              }
                              onChange={(e) => {
                                e.stopPropagation();
                                if (e.target.checked) {
                                  setVisibleColumns(fields.map((f) => f.name));
                                } else {
                                  setVisibleColumns([]);
                                }
                              }}
                              onClick={(e) => e.stopPropagation()}
                              style={{ marginBottom: 8, fontWeight: "bold" }}
                            >
                              全选/取消全选
                            </Checkbox>
                            {columnOrder.map((fieldName, index) => {
                              const field = fields.find(
                                (f) => f.name === fieldName
                              );
                              if (!field) return null;
                              return (
                                <div
                                  key={field.name}
                                  style={{
                                    marginBottom: 4,
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "8px",
                                    padding: "4px 0",
                                  }}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <InputNumber
                                    min={1}
                                    max={columnOrder.length}
                                    value={index + 1}
                                    onChange={(value) => {
                                      if (value === null) return;
                                      const newPosition = value - 1;
                                      if (
                                        newPosition >= 0 &&
                                        newPosition < columnOrder.length &&
                                        newPosition !== index
                                      ) {
                                        const newOrder = [...columnOrder];
                                        const [removed] = newOrder.splice(
                                          index,
                                          1
                                        );
                                        newOrder.splice(
                                          newPosition,
                                          0,
                                          removed
                                        );
                                        setColumnOrder(newOrder);
                                      }
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    size="small"
                                    style={{ width: "50px" }}
                                    title="输入序号调整顺序"
                                    controls={false}
                                  />
                                  <Checkbox
                                    checked={visibleColumns.includes(
                                      field.name
                                    )}
                                    onChange={(e) => {
                                      e.stopPropagation();
                                      if (e.target.checked) {
                                        setVisibleColumns([
                                          ...visibleColumns,
                                          field.name,
                                        ]);
                                      } else {
                                        setVisibleColumns(
                                          visibleColumns.filter(
                                            (name) => name !== field.name
                                          )
                                        );
                                      }
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    style={{ flex: 1 }}
                                  >
                                    {field.label}
                                  </Checkbox>
                                </div>
                              );
                            })}
                          </div>
                        ),
                      },
                    ],
                  },
                  { type: "divider" },
                  {
                    key: "reset",
                    label: "重置为标注设置",
                    onClick: () => {
                      const sortedFields = [...fields].sort(
                        (a: FieldInfo, b: FieldInfo) => {
                          const visibleA = a.annotation?.isVisible !== false;
                          const visibleB = b.annotation?.isVisible !== false;

                          if (visibleA !== visibleB) {
                            return visibleB ? 1 : -1;
                          }

                          const orderA = a.annotation?.displayOrder ?? 999;
                          const orderB = b.annotation?.displayOrder ?? 999;
                          return orderA - orderB;
                        }
                      );

                      const fieldNames = sortedFields.map(
                        (f: FieldInfo) => f.name
                      );
                      const visibleFieldNames = sortedFields
                        .filter(
                          (f: FieldInfo) => f.annotation?.isVisible !== false
                        )
                        .map((f: FieldInfo) => f.name);

                      setColumnOrder(fieldNames);
                      setVisibleColumns(visibleFieldNames);
                      message.success("已重置为标注设置");
                    },
                  },
                ],
              }}
              trigger={["click"]}
            >
              <Button icon={<SettingOutlined />}>
                列设置 ({visibleColumns.length}/{fields.length})
              </Button>
            </Dropdown>
          </Space>
        </div>
      )}

      <Table
        columns={columns}
        dataSource={Array.isArray(data) ? data : []}
        rowKey={(record, index) => record?.id || index}
        loading={loading}
        rowSelection={rowSelection}
        onChange={handleTableChange}
        components={{
          header: {
            cell: ResizableTitle,
          },
        }}
        pagination={
          showPagination
            ? {
                current: currentPage,
                pageSize: pageSize,
                total: total,
                showSizeChanger: true,
                showQuickJumper: true,
                showTotal: (total, range) =>
                  `第 ${range[0]}-${range[1]} 条，共 ${total} 条`,
                pageSizeOptions: ["10", "20", "50", "100"],
              }
            : false
        }
        scroll={{
          y: height - (showToolbar ? 120 : 60),
          x: "max-content",
        }}
        size="small"
      />

      {/* 保存视图弹窗 */}
      <Modal
        title="保存视图"
        open={saveViewModalVisible}
        onOk={handleSaveView}
        onCancel={() => {
          setSaveViewModalVisible(false);
          setViewName("");
        }}
        confirmLoading={savingView}
        okText="保存"
        cancelText="取消"
      >
        <div style={{ marginBottom: 16 }}>
          <Text type="secondary">
            保存当前的筛选条件、列设置、列排序和列宽度配置
          </Text>
        </div>
        <Input
          placeholder="请输入视图名称"
          value={viewName}
          onChange={(e) => setViewName(e.target.value)}
          onPressEnter={handleSaveView}
          maxLength={50}
        />
        {allFilters.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              将保存 {allFilters.length} 个筛选条件
            </Text>
          </div>
        )}
      </Modal>
    </Card>
  );
};
