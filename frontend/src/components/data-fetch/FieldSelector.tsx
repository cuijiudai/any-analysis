import React, { useState, useEffect } from 'react';
import { Table, Input, Switch, Card, Typography, Space, Button, message, Dropdown, Tag, Tooltip, InputNumber } from 'antd';
import { DownOutlined, BulbOutlined, EyeOutlined, EyeInvisibleOutlined, InfoCircleOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import {
  FieldType,
  FIELD_TYPE_LABELS,
  FIELD_TYPE_COLORS,
} from '../../types/field-types';

const { Title, Text } = Typography;

interface FieldInfo {
  name: string;
  type: string;
  sampleValues: any[]; // 改为数组
}

interface FieldMapping {
  originalName: string;
  mappedName: string; // 中文描述/显示名称
  enabled: boolean;
  type: string;
  sampleValues: any[];
  displayOrder: number;
  isVisible: boolean;
  label?: string; // 入库字段名/数据库列名
}

interface FieldSelectorProps {
  fields: FieldInfo[];
  value?: Record<string, { 
    mappedName: string; // 中文描述/显示名称
    enabled: boolean;
    type?: string;
    displayOrder?: number;
    isVisible?: boolean;
    label?: string; // 入库字段名/数据库列名
  }>;
  onChange?: (value: Record<string, { 
    mappedName: string; // 中文描述/显示名称
    enabled: boolean;
    type?: string;
    displayOrder?: number;
    isVisible?: boolean;
    label?: string; // 入库字段名/数据库列名
  }>) => void;
  smartSuggestions?: Record<string, string>; // 智能建议
  readonly?: boolean; // 是否为只读模式（编辑已有配置时）
}

const FieldSelector: React.FC<FieldSelectorProps> = ({
  fields,
  value = {},
  onChange,
  smartSuggestions = {},
  readonly = false,
}) => {
  const [fieldMappings, setFieldMappings] = useState<FieldMapping[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  // 初始化字段映射
  useEffect(() => {
    console.log('[FieldSelector] 初始化 - fields:', fields);
    console.log('[FieldSelector] 初始化 - value:', value);
    
    if (fields && fields.length > 0) {
      const mappings = fields.map((field, index) => {
        const fieldValue = value?.[field.name];
        console.log(`[FieldSelector] 字段 ${field.name} 的 value:`, fieldValue);
        
        return {
          originalName: field.name,
          mappedName: fieldValue?.mappedName || field.name,
          enabled: fieldValue?.enabled !== undefined ? fieldValue.enabled : true,
          type: fieldValue?.type || field.type,
          sampleValues: field.sampleValues || [], // 使用数组
          displayOrder: fieldValue?.displayOrder || index + 1,
          isVisible: fieldValue?.isVisible !== undefined ? fieldValue.isVisible! : true,
          label: fieldValue?.label || '', // 字段标注（中文名称）
        };
      });
      
      // 按照 displayOrder 排序
      mappings.sort((a, b) => a.displayOrder - b.displayOrder);
      
      setFieldMappings(mappings);
      
      // 初始化选中的行（enabled 为 true 的字段）
      const selected = mappings
        .filter(m => m.enabled)
        .map(m => m.originalName);
      setSelectedRowKeys(selected);
    }
  }, [fields, value]); // 添加 value 到依赖项

  // 更新字段映射
  const updateFieldMapping = (originalName: string, updates: Partial<FieldMapping>) => {
    const newMappings = fieldMappings.map(mapping =>
      mapping.originalName === originalName
        ? { ...mapping, ...updates }
        : mapping
    );
    
    // 如果更新了 displayOrder，重新排序
    if (updates.displayOrder !== undefined) {
      newMappings.sort((a, b) => a.displayOrder - b.displayOrder);
    }
    
    setFieldMappings(newMappings);

    // 通知父组件
    const result: Record<string, { 
      mappedName: string; 
      enabled: boolean;
      type?: string;
      displayOrder?: number;
      isVisible?: boolean;
      label?: string;
    }> = {};
    newMappings.forEach(mapping => {
      result[mapping.originalName] = {
        mappedName: mapping.mappedName,
        enabled: mapping.enabled,
        type: mapping.type,
        displayOrder: mapping.displayOrder,
        isVisible: mapping.isVisible,
        label: mapping.label,
      };
    });
    onChange?.(result);
  };

  // 处理行选择变化
  const handleSelectChange = (newSelectedRowKeys: React.Key[]) => {
    setSelectedRowKeys(newSelectedRowKeys);
    
    // 更新 enabled 状态
    const newMappings = fieldMappings.map(mapping => ({
      ...mapping,
      enabled: newSelectedRowKeys.includes(mapping.originalName),
    }));
    setFieldMappings(newMappings);

    // 通知父组件
    const result: Record<string, { 
      mappedName: string; 
      enabled: boolean;
      type?: string;
      displayOrder?: number;
      isVisible?: boolean;
      label?: string;
    }> = {};
    newMappings.forEach(mapping => {
      result[mapping.originalName] = {
        mappedName: mapping.mappedName,
        enabled: mapping.enabled,
        type: mapping.type,
        displayOrder: mapping.displayOrder,
        isVisible: mapping.isVisible,
        label: mapping.label,
      };
    });
    onChange?.(result);
  };

  // 重置所有字段名
  const handleResetNames = () => {
    const newMappings = fieldMappings.map(mapping => ({
      ...mapping,
      mappedName: mapping.originalName,
    }));
    setFieldMappings(newMappings);

    const result: Record<string, { mappedName: string; enabled: boolean }> = {};
    newMappings.forEach(mapping => {
      result[mapping.originalName] = {
        mappedName: mapping.mappedName,
        enabled: mapping.enabled,
      };
    });
    onChange?.(result);
    message.success('已重置所有字段名');
  };

  // 支持的数据类型选项
  const dataTypeOptions = Object.values(FieldType).map(type => ({
    value: type,
    label: FIELD_TYPE_LABELS[type],
    color: FIELD_TYPE_COLORS[type],
  }));

  const getFieldTypeColor = (type: string): string => {
    return FIELD_TYPE_COLORS[type as FieldType] || 'default';
  };

  const columns: ColumnsType<FieldMapping> = [
    {
      title: (
        <Tooltip title="决定字段在表格中的显示顺序">
          <span>顺序 <InfoCircleOutlined style={{ fontSize: 12, color: '#999' }} /></span>
        </Tooltip>
      ),
      dataIndex: 'displayOrder',
      key: 'displayOrder',
      width: 80,
      align: 'center',
      render: (order: number, record) => (
        <InputNumber
          value={order}
          min={1}
          size="small"
          style={{ width: '60px' }}
          controls={false}
          disabled={!record.enabled}
          onChange={(value) => {
            if (value) {
              updateFieldMapping(record.originalName, { displayOrder: value });
            }
          }}
        />
      ),
    },
    {
      title: (
        <Tooltip title="控制字段在数据分析时是否默认显示">
          <span>显示 <InfoCircleOutlined style={{ fontSize: 12, color: '#999' }} /></span>
        </Tooltip>
      ),
      dataIndex: 'isVisible',
      key: 'isVisible',
      width: 70,
      align: 'center',
      render: (isVisible: boolean, record) => (
        <Switch
          checked={isVisible}
          size="small"
          disabled={!record.enabled}
          checkedChildren={<EyeOutlined />}
          unCheckedChildren={<EyeInvisibleOutlined />}
          onChange={(checked) => updateFieldMapping(record.originalName, { isVisible: checked })}
        />
      ),
    },
    {
      title: '原始字段名',
      dataIndex: 'originalName',
      key: 'originalName',
      width: 150,
      render: (text: string, record) => {
        const formatSampleValues = (values: any[]): string => {
          if (!values || values.length === 0) return '无样本数据';
          
          const formatted = values.map(value => {
            if (value === null || value === undefined) return 'null';
            if (typeof value === 'object') return JSON.stringify(value);
            const strValue = String(value);
            return strValue.length > 50 ? `${strValue.substring(0, 50)}...` : strValue;
          });
          
          return formatted.join(', ');
        };

        return (
          <Tooltip 
            title={
              <div>
                <div><strong>样本数据 ({record.sampleValues?.length || 0} 个):</strong></div>
                <div style={{ marginTop: 4, maxWidth: 400, wordBreak: 'break-all' }}>
                  {formatSampleValues(record.sampleValues)}
                </div>
              </div>
            }
            placement="topLeft"
          >
            <Text code style={{ fontSize: 12, cursor: 'help' }}>
              {text}
            </Text>
          </Tooltip>
        );
      },
    },
    {
      title: (
        <Tooltip title="用于数据分析时的类型推断和验证">
          <span>字段类型 <InfoCircleOutlined style={{ fontSize: 12, color: '#999' }} /></span>
        </Tooltip>
      ),
      dataIndex: 'type',
      key: 'type',
      width: 120,
      render: (type: string, record) => (
        <Dropdown
          menu={{
            items: dataTypeOptions.map(option => ({
              key: option.value,
              label: (
                <Tag color={option.color} style={{ margin: 0 }}>
                  {option.label}
                </Tag>
              ),
            })),
            onClick: ({ key }) => updateFieldMapping(record.originalName, { type: key }),
          }}
          trigger={['click']}
          disabled={!record.enabled}
        >
          <Button size="small" style={{ minWidth: 100 }} disabled={!record.enabled}>
            <Tag color={getFieldTypeColor(type)} style={{ margin: 0 }}>
              {FIELD_TYPE_LABELS[type as FieldType] || type}
            </Tag>
            <DownOutlined style={{ marginLeft: 4 }} />
          </Button>
        </Dropdown>
      ),
    },
    {
      title: (
        <Tooltip title="入库时的字段名称（数据库列名），建议使用英文或拼音">
          <span>入库字段名 <InfoCircleOutlined style={{ fontSize: 12, color: '#999' }} /></span>
        </Tooltip>
      ),
      dataIndex: 'mappedName',
      key: 'mappedName',
      width: 200,
      render: (text: string, record) => (
        <Input
          value={text}
          onChange={(e) => updateFieldMapping(record.originalName, { mappedName: e.target.value })}
          placeholder="如: user_name, product_id"
          disabled={!record.enabled || readonly}
          size="small"
        />
      ),
    },
    {
      title: (
        <Tooltip title="字段的中文标签，用于数据展示和理解">
          <span>字段标签（中文） <InfoCircleOutlined style={{ fontSize: 12, color: '#999' }} /></span>
        </Tooltip>
      ),
      dataIndex: 'label',
      key: 'label',
      width: 200,
      render: (text: string, record) => {
        const suggestion = smartSuggestions[record.originalName];
        
        return (
          <Input
            value={text}
            onChange={(e) => updateFieldMapping(record.originalName, { label: e.target.value })}
            placeholder={suggestion || "如: 用户姓名, 产品编号"}
            disabled={!record.enabled}
            size="small"
            suffix={
              suggestion && (
                <Tooltip title={`智能建议: ${suggestion}`}>
                  <BulbOutlined style={{ color: '#faad14', cursor: 'help' }} />
                </Tooltip>
              )
            }
          />
        );
      },
    },
    {
      title: (
        <Tooltip title="字段的样本数据，帮助理解字段内容">
          <span>示例值 <InfoCircleOutlined style={{ fontSize: 12, color: '#999' }} /></span>
        </Tooltip>
      ),
      dataIndex: 'sampleValues',
      key: 'sampleValues',
      width: 200,
      ellipsis: true,
      render: (values: any[]) => {
        const formatValues = (vals: any[]): string => {
          if (!vals || vals.length === 0) return '无样本数据';
          
          const formatted = vals.slice(0, 3).map(val => {
            if (val === null || val === undefined) return 'null';
            if (typeof val === 'object') return JSON.stringify(val);
            const strValue = String(val);
            return strValue.length > 20 ? `${strValue.substring(0, 20)}...` : strValue;
          });
          
          const result = formatted.join(', ');
          if (vals.length > 3) {
            return `${result} ... (共${vals.length}个)`;
          }
          return result;
        };

        const formatFullValues = (vals: any[]): string => {
          if (!vals || vals.length === 0) return '无样本数据';
          
          return vals.map(val => {
            if (val === null || val === undefined) return 'null';
            if (typeof val === 'object') return JSON.stringify(val);
            return String(val);
          }).join(', ');
        };

        const displayValue = formatValues(values);
        const fullValue = formatFullValues(values);
        
        return (
          <Tooltip title={fullValue} placement="topLeft">
            <Text 
              style={{ fontSize: 12, color: '#666' }} 
              ellipsis={{ tooltip: false }}
            >
              {!values || values.length === 0 ? (
                <Text type="secondary" italic>无样本数据</Text>
              ) : (
                displayValue
              )}
            </Text>
          </Tooltip>
        );
      },
    },
  ];

  const enabledCount = fieldMappings.filter(m => m.enabled).length;
  const visibleCount = fieldMappings.filter(m => m.enabled && m.isVisible).length;
  const totalCount = fieldMappings.length;

  return (
    <Card size="small">
      <div style={{ marginBottom: 16 }}>
        <Space style={{ width: '100%', justifyContent: 'space-between' }}>
          <div>
            <Title level={5} style={{ margin: 0, display: 'inline-block', marginRight: 16 }}>
              字段配置与标注
            </Title>
            <Space size="large">
              <Text type="secondary">
                入库: {enabledCount} / {totalCount}
              </Text>
              <Text type="secondary">
                显示: {visibleCount} / {enabledCount}
              </Text>
            </Space>
          </div>
          <Space>
            <Button size="small" onClick={handleResetNames}>
              重置字段名
            </Button>
          </Space>
        </Space>
      </div>

      <Table
        columns={columns}
        dataSource={fieldMappings}
        rowKey="originalName"
        rowSelection={readonly ? undefined : {
          selectedRowKeys,
          onChange: handleSelectChange,
          selections: [
            Table.SELECTION_ALL,
            Table.SELECTION_INVERT,
            Table.SELECTION_NONE,
          ],
        }}
        pagination={false}
        size="small"
        scroll={{ y: 400 }}
        bordered
      />

      <div style={{ marginTop: 12, fontSize: 12, color: '#999' }}>
        <Text type="secondary">
          {readonly 
            ? '💡 提示：数据已入库，字段选择和入库字段名不可修改。可以编辑字段标签、类型、显示顺序等。'
            : '💡 提示：勾选的字段会保存到数据库，未勾选的字段不会入库。"字段标注"用于显示，"入库字段名"用于数据库存储。'
          }
        </Text>
      </div>
    </Card>
  );
};

export default FieldSelector;
