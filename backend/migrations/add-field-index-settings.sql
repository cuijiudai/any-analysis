-- 添加字段索引设置
-- 为 field_annotations 表添加 is_unique_key 和 is_indexed 字段

ALTER TABLE field_annotations 
ADD COLUMN is_unique_key BOOLEAN DEFAULT FALSE AFTER processing_params;

ALTER TABLE field_annotations 
ADD COLUMN is_indexed BOOLEAN DEFAULT FALSE AFTER is_unique_key;
