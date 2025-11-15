import React, { useState, useEffect } from "react";
import {
  Form,
  Input,
  Button,
  Card,
  Space,
  Divider,
  Typography,
  Row,
  Col,
  message,
  Alert,
  Tooltip,
  Select,
} from "antd";
import {
  ImportOutlined,
  PlusOutlined,
  DeleteOutlined,
  InfoCircleOutlined,
} from "@ant-design/icons";
import SmokeTestButton from "./SmokeTestButton";
import CurlParserModal from "./CurlParserModal";
import FetchModeSelector from "./FetchModeSelector";
import VariableInput from "./VariableInput";
import { FetchConfig, SmokeTestResponse } from "../../types";
import api from "../../services/api";

const { Title, Text } = Typography;

interface Session {
  id: string;
  name: string;
  status: string;
}

interface FetchConfigFormProps {
  onConfigChange?: (config: FetchConfig) => void;
  onSmokeTestComplete?: (result: SmokeTestResponse) => void;
  onStartFetch?: (config: FetchConfig) => void;
  onSaveConfig?: (config: FetchConfig) => void;
  onFormValidChange?: (valid: boolean) => void; // 表单验证状态变化回调
  initialValues?: Partial<FetchConfig>;
  initialFieldMappings?: Record<string, { mappedName: string; enabled: boolean; type?: string; displayOrder?: number; isVisible?: boolean; label?: string; }>; // mappedName=入库字段名, label=中文描述
  loading?: boolean;
  disabled?: boolean;
  onFieldMappingsChange?: (mappings: Record<string, { mappedName: string; enabled: boolean; type?: string; displayOrder?: number; isVisible?: boolean; label?: string; }>) => void;
}

