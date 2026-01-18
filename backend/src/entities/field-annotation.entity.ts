import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
} from "typeorm";
import { DataSession } from "./data-session.entity";
import { FieldType } from "../common/enums/field-type.enum";

@Entity("field_annotations")
@Unique("unique_session_field", ["sessionId", "fieldName"])
export class FieldAnnotation {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "session_id", type: "varchar", length: 36 })
  sessionId: string;

  @Column({ name: "field_name", type: "varchar", length: 255 })
  fieldName: string;

  @Column({
    name: "field_type",
    type: "enum",
    enum: FieldType,
    default: FieldType.STRING,
  })
  fieldType: FieldType;

  @Column({ type: "varchar", length: 255 })
  label: string;

  @Column({ name: "mapped_name", type: "varchar", length: 255, nullable: true })
  mappedName: string | null; // 映射后的字段名（用于数据库列名）

  @Column({ type: "text", nullable: true })
  description: string | null;

  @Column({ name: "display_order", type: "int", default: 0 })
  displayOrder: number;

  @Column({ name: "is_visible", type: "boolean", default: true })
  isVisible: boolean;

  @Column({ type: "boolean", default: true })
  enabled: boolean; // 是否启用该字段（是否入库）

  @Column({ name: "is_custom_field", type: "boolean", default: false })
  isCustomField: boolean; // 是否为用户手动添加的字段

  @Column({ name: "processing_code", type: "text", nullable: true })
  processingCode: string | null; // JS处理代码

  @Column({ name: "processing_params", type: "json", nullable: true })
  processingParams: string[] | null; // 处理函数的参数字段列表

  @Column({
    name: "is_unique_key",
    type: "boolean",
    default: false,
    nullable: true,
  })
  isUniqueKey: boolean; // 是否为唯一索引字段

  @Column({
    name: "is_indexed",
    type: "boolean",
    default: false,
    nullable: true,
  })
  isIndexed: boolean; // 是否为普通索引字段

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  // 关联关系
  @ManyToOne(() => DataSession, (session) => session.fieldAnnotations)
  @JoinColumn({ name: "session_id" })
  session: DataSession;
}
