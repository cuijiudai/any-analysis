-- 添加字段处理支持的数据库迁移
-- 为 field_annotations 表添加新字段

ALTER TABLE `field_annotations` 
ADD COLUMN `is_custom_field` BOOLEAN DEFAULT FALSE COMMENT '是否为用户手动添加的字段',
ADD COLUMN `processing_code` TEXT NULL COMMENT 'JS处理代码',
ADD COLUMN `processing_params` JSON NULL COMMENT '处理函数的参数字段列表';

-- 添加索引
CREATE INDEX `idx_field_annotations_is_custom` ON `field_annotations` (`is_custom_field`);