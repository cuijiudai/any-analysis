import React, { useState, useRef, useEffect } from 'react';
import { Input, Button, Dropdown, message, Space, Tag } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import type { MenuProps } from 'antd';
import api from '../../services/api';

interface Session {
  id: string;
  name: string;
  status: string;
}

interface Field {
  fieldName: string;
  label: string;
  fieldType?: string;
}

interface VariableInputProps {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  sessions?: Session[]; // 从外部传入会话列表，避免重复请求
}

const VariableInput: React.FC<VariableInputProps> = ({
  value = '',
  onChange,
  placeholder,
  disabled = false,
  sessions: externalSessions,
}) => {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [showSessionMenu, setShowSessionMenu] = useState(false);
  const [showFieldMenu, setShowFieldMenu] = useState(false);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<any>(null);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);

  // 加载所有会话（仅在没有外部传入时）
  useEffect(() => {
    if (externalSessions) {
      setSessions(externalSessions);
      setSessionsLoaded(true);
    } else if (!sessionsLoaded) {
      loadSessions();
    }
  }, [externalSessions, sessionsLoaded]);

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

  // 加载会话的字段列表
  const loadSessionFields = async (sessionId: string) => {
    try {
      setLoading(true);
      const response = await api.get(`/field-annotation/${sessionId}`);
      if (response.data.success) {
        setFields(response.data.data);
      }
    } catch (error: any) {
      message.error('加载字段列表失败');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  // 处理选择会话
  const handleSelectSession = async (session: Session) => {
    setSelectedSession(session);
    setShowSessionMenu(false);
    await loadSessionFields(session.id);
    setShowFieldMenu(true);
  };

  // 处理选择字段
  const handleSelectField = (field: Field) => {
    if (!selectedSession) return;

    const variable = `\${${selectedSession.name}.${field.fieldName}}`;
    insertVariable(variable);
    setShowFieldMenu(false);
    setSelectedSession(null);
  };

  // 在光标位置插入变量
  const insertVariable = (variable: string) => {
    const input = inputRef.current?.input;
    if (!input) return;

    const start = input.selectionStart || 0;
    const end = input.selectionEnd || 0;
    const currentValue = value || '';
    
    const newValue = 
      currentValue.substring(0, start) + 
      variable + 
      currentValue.substring(end);
    
    onChange?.(newValue);

    // 设置光标位置到插入变量之后
    setTimeout(() => {
      const newPosition = start + variable.length;
      input.setSelectionRange(newPosition, newPosition);
      input.focus();
    }, 0);
  };

  // 记录光标位置
  const handleInputClick = (e: React.MouseEvent<HTMLInputElement>) => {
    const input = e.target as HTMLInputElement;
    // 光标位置在插入变量时使用
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange?.(e.target.value);
  };

  // 会话菜单
  const sessionMenuItems: MenuProps['items'] = sessions.map((session) => ({
    key: session.id,
    label: (
      <div>
        <div style={{ fontWeight: 500 }}>{session.name}</div>
        <div style={{ fontSize: 12, color: '#999' }}>ID: {session.id.substring(0, 8)}...</div>
      </div>
    ),
    onClick: () => handleSelectSession(session),
  }));

  // 字段菜单
  const fieldMenuItems: MenuProps['items'] = fields.map((field) => ({
    key: field.fieldName,
    label: (
      <div>
        <div style={{ fontWeight: 500 }}>{field.label || field.fieldName}</div>
        <div style={{ fontSize: 12, color: '#999' }}>
          {field.fieldName} {field.fieldType ? `(${field.fieldType})` : ''}
        </div>
      </div>
    ),
    onClick: () => handleSelectField(field),
  }));

  // 解析并高亮显示变量
  const renderValueWithHighlight = () => {
    if (!value) return null;
    
    // 确保 value 是字符串
    const strValue = typeof value === 'string' ? value : String(value);
    
    const parts: React.ReactNode[] = [];
    const regex = /\$\{([^}]+)\}/g;
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(strValue)) !== null) {
      // 添加变量前的文本
      if (match.index > lastIndex) {
        parts.push(
          <span key={`text-${lastIndex}`}>
            {strValue.substring(lastIndex, match.index)}
          </span>
        );
      }
      
      // 添加变量标签
      parts.push(
        <Tag key={`var-${match.index}`} color="blue" style={{ margin: '0 2px' }}>
          {match[1]}
        </Tag>
      );
      
      lastIndex = match.index + match[0].length;
    }

    // 添加剩余文本
    if (lastIndex < strValue.length) {
      parts.push(
        <span key={`text-${lastIndex}`}>
          {strValue.substring(lastIndex)}
        </span>
      );
    }

    return parts;
  };

  return (
    <div>
      <Space.Compact style={{ width: '100%' }}>
        <Input
          ref={inputRef}
          value={value}
          onChange={handleInputChange}
          onClick={handleInputClick}
          placeholder={placeholder}
          disabled={disabled}
          style={{ flex: 1 }}
        />
        <Dropdown
          menu={{ items: sessionMenuItems }}
          open={showSessionMenu}
          onOpenChange={setShowSessionMenu}
          trigger={['click']}
          disabled={disabled || sessions.length === 0}
        >
          <Button
            icon={<PlusOutlined />}
            disabled={disabled || sessions.length === 0}
            title="插入会话变量"
          >
            插入变量
          </Button>
        </Dropdown>
      </Space.Compact>

      {/* 字段选择菜单 */}
      <Dropdown
        menu={{ items: fieldMenuItems }}
        open={showFieldMenu}
        onOpenChange={setShowFieldMenu}
        trigger={['click']}
      >
        <div />
      </Dropdown>

      {/* 显示解析后的变量 */}
      {value && typeof value === 'string' && value.includes('${') && (
        <div style={{ 
          marginTop: 4, 
          padding: '4px 8px', 
          background: '#f5f5f5', 
          borderRadius: 4,
          fontSize: 12,
          minHeight: 24,
        }}>
          {renderValueWithHighlight()}
        </div>
      )}
    </div>
  );
};

export default VariableInput;
