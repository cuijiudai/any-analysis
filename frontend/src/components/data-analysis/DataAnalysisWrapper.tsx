import React, { useState, useEffect, useCallback } from "react";
import {
  Card,
  Typography,
  Badge,
  Space,
  Button,
  Tabs,
  message,
  Modal,
} from "antd";
import {
  TableOutlined,
  SettingOutlined,
  BarChartOutlined,
  FullscreenOutlined,
  FullscreenExitOutlined,
  ApiOutlined,
} from "@ant-design/icons";
import { DataTable, FilterCondition, SortCondition } from "./DataTable";
import { DataView } from "../../types/data-view";
import { ChartContainer, ChartData, ChartConfig } from "./ChartContainer";
import { ChartConfigModal } from "./ChartConfigModal";
import { ChartManagement } from "./ChartManagement";
import { DataFilterPanel } from "./DataFilterPanel";
import { FieldInfo, Tool } from "../../types";
import { ToolList, ToolForm, ToolTest, ToolHistory } from "../tool-management";
import api, {
  CreateToolRequest,
  UpdateToolRequest,
  createTool,
  getToolsBySession,
  updateTool,
  deleteTool,
  setToolEnabled,
} from "../../services/api";

const { Title, Text } = Typography;

interface SavedChart {
  id: string;
  sessionId: string;
  name: string;
  chartType: "line" | "bar" | "pie" | "scatter";
  xAxis: string;
  yAxis: string;
  aggregation?: string;
  title?: string;
  createdAt: string;
  updatedAt: string;
}

interface DataAnalysisWrapperProps {
  sessionId: string;
  onBack?: () => void;
  onSettings?: () => void;
}

