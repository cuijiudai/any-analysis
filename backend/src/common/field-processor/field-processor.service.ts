import { Injectable, Logger } from "@nestjs/common";
import { VM } from "vm2";

export interface FieldProcessingConfig {
  fieldName: string;
  processingCode: string;
  processingParams: string[];
  isCustomField?: boolean;
}

@Injectable()
export class FieldProcessorService {
  private readonly logger = new Logger(FieldProcessorService.name);

  /**
   * 处理数据行中的字段
   * @param dataRow 原始数据行
   * @param processingConfigs 字段处理配置
   * @returns 处理后的数据行
   */
  processDataRow(
    dataRow: Record<string, any>,
    processingConfigs: FieldProcessingConfig[]
  ): Record<string, any> {
    const processedRow = { ...dataRow };

    for (const config of processingConfigs) {
      try {
        const result = this.executeFieldProcessing(dataRow, config);

        // 只有当结果不是 undefined 时才设置字段值
        if (result !== undefined) {
          processedRow[config.fieldName] = result;
          this.logger.log(
            `字段处理成功: ${config.fieldName} = ${result} (自定义字段: ${config.isCustomField})`
          );
        } else {
          this.logger.log(`字段 ${config.fieldName} 返回undefined，不设置值`);
        }
      } catch (error) {
        this.logger.error(
          `字段 ${config.fieldName} 处理失败: ${error.message}`
        );
        // 处理失败时，对于自定义字段设为null，对于原始字段不设置
        if (config.isCustomField) {
          processedRow[config.fieldName] = null;
        }
      }
    }

    return processedRow;
  }

  /**
   * 执行单个字段的处理
   * @param dataRow 原始数据行
   * @param config 处理配置
   * @returns 处理结果
   */
  private executeFieldProcessing(
    dataRow: Record<string, any>,
    config: FieldProcessingConfig
  ): any {
    this.logger.log(
      `执行字段处理: ${config.fieldName}, 自定义字段: ${config.isCustomField}, 有处理代码: ${!!config.processingCode}`
    );

    if (!config.processingCode || !config.processingCode.trim()) {
      // 如果没有处理代码，对于自定义字段返回null，对于原始字段返回undefined（表示不处理）
      if (config.isCustomField) {
        this.logger.log(
          `自定义字段 ${config.fieldName} 没有处理代码，返回null`
        );
        return null;
      } else {
        this.logger.log(`原始字段 ${config.fieldName} 没有处理代码，跳过处理`);
        return undefined; // 表示不处理此字段
      }
    }

    // 准备参数值
    const paramValues = config.processingParams.map((paramField) => {
      const value = dataRow[paramField];
      this.logger.log(`参数 ${paramField} = ${value}`);
      return value !== undefined ? value : null;
    });

    this.logger.log(
      `字段 ${config.fieldName} 处理参数: [${paramValues.join(", ")}]`
    );

    // 创建安全的VM环境
    const vm = new VM({
      timeout: 1000, // 1秒超时
      sandbox: {
        // 提供一些安全的工具函数
        Math,
        Date,
        String,
        Number,
        Boolean,
        Array,
        Object,
        JSON,
        parseInt,
        parseFloat,
        isNaN,
        isFinite,
        // 自定义工具函数
        utils: {
          formatDate: (date: any, format?: string) => {
            if (!date) return null;
            const d = new Date(date);
            if (isNaN(d.getTime())) return null;

            if (format === "YYYY-MM-DD") {
              return d.toISOString().split("T")[0];
            } else if (format === "YYYY-MM-DD HH:mm:ss") {
              return d
                .toISOString()
                .replace("T", " ")
                .replace(/\.\d{3}Z$/, "");
            }
            return d.toISOString();
          },

          formatNumber: (num: any, decimals?: number) => {
            if (num === null || num === undefined || isNaN(num)) return null;
            const n = Number(num);
            return decimals !== undefined ? n.toFixed(decimals) : n;
          },

          formatString: (str: any, maxLength?: number) => {
            if (str === null || str === undefined) return null;
            const s = String(str);
            return maxLength ? s.substring(0, maxLength) : s;
          },

          calculate: (expression: string, values: Record<string, number>) => {
            // 简单的表达式计算器（安全版本）
            try {
              let expr = expression;
              for (const [key, value] of Object.entries(values)) {
                expr = expr.replace(
                  new RegExp(`\\b${key}\\b`, "g"),
                  String(value)
                );
              }
              // 只允许数字、运算符和括号
              if (!/^[\d\s+\-*/().]+$/.test(expr)) {
                throw new Error("Invalid expression");
              }
              return Function(`"use strict"; return (${expr})`)();
            } catch (error) {
              return null;
            }
          },
        },
      },
    });

    try {
      // 构建函数代码
      const functionCode = `
        (function(${config.processingParams.map((_, index) => `param${index}`).join(", ")}) {
          ${config.processingCode}
        })
      `;

      this.logger.log(`执行JS代码: ${functionCode}`);

      // 执行函数
      const func = vm.run(functionCode);
      const result = func(...paramValues);

      this.logger.log(
        `字段 ${config.fieldName} 处理成功: 参数[${paramValues.join(", ")}] -> 结果[${result}]`
      );

      return result;
    } catch (error) {
      this.logger.error(
        `字段 ${config.fieldName} JS执行失败: ${error.message}, 代码: ${config.processingCode}`
      );
      throw error;
    }
  }

