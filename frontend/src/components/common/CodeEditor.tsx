import React, { useRef } from "react";
import Editor, { OnMount } from "@monaco-editor/react";
import type { editor } from "monaco-editor";

interface CodeEditorProps {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  rows?: number;
  language?: string;
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  value,
  onChange,
  placeholder = "// 使用 return 返回结果",
  disabled = false,
  rows = 8,
  language = "javascript",
}) => {
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const placeholderRef = useRef<HTMLDivElement | null>(null);

  const handleEditorMount: OnMount = (editor) => {
    editorRef.current = editor;

    // 更新 placeholder 显示状态
    updatePlaceholder(editor.getValue());

    // 监听内容变化以更新 placeholder
    editor.onDidChangeModelContent(() => {
      updatePlaceholder(editor.getValue());
    });
  };

  const updatePlaceholder = (content: string) => {
    if (placeholderRef.current) {
      placeholderRef.current.style.display =
        content && content.trim() ? "none" : "block";
    }
  };

  const handleChange = (newValue: string | undefined) => {
    onChange?.(newValue || "");
  };

  // 格式化代码
  const formatCode = () => {
    if (editorRef.current) {
      editorRef.current.getAction("editor.action.formatDocument")?.run();
    }
  };

  const height = rows * 20; // 每行约20px

  return (
    <div
      style={{
        position: "relative",
        border: "1px solid #d9d9d9",
        borderRadius: 6,
      }}
    >
      {/* Placeholder 层 */}
      <div
        ref={placeholderRef}
        style={{
          position: "absolute",
          top: 8,
          left: 52,
          color: "#bfbfbf",
          fontFamily: 'Monaco, Menlo, "Ubuntu Mono", Consolas, monospace',
          fontSize: 12,
          lineHeight: "18px",
          pointerEvents: "none",
          whiteSpace: "pre-wrap",
          zIndex: 1,
          display: value && value.trim() ? "none" : "block",
        }}
      >
        {placeholder}
      </div>

      <Editor
        height={height}
        language={language}
        value={value}
        onChange={handleChange}
        onMount={handleEditorMount}
        options={{
          minimap: { enabled: false },
          fontSize: 12,
          lineNumbers: "on",
          scrollBeyondLastLine: false,
          wordWrap: "on",
          tabSize: 2,
          automaticLayout: true,
          readOnly: disabled,
          folding: true,
          lineDecorationsWidth: 0,
          lineNumbersMinChars: 3,
          renderLineHighlight: "line",
          scrollbar: {
            vertical: "auto",
            horizontal: "auto",
            verticalScrollbarSize: 8,
            horizontalScrollbarSize: 8,
          },
          padding: { top: 8, bottom: 8 },
          contextmenu: true,
          formatOnPaste: true,
          formatOnType: true,
        }}
        theme="vs"
      />

      {/* 格式化按钮 */}
      {!disabled && (
        <div
          style={{
            position: "absolute",
            top: 4,
            right: 8,
            zIndex: 2,
          }}
        >
          <button
            onClick={formatCode}
            style={{
              padding: "2px 8px",
              fontSize: 11,
              background: "#f5f5f5",
              border: "1px solid #d9d9d9",
              borderRadius: 4,
              cursor: "pointer",
              color: "#666",
            }}
            title="格式化代码 (Shift+Alt+F)"
          >
            格式化
          </button>
        </div>
      )}
    </div>
  );
};
