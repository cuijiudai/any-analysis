import React from "react";
import { Input } from "antd";

const { TextArea } = Input;

interface CodeEditorProps {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  rows?: number;
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  value,
  onChange,
  placeholder = "// 输入JavaScript代码\nreturn param0;",
  disabled = false,
  rows = 4,
}) => {
  return (
    <TextArea
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      rows={rows}
      style={{
        fontFamily: 'Monaco, Menlo, "Ubuntu Mono", monospace',
        fontSize: "12px",
        lineHeight: "1.4",
      }}
    />
  );
};