  /**
   * 验证处理代码的安全性
   * @param code JS代码
   * @returns 验证结果
   */
  validateProcessingCode(code: string): { valid: boolean; error?: string } {
    if (!code || !code.trim()) {
      return { valid: true }; // 空代码是有效的
    }

    // 检查危险关键词
    const dangerousKeywords = [
      "require",
      "import",
      "eval",
      "Function",
      "constructor",
      "process",
      "global",
      "window",
      "document",
      "fetch",
      "XMLHttpRequest",
      "setTimeout",
      "setInterval",
      "clearTimeout",
      "clearInterval",
    ];

    for (const keyword of dangerousKeywords) {
      if (code.includes(keyword)) {
        return {
          valid: false,
          error: `代码中包含不允许的关键词: ${keyword}`,
        };
      }
    }

    // 尝试在安全环境中解析代码
    try {
      const vm = new VM({
        timeout: 100,
        sandbox: {},
      });

      // 只验证语法，不执行
      vm.run(`
        (function() {
          ${code}
        })
      `);

      return { valid: true };
    } catch (error) {
      return {
        valid: false,
        error: `代码语法错误: ${error.message}`,
      };
    }
  }

  /**
   * 获取处理代码示例
   */
  getCodeExamples(): Array<{
    name: string;
    description: string;
    code: string;
    params: string[];
  }> {
    return [
      {
        name: "字符串拼接",
        description: "将多个字段拼接成一个字符串",
        code: 'return param0 + "-" + param1;',
        params: ["field1", "field2"],
      },
      {
        name: "数值计算",
        description: "计算两个数值的和",
        code: "return (param0 || 0) + (param1 || 0);",
        params: ["price", "tax"],
      },
      {
        name: "条件判断",
        description: "根据条件返回不同值",
        code: `
if (param0 > 100) {
  return "高";
} else if (param0 > 50) {
  return "中";
} else {
  return "低";
}`,
        params: ["score"],
      },
      {
        name: "日期格式化",
        description: "格式化日期字段",
        code: 'return utils.formatDate(param0, "YYYY-MM-DD");',
        params: ["createTime"],
      },
      {
        name: "数值格式化",
        description: "格式化数值保留2位小数",
        code: "return utils.formatNumber(param0, 2);",
        params: ["amount"],
      },
      {
        name: "字符串处理",
        description: "提取字符串前10个字符",
        code: "return utils.formatString(param0, 10);",
        params: ["description"],
      },
      {
        name: "复杂计算",
        description: "使用计算器进行表达式计算",
        code: `
return utils.calculate("(a + b) * c / 100", {
  a: param0 || 0,
  b: param1 || 0, 
  c: param2 || 1
});`,
        params: ["base", "bonus", "rate"],
      },
    ];
  }
}
