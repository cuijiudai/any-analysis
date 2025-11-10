-- 为 field_annotations 表添加显示顺序和可见性字段

-- 添加 display_order 字段
ALTER TABLE `field_annotations` 
ADD COLUMN `display_order` INT NOT NULL DEFAULT 0 COMMENT '显示顺序' AFTER `description`;

-- 添加 is_visible 字段
ALTER TABLE `field_annotations` 
ADD COLUMN `is_visible` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否可见' AFTER `display_order`;

-- 为现有数据设置默认的显示顺序（按创建时间）
SET @row_number = 0;
UPDATE `field_annotations` 
SET `display_order` = (@row_number:=@row_number + 1)
ORDER BY `created_at`;

-- 添加索引以提高查询性能
CREATE INDEX `idx_display_order` ON `field_annotations` (`session_id`, `display_order`);
CREATE INDEX `idx_is_visible` ON `field_annotations` (`session_id`, `is_visible`);
