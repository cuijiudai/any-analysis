import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { Tool } from "./tool.entity";

export enum ParameterType {
  STRING = "string",
  NUMBER = "number",
  BOOLEAN = "boolean",
  DATE = "date",
  ARRAY = "array",
}

export enum FilterOperator {
  EQ = "eq",
  NE = "ne",
  GT = "gt",
  LT = "lt",
  GTE = "gte",
  LTE = "lte",
  IN = "in",
  LIKE = "like",
  LIKE_PREFIX = "like_prefix", // 前缀匹配: value%
  LIKE_SUFFIX = "like_suffix", // 后缀匹配: %value
  LIKE_CONTAINS = "like_contains", // 包含匹配: %value%
  BETWEEN = "between",
  IS_NULL = "is_null",
  IS_NOT_NULL = "is_not_null",
}

@Entity("tool_parameters")
export class ToolParameter {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "tool_id", type: "varchar", length: 36 })
  toolId: string;

  @Column({ type: "varchar", length: 100 })
  name: string;

  @Column({ type: "enum", enum: ParameterType })
  type: ParameterType;

  @Column({ name: "mapped_field", type: "varchar", length: 255 })
  mappedField: string;

  @Column({ type: "enum", enum: FilterOperator })
  operator: FilterOperator;

  @Column({ name: "is_required", type: "boolean", default: false })
  isRequired: boolean;

  @Column({ name: "default_value", type: "text", nullable: true })
  defaultValue: string | null;

  @Column({ type: "varchar", length: 255, nullable: true })
  description: string | null;

  @Column({ name: "display_order", type: "int", default: 0 })
  displayOrder: number;

  @Column({ name: "fuzzy_search_enabled", type: "boolean", default: false })
  fuzzySearchEnabled: boolean;

  @ManyToOne(() => Tool, (tool) => tool.parameters, {
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "tool_id" })
  tool: Tool;
}