const FetchConfigForm: React.FC<FetchConfigFormProps> = ({
  onConfigChange,
  onSmokeTestComplete,
  onFormValidChange,
  initialFieldMappings,
  onStartFetch,
  onSaveConfig,
  initialValues,
  loading = false,
  disabled = false,
  onFieldMappingsChange,
}) => {
  const [form] = Form.useForm();
  const [curlModalVisible, setCurlModalVisible] = useState(false);
  const [enablePagination, setEnablePagination] = useState<boolean>(false);
  const [pageField, setPageField] = useState<string>("");
  const [totalField, setTotalField] = useState<string>("");
  const [paginationType, setPaginationType] = useState<string>('page');
  const [stepSize, setStepSize] = useState<number>(20);
  const [suggestedPageFields, setSuggestedPageFields] = useState<string[]>([]);
  const [suggestedTotalFields] = useState<string[]>([]);
  const [formValid, setFormValid] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [showFieldSelector, setShowFieldSelector] = useState(false);
  const [fieldMappings, setFieldMappings] = useState<Record<string, { 
    mappedName: string; // 入库字段名
    enabled: boolean;
    type?: string;
    displayOrder?: number;
    isVisible?: boolean;
    label?: string; // 中文描述
  }>>({});
  const [smokeTestResult, setSmokeTestResult] = useState<SmokeTestResponse | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);

  // 验证表单
  const validateForm = async () => {
    try {
      await form.validateFields();
      const values = form.getFieldsValue();
      const errors: string[] = [];

      // 验证API URL
      if (!values.apiUrl) {
        errors.push("API URL 是必填项");
      } else {
        try {
          new URL(values.apiUrl);
        } catch {
          errors.push("请输入有效的 API URL");
        }
      }

      // 验证分页参数
      if (values.enablePagination) {
        if (!values.pageField) {
          errors.push("启用拉取全部时必须选择分页字段");
        }
        // 拉取全部模式不需要验证pageSize，系统会自动处理
      }

      // 验证请求头
      if (values.headers && Array.isArray(values.headers)) {
        const duplicateKeys = new Set();
        values.headers.forEach((header: any, index: number) => {
          if (header?.key && header?.value) {
            if (duplicateKeys.has(header.key)) {
              errors.push(`请求头 "${header.key}" 重复`);
            }
            duplicateKeys.add(header.key);
          } else if (header?.key && !header?.value) {
            // 允许空值，不报错
          } else if (!header?.key && header?.value) {
            errors.push(`第 ${index + 1} 个请求头缺少名称`);
          }
        });
      }

      // 验证查询参数
      if (values.queryParams && Array.isArray(values.queryParams)) {
        const duplicateKeys = new Set();
        values.queryParams.forEach((param: any, index: number) => {
          if (param?.key && param?.value) {
            if (duplicateKeys.has(param.key)) {
              errors.push(`查询参数 "${param.key}" 重复`);
            }
            duplicateKeys.add(param.key);
          } else if (param?.key && !param?.value) {
            // 允许空值，不报错
          } else if (!param?.key && param?.value) {
            errors.push(`第 ${index + 1} 个查询参数缺少名称`);
          }
        });
      }

      setValidationErrors(errors);
      const isValid = errors.length === 0;
      setFormValid(isValid);
      onFormValidChange?.(isValid);
      return isValid;
    } catch {
      setFormValid(false);
      onFormValidChange?.(false);
      return false;
    }
  };

  // 监听表单值变化
  const handleValuesChange = async (changedValues: any, allValues: any) => {
    // 更新分页设置
    if (changedValues.enablePagination !== undefined) {
      setEnablePagination(changedValues.enablePagination);
    }
    if (changedValues.pageField) {
      setPageField(changedValues.pageField);
    }
    if (changedValues.totalField) {
      setTotalField(changedValues.totalField);
    }
    if (changedValues.paginationType) {
      setPaginationType(changedValues.paginationType);
    }

    const config: FetchConfig = {
      apiUrl: allValues.apiUrl || "",
      method: allValues.method || 'GET',
      headers: {},
      enablePagination: allValues.enablePagination || false,
      paginationType: allValues.paginationType || paginationType,
      pageField: allValues.pageField,
      totalField: allValues.totalField,
      pageSize: allValues.pageSize || 20,
      stepSize: allValues.stepSize || stepSize,
      name: allValues.name,
      dataPath: allValues.dataPath,
    };

    // 处理请求头
    if (allValues.headers && Array.isArray(allValues.headers)) {
      allValues.headers.forEach((header: any) => {
        if (header?.key) {
          config.headers[header.key] = header.value || "";
        }
      });
    }

    // 处理查询参数 - 保持数组格式以保持顺序
    config.queryParams = [];
    if (allValues.queryParams && Array.isArray(allValues.queryParams)) {
      allValues.queryParams.forEach((param: any) => {
        if (param?.key && config.queryParams) {
          config.queryParams.push({
            key: param.key,
            value: param.value || ""
          });
        }
      });
    }

    onConfigChange?.(config);

    // 延迟验证以避免频繁验证
    setTimeout(validateForm, 300);
  };

  const [initialized, setInitialized] = useState(false);

  // 加载会话列表（只加载一次）
  useEffect(() => {
    if (!sessionsLoaded) {
      loadSessions();
    }
  }, [sessionsLoaded]);

  const loadSessions = async () => {
    try {
      const response = await api.get('/data-session', {
        params: { page: 1, pageSize: 100 },
      });
      if (response.data.success) {
        // 只显示已拉取数据的会话
        const fetchedSessions = response.data.data.sessions.filter(
          (s: Session) => s.status === 'fetched' || s.status === 'analyzed'
        );
        setSessions(fetchedSessions);
      }
    } catch (error: any) {
      console.error('加载会话列表失败:', error);
    } finally {
      setSessionsLoaded(true);
    }
  };

  // 初始化表单值（仅在 initialValues 变化时）
  useEffect(() => {
    if (initialValues && !initialized) {
      // 处理初始值中的请求头
      const headersArray = initialValues.headers
        ? Object.entries(initialValues.headers).map(([key, value]) => ({
            key,
            value,
          }))
        : [{ key: "", value: "" }];

      // 处理初始值中的查询参数
      let queryParamsArray: Array<{ key: string; value: string }>;
      if (initialValues.queryParams) {
        // 现在 queryParams 应该总是数组格式
        queryParamsArray = initialValues.queryParams;
      } else {
        queryParamsArray = [{ key: "", value: "" }];
      }

      form.setFieldsValue({
        ...initialValues,
        headers: headersArray,
        queryParams: queryParamsArray,
      });

      if (initialValues.enablePagination !== undefined) {
        setEnablePagination(initialValues.enablePagination);
      }
      if (initialValues.pageField) {
        setPageField(initialValues.pageField);
      }
      if (initialValues.totalField) {
        setTotalField(initialValues.totalField);
      }
      if (initialValues.paginationType) {
        setPaginationType(initialValues.paginationType);
      }
      if (initialValues.stepSize) {
        setStepSize(initialValues.stepSize);
      }

      setInitialized(true);
      // 延迟验证，确保表单值已设置
      setTimeout(() => validateForm(), 100);
    }
  }, [initialValues, initialized]);

  // 组件挂载时也需要验证一次（处理没有 initialValues 的情况）
  useEffect(() => {
    validateForm();
  }, []);

  // 初始化字段映射（单独的 effect，避免触发表单重新渲染）
  useEffect(() => {
    console.log('[FetchConfigForm] initialFieldMappings:', initialFieldMappings);
    if (initialFieldMappings && Object.keys(initialFieldMappings).length > 0) {
      console.log('[FetchConfigForm] 设置 fieldMappings 和显示字段选择器');
      setFieldMappings(initialFieldMappings);
      setShowFieldSelector(true);
    } else {
      console.log('[FetchConfigForm] 没有 initialFieldMappings 或为空');
    }
  }, [initialFieldMappings]);

  // 处理字段映射变化
  const handleFieldMappingsChange = (mappings: Record<string, { mappedName: string; enabled: boolean; type?: string; displayOrder?: number; isVisible?: boolean; label?: string; }>) => {
    // mappedName=入库字段名, label=中文描述
    setFieldMappings(mappings);
    onFieldMappingsChange?.(mappings);
  };

  // 处理冒烟测试完成
  const handleSmokeTestComplete = (result: SmokeTestResponse) => {
    // 保存测试结果
    setSmokeTestResult(result);
    
    // 如果测试成功且有建议的分页字段，自动设置
    if (
      result.success &&
      result.suggestedPageFields &&
      result.suggestedPageFields.length > 0
    ) {
      setSuggestedPageFields(result.suggestedPageFields);

      // 如果还没有选择分页字段，自动选择第一个建议字段
      if (!pageField && result.suggestedPageFields.length > 0) {
        const suggestedField = result.suggestedPageFields[0];
        setPageField(suggestedField);
        form.setFieldValue("pageField", suggestedField);
        message.info(`检测到分页字段 "${suggestedField}"，已自动选择`);
      }
    }

    // 如果测试成功且有数据结构，显示字段选择器
    if (result.success && result.dataStructure && result.dataStructure.fields.length > 0) {
      setShowFieldSelector(true);
      
      // 初始化字段映射（默认全选）
      const initialMappings: Record<string, { mappedName: string; enabled: boolean; type?: string; displayOrder?: number; isVisible?: boolean; label?: string; }> = {};
      result.dataStructure.fields.forEach((field, index) => {
        initialMappings[field.name] = {
          mappedName: field.name, // 默认使用原始字段名作为入库字段名
          enabled: true,
          type: field.type,
          displayOrder: index + 1,
          isVisible: true,
          label: '', // 字段标注（中文名称）初始为空
        };
      });
      setFieldMappings(initialMappings);
      onFieldMappingsChange?.(initialMappings);
      
      message.success('冒烟测试成功！请选择需要入库的字段');
    }

    // 调用原始回调
    onSmokeTestComplete?.(result);
  };

  // 处理curl解析结果
  const handleCurlParsed = (config: any) => {
    try {
      // 转换请求头格式 - 保留所有值，包括空值
      const headersArray = Object.entries(config.headers || {}).map(
        ([key, value]) => ({
          key,
          value: value || "", // 确保空值显示为空字符串而不是 undefined
        })
      );

      // 确保至少有一个空的请求头输入框
      if (headersArray.length === 0) {
        headersArray.push({ key: "", value: "" });
      }

      // 转换查询参数格式 - 保留所有值，包括空值
      const queryParamsArray = Object.entries(config.queryParams || {}).map(
        ([key, value]) => ({
          key,
          value: value || "", // 确保空值显示为空字符串而不是 undefined
        })
      );

      // 确保至少有一个空的查询参数输入框
      if (queryParamsArray.length === 0) {
        queryParamsArray.push({ key: "", value: "" });
      }

      // 填充表单
      const formValues: any = {
        apiUrl: config.apiUrl,
        headers: headersArray,
        queryParams: queryParamsArray,
      };

      // 如果有查询参数，尝试识别分页参数
      if (config.queryParams) {
        const { page, size, limit } = config.queryParams;
        if (page) {
          const pageNum = parseInt(page);
          if (!isNaN(pageNum) && pageNum > 0) {
            formValues.startPage = pageNum;
          }
        }
        if (size || limit) {
          const sizeNum = parseInt(size || limit);
          if (!isNaN(sizeNum) && sizeNum > 0) {
            formValues.pageSize = sizeNum;
          }
        }
      }

      // 先重置表单，然后设置新值
      form.resetFields();
      setTimeout(() => {
        form.setFieldsValue(formValues);
        // 触发表单验证
        setTimeout(validateForm, 100);
      }, 50);

      message.success("curl命令解析成功，已自动填充配置！");
    } catch (error) {
      console.error("处理curl解析结果时出错:", error);
      message.error("处理解析结果时出错，请检查配置");
    }
  };

  // 获取当前配置用于冒烟测试
  const getCurrentConfig = () => {
    const values = form.getFieldsValue();
    const headers: Record<string, string> = {};
    const queryParams: Array<{ key: string; value: string }> = [];

    if (values.headers && Array.isArray(values.headers)) {
      values.headers.forEach((header: any) => {
        if (header?.key) {
          headers[header.key] = header.value || "";
        }
      });
    }

    // 处理查询参数 - 保持数组格式以保持顺序
    if (values.queryParams && Array.isArray(values.queryParams)) {
      values.queryParams.forEach((param: any) => {
        if (param?.key) {
          queryParams.push({
            key: param.key,
            value: param.value || ""
          });
        }
      });
    }

    return {
      apiUrl: values.apiUrl || "",
      method: values.method || 'GET',
      headers,
      queryParams,
      pageSize: values.pageSize || 20,
      dataPath: values.dataPath,
    };
  };

  return (
    <Card title="数据拉取配置" size="small">
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          method: 'GET',
          enablePagination: false,
          pageSize: 20,
          headers: [{ key: "", value: "" }],
          queryParams: [{ key: "", value: "" }],
          ...initialValues,
        }}
        onValuesChange={handleValuesChange}
      >
        {/* API 配置标题和导入按钮 */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 16,
          }}
        >
          <Title level={5} style={{ margin: 0 }}>
            API 配置
          </Title>
          <Button
            type="default"
            icon={<ImportOutlined />}
            onClick={() => setCurlModalVisible(true)}
            disabled={disabled || loading}
            size="small"
          >
            导入
          </Button>
        </div>

        <Form.Item label="配置名称" name="name">
          <Input placeholder="可选，不填写将自动生成" />
        </Form.Item>

        <Row gutter={16}>
          <Col span={4}>
            <Form.Item 
              label="请求方法" 
              name="method"
              rules={[{ required: true, message: "请选择请求方法" }]}
            >
              <Select placeholder="选择方法">
                <Select.Option value="GET">GET</Select.Option>
                <Select.Option value="POST">POST</Select.Option>
                <Select.Option value="PUT">PUT</Select.Option>
                <Select.Option value="DELETE">DELETE</Select.Option>
                <Select.Option value="PATCH">PATCH</Select.Option>
              </Select>
            </Form.Item>
          </Col>
          <Col span={20}>
            <Form.Item
              label="API URL"
              name="apiUrl"
              rules={[
                { required: true, message: "请输入API URL" },
              ]}
            >
              <VariableInput placeholder="https://api.example.com/data" sessions={sessions} />
            </Form.Item>
          </Col>
        </Row>

        <Form.Item
          label={
            <span>
              数据路径
              <Tooltip title="指定返回数据中数组的位置，支持复杂路径如 '[0].data.rank_list' 或 'result.items'，不填写则使用整个返回数据">
                <InfoCircleOutlined style={{ marginLeft: 4, color: "#999" }} />
              </Tooltip>
            </span>
          }
          name="dataPath"
        >
          <VariableInput placeholder="如: [0].data.rank_list 或 result.items，可不填" sessions={sessions} />
        </Form.Item>

        {/* 请求头配置 */}
        <Form.Item
          label={
            <span>
              请求头
              <Tooltip title="设置API请求需要的HTTP头部信息，如认证token、内容类型等">
                <InfoCircleOutlined style={{ marginLeft: 4, color: "#999" }} />
              </Tooltip>
            </span>
          }
        >
          <Form.List name="headers">
            {(fields, { add, remove }) => (
              <>
                {fields.map(({ key, name, ...restField }) => (
                  <Row key={key} gutter={8} align="middle">
                    <Col span={10}>
                      <Form.Item
                        {...restField}
                        name={[name, "key"]}
                        style={{ marginBottom: 8 }}
                      >
                        <Input placeholder="请求头名称 (如: Authorization)" />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        {...restField}
                        name={[name, "value"]}
                        style={{ marginBottom: 8 }}
                      >
                        <VariableInput placeholder="请求头值" sessions={sessions} />
                      </Form.Item>
                    </Col>
                    <Col span={2}>
                      <Button
                        type="text"
                        icon={<DeleteOutlined />}
                        onClick={() => remove(name)}
                        danger
                        size="small"
                      />
                    </Col>
                  </Row>
                ))}
                <Space direction="vertical" style={{ width: "100%" }}>
                  <Button
                    type="dashed"
                    onClick={() => add({ key: "", value: "" })}
                    icon={<PlusOutlined />}
                    style={{ width: "100%" }}
                  >
                    添加请求头
                  </Button>
                  <div style={{ fontSize: 12, color: "#999" }}>
                    <Text type="secondary">
                      常用请求头：Authorization (认证)、Content-Type
                      (内容类型)、X-API-Key (API密钥)
                    </Text>
                  </div>
                </Space>
              </>
            )}
          </Form.List>
        </Form.Item>

        {/* 查询参数配置 */}
        <Form.Item
          label={
            <span>
              查询参数
              <Tooltip title="设置URL查询参数，如分页参数、筛选条件等">
                <InfoCircleOutlined style={{ marginLeft: 4, color: "#999" }} />
              </Tooltip>
            </span>
          }
        >
          <Form.List name="queryParams">
            {(fields, { add, remove }) => (
              <>
                {fields.map(({ key, name, ...restField }) => (
                  <Row key={key} gutter={8} align="middle">
                    <Col span={10}>
                      <Form.Item
                        {...restField}
                        name={[name, "key"]}
                        style={{ marginBottom: 8 }}
                      >
                        <Input placeholder="参数名称 (如: page)" />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        {...restField}
                        name={[name, "value"]}
                        style={{ marginBottom: 8 }}
                      >
                        <VariableInput placeholder="参数值" sessions={sessions} />
                      </Form.Item>
                    </Col>
                    <Col span={2}>
                      <Button
                        type="text"
                        icon={<DeleteOutlined />}
                        onClick={() => remove(name)}
                        danger
                        size="small"
                      />
                    </Col>
                  </Row>
                ))}
                <Space direction="vertical" style={{ width: "100%" }}>
                  <Button
                    type="dashed"
                    onClick={() => add({ key: "", value: "" })}
                    icon={<PlusOutlined />}
                    style={{ width: "100%" }}
                  >
                    添加查询参数
                  </Button>
                  <div style={{ fontSize: 12, color: "#999" }}>
                    <Text type="secondary">
                      常用参数：page (页码)、size/limit (每页数量)、sort (排序)
                    </Text>
                  </div>
                </Space>
              </>
            )}
          </Form.List>
        </Form.Item>

        <Divider />

        {/* 变量引用说明 */}
        <Alert
          type="info"
          message="💡 支持变量引用功能"
          description={
            <div>
              <p style={{ marginBottom: 8 }}>
                在输入框中点击"插入变量"按钮，可以引用其他会话的字段值。系统会自动循环拉取所有数据组合。
              </p>
              <p style={{ marginBottom: 4, fontWeight: 'bold' }}>示例：</p>
              <ul style={{ marginBottom: 0, paddingLeft: 20 }}>
                <li>URL: <code>https://api.example.com/product/$&#123;产品列表.code&#125;</code></li>
                <li>查询参数: <code>filter=(SECUCODE="$&#123;股票列表.code&#125;.SZ")(END_DATE='$&#123;日期表.date&#125;')</code></li>
                <li>支持引用多个会话，系统会自动生成所有组合（笛卡尔积）</li>
              </ul>
            </div>
          }
          showIcon
          style={{ marginBottom: 16 }}
        />

        <Divider />

        {/* 拉取模式 */}
        <Title level={5}>
          拉取模式
          <Tooltip title="选择数据拉取方式：分页拉取可以精确控制拉取范围，全部拉取会自动获取所有可用数据">
            <InfoCircleOutlined
              style={{ marginLeft: 8, fontSize: 14, color: "#999" }}
            />
          </Tooltip>
        </Title>

        <Form.Item name="enablePagination">
          <FetchModeSelector
            value={enablePagination}
            onChange={setEnablePagination}
            pageField={pageField}
            onPageFieldChange={setPageField}
            totalField={totalField}
            onTotalFieldChange={setTotalField}
            paginationType={paginationType}
            onPaginationTypeChange={setPaginationType}
            stepSize={stepSize}
            onStepSizeChange={setStepSize}
            suggestedPageFields={suggestedPageFields}
            suggestedTotalFields={suggestedTotalFields}
            disabled={disabled || loading}
          />
        </Form.Item>

        {/* 验证错误显示 */}
        {validationErrors.length > 0 && (
          <Alert
            type="error"
            message="配置验证失败"
            description={
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {validationErrors.map((error, index) => (
                  <li key={index}>{error}</li>
                ))}
              </ul>
            }
            style={{ marginBottom: 16 }}
            showIcon
          />
        )}

        {/* 配置状态指示 */}
        {/* {formValid && (
          <Alert
            type="success"
            message="配置验证通过"
            description="所有配置项都已正确填写，可以进行测试或开始拉取"
            style={{ marginBottom: 16 }}
            showIcon
            icon={<CheckCircleOutlined />}
          />
        )} */}

        <Divider />

        {/* 操作按钮 */}
        <Row gutter={16}>
          <Col span={12}>
            <SmokeTestButton
              {...getCurrentConfig()}
              onTestComplete={handleSmokeTestComplete}
              disabled={!formValid || loading}
              style={{ width: "100%" }}
            />
          </Col>
          <Col span={12}>
            <Tooltip title={!formValid ? "请先完成配置验证" : ""}>
              <Button
                disabled={!formValid || loading}
                onClick={() => {
                  const values = form.getFieldsValue();
                  const config: FetchConfig = {
                    apiUrl: values.apiUrl,
                    method: values.method || 'GET',
                    headers: {},
                    queryParams: [],
                    enablePagination: values.enablePagination,
                    pageField: values.pageField,
                    totalField: values.totalField,
                    pageSize: values.pageSize,
                    stepSize: values.stepSize,
                    name: values.name,
                    dataPath: values.dataPath,
                  };

                  // 处理请求头
                  if (values.headers && Array.isArray(values.headers)) {
                    values.headers.forEach((header: any) => {
                      if (header?.key && header?.value) {
                        config.headers[header.key] = header.value;
                      }
                    });
                  }

                  // 处理查询参数 - 保持数组格式以保持顺序
                  if (values.queryParams && Array.isArray(values.queryParams) && config.queryParams) {
                    values.queryParams.forEach((param: any) => {
                      if (param?.key && param?.value && config.queryParams) {
                        config.queryParams.push({
                          key: param.key,
                          value: param.value
                        });
                      }
                    });
                  }

                  // 记录 queryParams 的顺序（用于调试）
                  if (config.queryParams) {
                    console.log('保存API配置 - queryParams 顺序:', config.queryParams.map(p => p.key).join(', '));
                    console.log('保存API配置 - queryParams 内容:', JSON.stringify(config.queryParams));
                  }

                  onSaveConfig?.(config);
                  message.success("API配置已保存");
                }}
                style={{ width: "100%" }}
              >
                保存API配置
              </Button>
            </Tooltip>
          </Col>
        </Row>
      </Form>

      {/* Curl解析弹窗 */}
      <CurlParserModal
        visible={curlModalVisible}
        onClose={() => setCurlModalVisible(false)}
        onParsed={handleCurlParsed}
      />
    </Card>
  );
};

export default FetchConfigForm;
