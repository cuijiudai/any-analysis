import axios from "axios";

const api = axios.create({
  baseURL: "/api",
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
  },
});

// 请求拦截器
api.interceptors.request.use(
  (config) => {
    console.log("API请求:", config.method?.toUpperCase(), config.url);

    // 添加JWT token
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// 响应拦截器
api.interceptors.response.use(
  (response) => {
    return response;
  },
  (error) => {
    console.error("API错误:", error.response?.data || error.message);
    return Promise.reject(error);
  }
);

export default api;

// ==================== 工具管理 API ====================

// 创建工具请求类型
export interface CreateToolRequest {
  sessionId: string;
  name: string;
  description?: string;
  parameters?: CreateToolParameterRequest[];
}

// 创建工具参数请求类型
export interface CreateToolParameterRequest {
  name: string;
  type: "string" | "number" | "boolean" | "date" | "array";
  mappedField: string;
  operator:
    | "eq"
    | "ne"
    | "gt"
    | "lt"
    | "gte"
    | "lte"
    | "in"
    | "like"
    | "like_prefix"
    | "like_suffix"
    | "like_contains"
    | "between"
    | "is_null"
    | "is_not_null";
  isRequired?: boolean;
  defaultValue?: string;
  description?: string;
  displayOrder?: number;
  fuzzySearchEnabled?: boolean;
}

// 更新工具请求类型
export interface UpdateToolRequest {
  name?: string;
  description?: string;
  parameters?: CreateToolParameterRequest[];
}

// 创建工具
export const createTool = (data: CreateToolRequest) => api.post("/tools", data);

// 获取会话的工具列表
export const getToolsBySession = (sessionId: string) =>
  api.get(`/tools/session/${sessionId}`);

// 获取工具详情
export const getToolById = (toolId: string) => api.get(`/tools/${toolId}`);

// 更新工具
export const updateTool = (toolId: string, data: UpdateToolRequest) =>
  api.put(`/tools/${toolId}`, data);

// 删除工具
export const deleteTool = (toolId: string) => api.delete(`/tools/${toolId}`);

// 测试工具
export const testTool = (toolId: string, params: Record<string, any>) =>
  api.post(`/tools/${toolId}/test`, { params });

// 设置工具启用/禁用状态
export const setToolEnabled = (toolId: string, enabled: boolean) =>
  api.patch(`/tools/${toolId}/enabled`, { enabled });

// 获取工具调用历史
export const getInvocationHistory = (
  toolId: string,
  page?: number,
  pageSize?: number
) => api.get(`/tools/${toolId}/invocations`, { params: { page, pageSize } });

// 调用工具（公开 API）
// 新的端点格式: /tool/{sessionId}/{toolId}
export const invokeTool = (
  sessionId: string,
  toolId: string,
  params: Record<string, any>,
  page?: number,
  pageSize?: number
) => api.post(`/tool/${sessionId}/${toolId}`, { params, page, pageSize });