export const DataAnalysisWrapper: React.FC<DataAnalysisWrapperProps> = ({
  sessionId,
  onSettings,
}) => {
  const [activeTab, setActiveTab] = useState<string>("table");
  const [chartViewVisible, setChartViewVisible] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [chartConfigVisible, setChartConfigVisible] = useState(false);
  const [fields, setFields] = useState<FieldInfo[]>([]);
  const [currentChart, setCurrentChart] = useState<ChartData | null>(null);
  const [currentChartConfig, setCurrentChartConfig] =
    useState<ChartConfig | null>(null);
  const [filteredData, setFilteredData] = useState<any[]>([]);
  const [totalFilteredCount, setTotalFilteredCount] = useState(0);
  const [filters, setFilters] = useState<FilterCondition[]>([]);
  const [tableLoading, setTableLoading] = useState(false);

  const [chartLoading, setChartLoading] = useState(false);

  const [editingChart, setEditingChart] = useState<SavedChart | null>(null);
  const [chartListKey, setChartListKey] = useState(0);

  // 视图管理状态
  const [savedViews, setSavedViews] = useState<DataView[]>([]);
  const [visibleColumns, setVisibleColumns] = useState<string[]>([]);
  const [columnOrder, setColumnOrder] = useState<string[]>([]);
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});
  const [sorts, setSorts] = useState<SortCondition[]>([]);
  const [viewPageSize, setViewPageSize] = useState<number | undefined>();

  // 工具管理状态
  const [tools, setTools] = useState<Tool[]>([]);
  const [toolsLoading, setToolsLoading] = useState(false);
  const [toolFormVisible, setToolFormVisible] = useState(false);
  const [toolTestVisible, setToolTestVisible] = useState(false);
  const [toolHistoryVisible, setToolHistoryVisible] = useState(false);
  const [editingTool, setEditingTool] = useState<Tool | null>(null);
  const [selectedTool, setSelectedTool] = useState<Tool | null>(null);
  const [toolFormLoading, setToolFormLoading] = useState(false);

  // 工具字段信息（用于参数映射）
  const [toolFields, setToolFields] = useState<
    Array<{ name: string; label: string; type: string }>
  >([]);

  useEffect(() => {
    if (sessionId) {
      loadFields();
      loadSavedCharts();
      loadSavedViews();
      loadTools();
    }
  }, [sessionId]);

  // 加载工具列表
  const loadTools = useCallback(async () => {
    if (!sessionId) return;
    setToolsLoading(true);
    try {
      const response = await getToolsBySession(sessionId);
      if (response.data.success) {
        setTools(response.data.data);
      }
    } catch (error: any) {
      console.error("加载工具列表失败:", error);
    } finally {
      setToolsLoading(false);
    }
  }, [sessionId]);

  const loadFields = async () => {
    try {
      // 从字段标注API获取字段信息
      const response = await api.get(`/field-annotation/fields/${sessionId}`);
      if (response.data.success) {
        const fieldsData = response.data.fields || [];
        const formattedFields: FieldInfo[] = fieldsData.map((field: any) => ({
          name: field.name,
          label: field.annotation?.label || field.suggestedLabel || field.name,
          type: field.type,
          suggestedLabel: field.suggestedLabel || field.name,
          sampleValues: field.sampleValues || [],
          annotation: field.annotation,
        }));
        setFields(formattedFields);

        // 同时设置工具字段信息
        const toolFieldsData = formattedFields.map((f) => ({
          name: f.name,
          label: f.label || f.name,
          type: f.type || "string",
        }));
        setToolFields(toolFieldsData);
      } else {
        throw new Error(response.data.error || "获取字段信息失败");
      }
    } catch (error) {
      console.error("Failed to load fields:", error);
      message.error("获取字段信息失败");
      // 如果API失败，使用空数组而不是模拟数据
      setFields([]);
      setToolFields([]);
    }
  };

  const loadSavedCharts = useCallback(async () => {
    try {
      const response = await api.get(`/data-analysis/chart/saved/${sessionId}`);
      if (response.data.success) {
        // Trigger ChartManagement to reload by updating key
        setChartListKey((prev) => prev + 1);
      }
    } catch (error) {
      console.error("Failed to load saved charts:", error);
    }
  }, [sessionId]);

  const loadSavedViews = async () => {
    try {
      const response = await api.get(`/data-analysis/view/list/${sessionId}`);
      if (response.data.success) {
        setSavedViews(response.data.views || []);
      }
    } catch (error) {
      console.error("Failed to load saved views:", error);
    }
  };

  const handleGenerateChart = async (config: ChartConfig) => {
    // 检查是否有筛选条件或数据
    if (totalFilteredCount === 0) {
      message.warning("请先在表格视图中筛选数据，然后再创建图表");
      setActiveTab("table");
      return;
    }

    setChartLoading(true);
    try {
      // 传递筛选条件和排序条件
      const chartConfig = {
        ...config,
        filters: filters.length > 0 ? filters : undefined,
        sorts: sorts.length > 0 ? sorts : undefined,
      };

      const response = await api.post(
        "/data-analysis/chart/generate",
        chartConfig
      );
      if (response.data.success) {
        setCurrentChart(response.data.chartData);
        setCurrentChartConfig(config);
        setChartViewVisible(true);
        message.success(`图表生成成功！基于 ${totalFilteredCount} 条筛选数据`);
      }
    } catch (error) {
      console.error("Failed to generate chart:", error);
      message.error("图表生成失败");
    } finally {
      setChartLoading(false);
    }
  };

  const handleSaveChart = async (config: ChartConfig & { name: string }) => {
    try {
      const response = await api.post("/data-analysis/chart/save", config);
      if (response.data.success) {
        message.success("图表配置已保存");
      }
    } catch (error) {
      console.error("Failed to save chart:", error);
      message.error("保存图表配置失败");
    }
  };

  const handleExportData = async () => {
    try {
      const response = await api.post("/data-analysis/export", {
        sessionId,
        filters: filters.length > 0 ? filters : undefined,
      });
      if (response.data.success) {
        // 创建下载链接
        const dataStr = JSON.stringify(response.data.data, null, 2);
        const dataBlob = new Blob([dataStr], { type: "application/json" });
        const url = URL.createObjectURL(dataBlob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `data_export_${Date.now()}.json`;
        link.click();
        URL.revokeObjectURL(url);
        message.success("数据导出成功");
      }
    } catch (error) {
      console.error("Failed to export data:", error);
      message.error("数据导出失败");
    }
  };

  // 处理数据变化
  const handleDataChange = useCallback((data: any[], total?: number) => {
    setFilteredData(data);
    if (total !== undefined) {
      setTotalFilteredCount(total);
    }
    setTableLoading(false);
  }, []);

  // 应用筛选条件
  const handleApplyFilters = () => {
    setTableLoading(true);
    // DataTable 组件会通过 useEffect 监听 filters 变化并重新加载数据
  };

  // 加载视图
  const handleLoadView = (view: DataView) => {
    // 应用视图中的筛选条件
    if (view.filters) {
      setFilters(view.filters);
    }

    // 应用视图中的排序
    if (view.sorts) {
      setSorts(view.sorts);
    }

    // 应用视图中的列设置
    if (view.visibleColumns) {
      setVisibleColumns(view.visibleColumns);
    }

    if (view.columnOrder) {
      setColumnOrder(view.columnOrder);
    }

    if (view.columnWidths) {
      setColumnWidths(view.columnWidths);
    }

    // 应用视图中的分页设置
    if (view.pageSize) {
      setViewPageSize(view.pageSize);
    }
  };

  // 删除视图后刷新列表
  const handleDeleteView = (viewId: string) => {
    setSavedViews(savedViews.filter((v) => v.id !== viewId));
  };

  // 视图列表更新
  const handleViewsChange = async () => {
    await loadSavedViews();
  };

  // ========== 工具管理处理函数 ==========

  // 刷新工具列表
  const handleRefreshTools = async () => {
    await loadTools();
    message.success("工具列表已刷新");
  };

  // 创建工具
  const handleCreateTool = () => {
    setEditingTool(null);
    setToolFormVisible(true);
  };

  // 编辑工具
  const handleEditTool = (tool: Tool) => {
    setEditingTool(tool);
    setToolFormVisible(true);
  };

  // 删除工具
  const handleDeleteTool = async (tool: Tool) => {
    try {
      await deleteTool(tool.id);
      message.success("工具已删除");
      loadTools();
    } catch (error: any) {
      message.error(`删除失败: ${error.message}`);
    }
  };

  // 测试工具
  const handleTestTool = (tool: Tool) => {
    setSelectedTool(tool);
    setToolTestVisible(true);
  };

  // 查看工具历史
  const handleViewToolHistory = (tool: Tool) => {
    setSelectedTool(tool);
    setToolHistoryVisible(true);
  };

  // 切换工具启用状态
  const handleToggleToolEnabled = async (tool: Tool, enabled: boolean) => {
    try {
      await setToolEnabled(tool.id, enabled);
      message.success(enabled ? "工具已启用" : "工具已禁用");
      loadTools();
    } catch (error: any) {
      message.error(`操作失败: ${error.message}`);
    }
  };

  // 工具表单提交
  const handleToolFormSubmit = async (
    values: CreateToolRequest | UpdateToolRequest
  ) => {
    try {
      setToolFormLoading(true);
      if (editingTool) {
        await updateTool(editingTool.id, values as UpdateToolRequest);
        message.success("工具已更新");
      } else {
        await createTool(values as CreateToolRequest);
        message.success("工具已创建");
      }
      setToolFormVisible(false);
      loadTools();
    } catch (error: any) {
      message.error(
        `保存失败: ${error.response?.data?.message || error.message}`
      );
    } finally {
      setToolFormLoading(false);
    }
  };

  return (
    <div className="data-analysis-wrapper">
      {/* <Card
        style={{
          borderRadius: 12,
          boxShadow: "0 2px 8px rgba(0, 0, 0, 0.06)",
          marginBottom: 16,
        }}
      >
        <div className="analysis-header" style={{ marginBottom: 24 }}>
          <div
            style={{ display: "flex", alignItems: "center", marginBottom: 8 }}
          >
            <Badge
              count="3"
              style={{
                backgroundColor: "#722ed1",
                marginRight: 12,
                fontSize: 12,
                minWidth: 20,
                height: 20,
                lineHeight: "20px",
              }}
            />
            <Title level={3} style={{ margin: 0, color: "#722ed1" }}>
              数据分析
            </Title>
          </div>
          <Text type="secondary" style={{ fontSize: 14, lineHeight: 1.6 }}>
            浏览和分析已标注的数据，支持筛选、排序、导出等功能。
            可以创建图表和进行统计分析。
          </Text>
        </div>

        {onSettings && (
          <div style={{ textAlign: "right" }}>
            <Button icon={<SettingOutlined />} onClick={onSettings}>
              分析设置
            </Button>
          </div>
        )}
      </Card> */}

      {/* 主要内容区域 */}
      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: "table",
            label: (
              <span>
                <TableOutlined />
                <span style={{ marginRight: "5px" }}>表格视图</span>
              </span>
            ),
            children: (
              <>
                {/* 筛选面板 */}
                <DataFilterPanel
                  sessionId={sessionId}
                  fields={fields}
                  filters={filters}
                  onFiltersChange={setFilters}
                  onApplyFilters={handleApplyFilters}
                  loading={tableLoading}
                  savedViews={savedViews}
                  onLoadView={handleLoadView}
                  onDeleteView={handleDeleteView}
                />

                {/* 数据表格 */}
                <DataTable
                  sessionId={sessionId}
                  height={500}
                  showToolbar={true}
                  showPagination={true}
                  defaultPageSize={20}
                  filters={filters}
                  onDataChange={handleDataChange}
                  onRowSelect={() => {
                    // 处理行选择
                  }}
                  onFiltersChange={setFilters}
                  onSortsChange={setSorts}
                  onCreateChart={() => {
                    if (totalFilteredCount === 0) {
                      message.warning("请先筛选数据，然后再创建图表");
                    } else {
                      setChartConfigVisible(true);
                    }
                  }}
                  totalCount={totalFilteredCount}
                  onViewsChange={handleViewsChange}
                  initialVisibleColumns={visibleColumns}
                  initialColumnOrder={columnOrder}
                  initialColumnWidths={columnWidths}
                  initialSorts={sorts}
                  initialPageSize={viewPageSize}
                />
              </>
            ),
          },
          {
            key: "management",
            label: (
              <span>
                <BarChartOutlined />
                <span style={{ marginRight: "5px" }}>图表管理</span>
              </span>
            ),
            children: (
              <ChartManagement
                key={chartListKey}
                sessionId={sessionId}
                onLoadChart={(chartData, config) => {
                  setCurrentChart(chartData);
                  setCurrentChartConfig(config);
                  setChartViewVisible(true);
                }}
                onEditChart={(chart) => {
                  setEditingChart(chart);
                  setChartConfigVisible(true);
                }}
              />
            ),
          },
          {
            key: "api",
            label: (
              <span>
                <ApiOutlined />
                <span style={{ marginRight: "5px" }}>接口管理</span>
              </span>
            ),
            children: (
              <Card>
                <div
                  style={{
                    marginBottom: 16,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <Text type="secondary">
                    创建 API 接口，让大模型可以调用查询数据
                  </Text>
                  <Button
                    type="primary"
                    icon={<ApiOutlined />}
                    onClick={handleCreateTool}
                  >
                    新建接口
                  </Button>
                </div>
                <ToolList
                  sessionId={sessionId}
                  tools={tools}
                  loading={toolsLoading}
                  onEdit={handleEditTool}
                  onDelete={handleDeleteTool}
                  onTest={handleTestTool}
                  onViewHistory={handleViewToolHistory}
                  onToggleEnabled={handleToggleToolEnabled}
                  onRefresh={handleRefreshTools}
                />
              </Card>
            ),
          },
        ]}
      />

      {/* 图表配置模态框 */}
      <ChartConfigModal
        visible={chartConfigVisible}
        sessionId={sessionId}
        fields={fields}
        filteredData={filteredData}
        totalCount={totalFilteredCount}
        filters={filters}
        editingChart={editingChart}
        onClose={() => {
          setChartConfigVisible(false);
          setEditingChart(null);
        }}
        onGenerate={handleGenerateChart}
        onSave={handleSaveChart}
        onUpdate={loadSavedCharts}
      />

      {/* 图表查看模态框 */}
      <Modal
        title={currentChartConfig?.title || "图表查看"}
        open={chartViewVisible}
        onCancel={() => {
          setChartViewVisible(false);
          setIsFullscreen(false);
        }}
        width={isFullscreen ? "100vw" : "90vw"}
        style={
          isFullscreen
            ? { top: 0, maxWidth: "none", margin: 0, padding: 0 }
            : { top: 20 }
        }
        styles={isFullscreen ? { body: { padding: 0, height: "100vh" } } : {}}
        footer={null}
      >
        <div style={{ position: "relative" }}>
          <Button
            type="text"
            icon={
              isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />
            }
            onClick={() => setIsFullscreen(!isFullscreen)}
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              zIndex: 1000,
              backgroundColor: "rgba(255, 255, 255, 0.8)",
              border: "1px solid #d9d9d9",
            }}
          />
          <ChartContainer
            chartData={currentChart || undefined}
            config={currentChartConfig || undefined}
            loading={chartLoading}
            height={
              isFullscreen
                ? window.innerHeight - 100
                : Math.max(600, window.innerHeight - 200)
            }
            showToolbar={false}
          />
        </div>
      </Modal>

      {/* 工具表单模态框 */}
      <ToolForm
        visible={toolFormVisible}
        tool={editingTool}
        sessionId={sessionId}
        fields={toolFields}
        onSubmit={handleToolFormSubmit}
        onCancel={() => setToolFormVisible(false)}
        loading={toolFormLoading}
      />

      {/* 工具测试模态框 */}
      <ToolTest
        visible={toolTestVisible}
        tool={selectedTool}
        onClose={() => setToolTestVisible(false)}
      />

      {/* 工具历史模态框 */}
      <ToolHistory
        visible={toolHistoryVisible}
        tool={selectedTool}
        onClose={() => setToolHistoryVisible(false)}
      />
    </div>
  );
};

export default DataAnalysisWrapper;
