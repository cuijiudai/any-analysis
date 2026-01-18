import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from "typeorm";
import { DataSession } from "./data-session.entity";
import { ToolParameter } from "./tool-parameter.entity";
import { ToolInvocation } from "./tool-invocation.entity";

@Entity("tools")
export class Tool {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "session_id", type: "varchar", length: 36 })
  sessionId: string;

  @Column({ type: "varchar", length: 255 })
  name: string;

  @Column({ type: "text", nullable: true })
  description: string | null;

  @Column({ name: "endpoint_path", type: "varchar", length: 255, unique: true })
  endpointPath: string;

  @Column({ name: "is_enabled", type: "boolean", default: true })
  isEnabled: boolean;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt: Date;

  // Relations
  @ManyToOne(() => DataSession, (session) => session.tools, {
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "session_id" })
  session: DataSession;

  @OneToMany(() => ToolParameter, (param) => param.tool, { cascade: true })
  parameters: ToolParameter[];

  @OneToMany(() => ToolInvocation, (invocation) => invocation.tool)
  invocations: ToolInvocation[];
}
