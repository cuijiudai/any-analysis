import React, { useState, useEffect } from "react";
import { Table, Card, Typography, Tag, Empty, Tooltip } from "antd";
import { SmokeTestResponse } from "../../types";
import EnhancedFieldSelector from "./EnhancedFieldSelector";

const { Title, Text } = Typography;

interface DataPreviewProps {
  testResult?: SmokeTestResponse;
  loading?: boolean;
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
  sessionId?: string; // 添加sessionId用于获取智能建议
}

const DataPreview: React.FC<DataPreviewProps> = ({
  testResult,
  loading = false,
  initialFieldMappings,
  onFieldMappingsChange,
  sessionId,
}) => {
  const [fieldMappings, setFieldMappings] = useState<
    Record<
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
  >(initialFieldMappings || {});
  const [smartSuggestions, setSmartSuggestions] = useState<
    Record<string, string>
  >({}); // 存储智能建议
  const [cachedFields, setCachedFields] = useState<
    Array<{ name: string; type: string; sampleValues: any[] }>
  >([]);

  // 本地智能推断字段标签和描述
  const inferFieldLabel = (
    fieldName: string,
    fieldType: string,
    sampleValues: any[]
  ): { label: string; description: string } => {
    const name = fieldName.toLowerCase();

    // 1. 基于样本值的智能推断（优先级最高）
    if (sampleValues && sampleValues.length > 0) {
      const firstValue = sampleValues[0];

      // 检测邮箱
      if (
        typeof firstValue === "string" &&
        /^[\w-.]+@([\w-]+\.)+[\w-]{2,4}$/.test(firstValue)
      ) {
        return { label: "邮箱地址", description: "电子邮件地址" };
      }

      // 检测URL
      if (typeof firstValue === "string" && /^https?:\/\/.+/.test(firstValue)) {
        return { label: "网址链接", description: "URL链接地址" };
      }

      // 检测日期格式
      if (
        typeof firstValue === "string" &&
        /^\d{4}-\d{2}-\d{2}/.test(firstValue)
      ) {
        return { label: "日期时间", description: "日期时间信息" };
      }

      // 检测手机号
      if (typeof firstValue === "string" && /^1[3-9]\d{9}$/.test(firstValue)) {
        return { label: "手机号码", description: "中国大陆手机号码" };
      }

      // 检测身份证号
      if (typeof firstValue === "string" && /^\d{17}[\dXx]$/.test(firstValue)) {
        return { label: "身份证号", description: "中国大陆身份证号码" };
      }

      // 检测IP地址
      if (
        typeof firstValue === "string" &&
        /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(firstValue)
      ) {
        return { label: "IP地址", description: "IP地址" };
      }

      // 检测UUID
      if (
        typeof firstValue === "string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          firstValue
        )
      ) {
        return { label: "唯一标识符", description: "UUID格式的唯一标识符" };
      }

      // 检测图片URL
      if (
        typeof firstValue === "string" &&
        /\.(jpg|jpeg|png|gif|webp|svg)$/i.test(firstValue)
      ) {
        return { label: "图片地址", description: "图片文件的URL或路径" };
      }

      // 检测价格（带货币符号或小数点）
      if (
        typeof firstValue === "number" &&
        firstValue > 0 &&
        firstValue < 1000000
      ) {
        if (
          name.includes("price") ||
          name.includes("amount") ||
          name.includes("cost")
        ) {
          return { label: "价格金额", description: "价格或金额（元）" };
        }
      }
    }

    // 2. 基于字段名称的推断规则（扩展版）
    const nameRules: Array<{
      pattern: RegExp;
      label: string;
      description: string;
    }> = [
      // ID相关
      { pattern: /^id$/i, label: "ID", description: "唯一标识符" },
      { pattern: /^uuid$/i, label: "UUID", description: "通用唯一识别码" },
      {
        pattern: /^.*_id$/i,
        label: "关联ID",
        description: "关联其他数据的标识符",
      },
      {
        pattern: /^(user_?id|uid)$/i,
        label: "用户ID",
        description: "用户的唯一标识符",
      },
      {
        pattern: /^(order_?id|order_?no)$/i,
        label: "订单ID",
        description: "订单的唯一标识符",
      },

      // 名称相关
      {
        pattern: /^(name|title|subject)$/i,
        label: "名称",
        description: "数据项的名称或标题",
      },
      {
        pattern: /^(user_?name|username)$/i,
        label: "用户名",
        description: "用户的登录名或昵称",
      },
      {
        pattern: /^(nick_?name|nickname)$/i,
        label: "昵称",
        description: "用户的昵称",
      },
      {
        pattern: /^(real_?name|full_?name)$/i,
        label: "真实姓名",
        description: "用户的真实姓名",
      },
      {
        pattern: /^(first_?name|given_?name)$/i,
        label: "名字",
        description: "人员的名字",
      },
      {
        pattern: /^(last_?name|family_?name|surname)$/i,
        label: "姓氏",
        description: "人员的姓氏",
      },
      {
        pattern: /^(company_?name|company)$/i,
        label: "公司名称",
        description: "公司或组织名称",
      },
      {
        pattern: /^(product_?name|product)$/i,
        label: "产品名称",
        description: "产品的名称",
      },

      // 联系方式
      {
        pattern: /^(email|mail|email_?address)$/i,
        label: "邮箱地址",
        description: "电子邮件地址",
      },
      {
        pattern: /^(phone|telephone|mobile|cell|tel)$/i,
        label: "电话号码",
        description: "联系电话号码",
      },
      {
        pattern: /^(mobile|cell_?phone)$/i,
        label: "手机号码",
        description: "移动电话号码",
      },
      {
        pattern: /^(wechat|weixin|wx)$/i,
        label: "微信号",
        description: "微信账号",
      },
      { pattern: /^(qq|qq_?number)$/i, label: "QQ号", description: "QQ账号" },

      // 地址相关
      {
        pattern: /^(address|addr)$/i,
        label: "地址",
        description: "详细地址信息",
      },
      { pattern: /^(city|town)$/i, label: "城市", description: "所在城市" },
      {
        pattern: /^(state|province)$/i,
        label: "省份",
        description: "所在省份或州",
      },
      {
        pattern: /^(country|nation)$/i,
        label: "国家",
        description: "所在国家",
      },
      {
        pattern: /^(district|area)$/i,
        label: "区域",
        description: "所在区域或地区",
      },
      {
        pattern: /^(zip|postal_?code|zipcode)$/i,
        label: "邮政编码",
        description: "邮政编码",
      },

      // 个人信息
      {
        pattern: /^(age|years_?old)$/i,
        label: "年龄",
        description: "年龄（岁）",
      },
      { pattern: /^(gender|sex)$/i, label: "性别", description: "性别信息" },
      {
        pattern: /^(birth_?date|birthday|dob)$/i,
        label: "出生日期",
        description: "出生日期",
      },
      {
        pattern: /^(id_?card|id_?number)$/i,
        label: "身份证号",
        description: "身份证号码",
      },
      {
        pattern: /^(avatar|head_?img|profile_?pic)$/i,
        label: "头像",
        description: "用户头像图片",
      },

      // 时间相关
      {
        pattern: /^(created_?at|create_?time|creation_?date|gmt_?create)$/i,
        label: "创建时间",
        description: "数据创建的时间",
      },
      {
        pattern:
          /^(updated_?at|update_?time|modification_?date|gmt_?modified)$/i,
        label: "更新时间",
        description: "数据最后更新的时间",
      },
      {
        pattern: /^(deleted_?at|delete_?time|gmt_?delete)$/i,
        label: "删除时间",
        description: "数据删除的时间",
      },
      {
        pattern: /^(start_?time|begin_?time)$/i,
        label: "开始时间",
        description: "开始时间",
      },
      {
        pattern: /^(end_?time|finish_?time)$/i,
        label: "结束时间",
        description: "结束时间",
      },
      {
        pattern: /^(expire_?time|expired_?at)$/i,
        label: "过期时间",
        description: "过期时间",
      },

      // 状态和类型
      { pattern: /^(status|state)$/i, label: "状态", description: "当前状态" },
      {
        pattern: /^(type|category|kind)$/i,
        label: "类型",
        description: "分类或类型",
      },
      {
        pattern: /^(level|grade|rank)$/i,
        label: "等级",
        description: "等级或级别",
      },
      {
        pattern: /^(is_?active|active)$/i,
        label: "是否激活",
        description: "激活状态",
      },
      {
        pattern: /^(is_?deleted|deleted)$/i,
        label: "是否删除",
        description: "删除状态",
      },
      {
        pattern: /^(is_?enabled|enabled)$/i,
        label: "是否启用",
        description: "启用状态",
      },

      // 描述和内容
      {
        pattern: /^(description|desc|note|comment|remark)$/i,
        label: "描述",
        description: "详细描述或备注",
      },
      {
        pattern: /^(content|body|text)$/i,
        label: "内容",
        description: "主要内容或正文",
      },
      {
        pattern: /^(summary|abstract)$/i,
        label: "摘要",
        description: "内容摘要",
      },
      {
        pattern: /^(tags|keywords)$/i,
        label: "标签",
        description: "标签或关键词",
      },

      // 数值相关
      {
        pattern: /^(price|cost|amount|fee|money)$/i,
        label: "价格金额",
        description: "价格或金额（元）",
      },
      {
        pattern: /^(quantity|qty|count|number|num)$/i,
        label: "数量",
        description: "数量或计数",
      },
      { pattern: /^(total|sum)$/i, label: "总计", description: "总数或总额" },
      {
        pattern: /^(score|rating|rate)$/i,
        label: "评分",
        description: "评分或评级",
      },
      { pattern: /^(weight|wt)$/i, label: "重量", description: "重量（千克）" },
      { pattern: /^(height|ht)$/i, label: "高度", description: "高度（厘米）" },
      { pattern: /^(width|wd)$/i, label: "宽度", description: "宽度（厘米）" },
      {
        pattern: /^(length|len)$/i,
        label: "长度",
        description: "长度（厘米）",
      },

      // 链接和文件
      {
        pattern: /^(url|link|website|site)$/i,
        label: "网址链接",
        description: "URL链接地址",
      },
      {
        pattern: /^(image|img|picture|photo|pic)$/i,
        label: "图片",
        description: "图片URL或路径",
      },
      {
        pattern: /^(file|filename|document|doc)$/i,
        label: "文件",
        description: "文件名或路径",
      },
      {
        pattern: /^(video|movie)$/i,
        label: "视频",
        description: "视频文件或链接",
      },
      {
        pattern: /^(audio|sound|music)$/i,
        label: "音频",
        description: "音频文件或链接",
      },

      // 业务相关
      {
        pattern: /^(order_?no|order_?number)$/i,
        label: "订单号",
        description: "订单编号",
      },
      {
        pattern: /^(invoice_?no|invoice_?number)$/i,
        label: "发票号",
        description: "发票编号",
      },
      {
        pattern: /^(serial_?no|serial_?number|sn)$/i,
        label: "序列号",
        description: "产品序列号",
      },
      {
        pattern: /^(code|barcode|qrcode)$/i,
        label: "编码",
        description: "条形码或二维码",
      },
      {
        pattern: /^(sku|item_?code)$/i,
        label: "SKU",
        description: "商品SKU编码",
      },
      {
        pattern: /^(stock|inventory)$/i,
        label: "库存",
        description: "库存数量",
      },
      { pattern: /^(discount|sale)$/i, label: "折扣", description: "折扣信息" },
      {
        pattern: /^(coupon|voucher)$/i,
        label: "优惠券",
        description: "优惠券信息",
      },
    ];

    // 尝试匹配字段名称规则
    for (const rule of nameRules) {
      if (rule.pattern.test(name)) {
        return { label: rule.label, description: rule.description };
      }
    }

    // 3. 基于字段类型的推断
    const typeDescriptions: Record<string, string> = {
      email: "邮箱地址格式的字段",
      url: "网址链接格式的字段",
      date: "日期时间类型的字段",
      boolean: "布尔值（真/假）",
      integer: "整数类型的数值",
      number: "数值类型的字段",
      string: "文本字符串类型",
      object: "JSON对象类型",
      array: "数组类型",
    };

    // 4. 默认标签和描述（智能转换）
    const defaultLabel = fieldName
      .replace(/_/g, " ")
      .replace(/([A-Z])/g, " $1")
      .trim()
      .split(" ")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(" ");

    const defaultDescription =
      typeDescriptions[fieldType] || `${fieldType}类型的字段`;

    return { label: defaultLabel, description: defaultDescription };
  };

  // 当 initialFieldMappings 变化时，更新 fieldMappings
  useEffect(() => {
    console.log(
      "[DataPreview] initialFieldMappings 变化:",
      initialFieldMappings
    );
    if (initialFieldMappings && Object.keys(initialFieldMappings).length > 0) {
      setFieldMappings(initialFieldMappings);
    }
  }, [initialFieldMappings]);

  // 当测试结果变化时，初始化字段映射并生成智能建议
  useEffect(() => {
    console.log("[DataPreview] testResult 变化");
    console.log("[DataPreview] testResult:", testResult);
    console.log("[DataPreview] initialFieldMappings:", initialFieldMappings);
    console.log("[DataPreview] 当前 fieldMappings:", fieldMappings);
    console.log("[DataPreview] cachedFields:", cachedFields);

    if (
      testResult?.success &&
      testResult.dataStructure &&
      testResult.dataStructure.fields.length > 0
    ) {
      // 缓存 fields，避免重复初始化
      const newFields = testResult.dataStructure.fields.map((field) => ({
        name: field.name,
        type: field.type,
        sampleValues:
          field.sampleValues || (field.sampleValue ? [field.sampleValue] : []),
      }));

      // 优先使用已保存的字段映射 - 如果有现有配置，绝对不覆盖
      if (
        initialFieldMappings &&
        Object.keys(initialFieldMappings).length > 0
      ) {
        console.log("[DataPreview] 检测到现有字段配置，不覆盖，保留用户设置");
        console.log(
          "[DataPreview] 现有配置字段:",
          Object.keys(initialFieldMappings)
        );

        // 缓存字段信息但不覆盖配置
        setCachedFields(newFields);

        // 生成智能建议但不应用
        const suggestions: Record<string, string> = {};
        newFields.forEach((field) => {
          const suggestion = inferFieldLabel(
            field.name,
            field.type,
            field.sampleValues
          );
          suggestions[field.name] = suggestion.description;
        });
        setSmartSuggestions(suggestions);

        // 重要：不调用 setFieldMappings 和 onFieldMappingsChange，保留现有配置
        return;
      }

      // 检查是否已经初始化过相同的字段结构，避免重复初始化
      const fieldNames = newFields
        .map((f) => f.name)
        .sort()
        .join(",");
      const cachedFieldNames = cachedFields
        .map((f) => f.name)
        .sort()
        .join(",");

      if (cachedFields.length > 0 && fieldNames === cachedFieldNames) {
        console.log("[DataPreview] 字段结构未变化，跳过重复初始化");
        return;
      }

      setCachedFields(newFields);

      // 只有在没有保存配置且当前没有字段映射时，才创建默认映射
      if (Object.keys(fieldMappings).length === 0) {
        console.log("[DataPreview] 创建默认 fieldMappings 并生成智能建议");
        const defaultMappings: Record<
          string,
          {
            mappedName: string;
            enabled: boolean;
            type?: string;
            displayOrder?: number;
            isVisible?: boolean;
            description?: string;
          }
        > = {};

        const suggestions: Record<string, string> = {};

        newFields.forEach((field, index) => {
          const suggestion = inferFieldLabel(
            field.name,
            field.type,
            field.sampleValues
          );

          // 保存智能建议，但不自动填充
          suggestions[field.name] = suggestion.description;

          defaultMappings[field.name] = {
            mappedName: field.name, // 默认使用原始字段名
            enabled: true,
            type: field.type,
            displayOrder: index + 1,
            isVisible: true,
            description: "", // 不自动填充，由用户手动填写
          };
        });

        console.log("[DataPreview] 生成的智能建议:", suggestions);
        setSmartSuggestions(suggestions);
        setFieldMappings(defaultMappings);
        onFieldMappingsChange?.(defaultMappings);
      } else {
        console.log("[DataPreview] 已有字段映射，不创建默认映射");
        // 只生成智能建议
        const suggestions: Record<string, string> = {};
        newFields.forEach((field) => {
          const suggestion = inferFieldLabel(
            field.name,
            field.type,
            field.sampleValues
          );
          suggestions[field.name] = suggestion.description;
        });
        setSmartSuggestions(suggestions);
      }
    }
  }, [testResult?.success, testResult?.dataStructure, initialFieldMappings]);

  const handleFieldMappingsChange = (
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
  ) => {
    console.log("[DataPreview] handleFieldMappingsChange 被调用:", mappings);
    console.log("[DataPreview] 调用栈:", new Error().stack);
    setFieldMappings(mappings);
    onFieldMappingsChange?.(mappings);
  };
  const renderDataTable = () => {
    if (
      !testResult?.data ||
      !Array.isArray(testResult.data) ||
      testResult.data.length === 0
    ) {
      return (
        <Empty description="暂无数据" image={Empty.PRESENTED_IMAGE_SIMPLE} />
      );
    }

    // 动态生成表格列
    const sampleItem = testResult.data[0];
    if (!sampleItem || typeof sampleItem !== "object") {
      return (
        <Empty
          description="数据格式不正确"
          image={Empty.PRESENTED_IMAGE_SIMPLE}
        />
      );
    }

    // 过滤掉系统字段
    const systemFields = ["id", "session_id", "data_hash", "created_at"];
    const dataFields = Object.keys(sampleItem).filter(
      (key) => !systemFields.includes(key)
    );

    // 显示数据字段
    const columns = dataFields.map((key) => ({
      title: key,
      dataIndex: key,
      key,
      width: 150,
      sorter: false, // 禁用排序
      ellipsis: {
        showTitle: false,
      },
      render: (value: any) => {
        if (value === null || value === undefined) {
          return <Text type="secondary">null</Text>;
        }
        if (typeof value === "boolean") {
          return (
            <Tag color={value ? "success" : "default"}>{String(value)}</Tag>
          );
        }
        if (typeof value === "object") {
          const jsonStr = JSON.stringify(value);
          return (
            <Tooltip placement="topLeft" title={jsonStr}>
              <Text code>{jsonStr}</Text>
            </Tooltip>
          );
        }
        const strValue = String(value);
        return (
          <Tooltip placement="topLeft" title={strValue}>
            <span>{strValue}</span>
          </Tooltip>
        );
      },
    }));

    const dataSource = testResult.data
      .filter((item) => item && typeof item === "object")
      .map((item, index) => ({
        ...item,
        key: index,
      }));

    return (
      <Table
        columns={columns}
        dataSource={dataSource}
        pagination={{
          pageSize: 10,
          showSizeChanger: false,
          showQuickJumper: false, // 禁用快速跳转（搜索）
          showTotal: undefined, // 禁用记录数显示
        }}
        scroll={{
          x: columns.length * 150, // 根据字段数量动态计算宽度
          y: 400,
        }}
        size="small"
        loading={loading}
      />
    );
  };

  const renderDataStructure = () => {
    if (!testResult?.dataStructure) {
      return null;
    }

    const { fields, totalFields } = testResult.dataStructure;

    return (
      <div style={{ marginBottom: 16 }}>
        <Title level={5}>
          数据结构分析
          <Tag color="blue" style={{ marginLeft: 8 }}>
            {totalFields} 个字段
          </Tag>
        </Title>

        {/* <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {fields.map((field) => {
            const colorMap: Record<string, string> = {
              string: 'blue',
              number: 'green',
              integer: 'green',
              boolean: 'orange',
              array: 'purple',
              object: 'red',
              date: 'cyan',
              email: 'magenta',
              url: 'geekblue',
            };

            return (
              <Tag 
                key={field.name} 
                color={colorMap[field.type] || 'default'}
                style={{ margin: 0 }}
              >
                {field.name}: {field.type}
              </Tag>
            );
          })}
        </div> */}
      </div>
    );
  };

  console.log("[DataPreview] 渲染 - testResult?.success:", testResult?.success);
  console.log(
    "[DataPreview] 渲染 - testResult?.dataStructure:",
    testResult?.dataStructure
  );
  console.log(
    "[DataPreview] 渲染 - initialFieldMappings:",
    initialFieldMappings
  );
  console.log("[DataPreview] 渲染 - fieldMappings:", fieldMappings);
  console.log("[DataPreview] 渲染 - 条件判断:", {
    hasTestResult: testResult?.success,
    hasDataStructure:
      testResult?.dataStructure && testResult.dataStructure.fields.length > 0,
    hasInitialMappings:
      initialFieldMappings && Object.keys(initialFieldMappings).length > 0,
    hasError: testResult?.error,
    willShowFieldSelector:
      (testResult?.success &&
        testResult?.dataStructure &&
        testResult.dataStructure.fields.length > 0) ||
      (initialFieldMappings && Object.keys(initialFieldMappings).length > 0),
  });

  return (
    <Card
      title="数据预览"
      size="small"
      extra={
        testResult?.success && (
          <Text type="secondary">响应时间: {testResult.responseTime}ms</Text>
        )
      }
    >
      {testResult?.success ? (
        <div>
          {testResult.message && (
            <div style={{ marginBottom: 16 }}>
              <Text type="success">{testResult.message}</Text>
            </div>
          )}

          {renderDataStructure()}
          {renderDataTable()}

          {/* 字段选择器 */}
          {cachedFields.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <EnhancedFieldSelector
                fields={cachedFields}
                value={
                  initialFieldMappings &&
                  Object.keys(initialFieldMappings).length > 0
                    ? initialFieldMappings
                    : fieldMappings
                }
                onChange={handleFieldMappingsChange}
                smartSuggestions={smartSuggestions}
              />
            </div>
          )}
        </div>
      ) : initialFieldMappings &&
        Object.keys(initialFieldMappings).length > 0 ? (
        // 如果有保存的字段映射但没有测试结果，也显示字段选择器
        <div>
          <div style={{ marginBottom: 16 }}>
            <Text type="secondary">已保存的字段配置</Text>
          </div>
          <EnhancedFieldSelector
            fields={Object.keys(initialFieldMappings).map((key) => ({
              name: key,
              type: initialFieldMappings[key].type || "string",
              sampleValues: [], // 改为空数组
            }))}
            value={fieldMappings}
            onChange={handleFieldMappingsChange}
          />
        </div>
      ) : testResult?.error ? (
        <div style={{ textAlign: "center", padding: 40 }}>
          <Text type="danger">{testResult.error}</Text>
        </div>
      ) : (
        <Empty
          description="请先进行冒烟测试以查看数据结构"
          style={{ padding: 40 }}
        />
      )}
    </Card>
  );
};

export default DataPreview;
