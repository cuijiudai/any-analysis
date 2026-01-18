import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { Tool } from "./tool.entity";

export enum InvocationStatus {
  SUCCESS = "success",
  FAILED = "failed",
}

@Entity("tool_invocations")
export class ToolInvocation {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "tool_id", type: "varchar", length: 36 })
  toolId: string;

  @Column({ type: "enum", enum: InvocationStatus })
  status: InvocationStatus;

  @Column({ name: "input_params", type: "json" })
  inputParams: Record<string, any>;

  @Column({ name: "result_count", type: "int", nullable: true })
  resultCount: number | null;

  @Column({ name: "error_message", type: "text", nullable: true })
  errorMessage: string | null;

  @Column({ name: "execution_time_ms", type: "int", nullable: true })
  executionTimeMs: number | null;

  @CreateDateColumn({ name: "invoked_at" })
  invokedAt: Date;

  @ManyToOne(() => Tool, (tool) => tool.invocations, {
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "tool_id" })
  tool: Tool;
}
