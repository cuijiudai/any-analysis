-- 添加 pageSize 列到 data_views 表
ALTER TABLE `data_views` ADD COLUMN `pageSize` INT DEFAULT NULL AFTER `columnWidths`;
