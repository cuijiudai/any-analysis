-- 创建工具管理相关表
-- 包含 tools、tool_parameters、tool_invocations 三张表

-- 工具表
CREATE TABLE IF NOT EXISTS `tools` (
  `id` VARCHAR(36) PRIMARY KEY,
  `session_id` VARCHAR(36) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `endpoint_path` VARCHAR(255) NOT NULL UNIQUE,
  `is_enabled` BOOLEAN DEFAULT TRUE,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  INDEX `idx_tools_session_id` (`session_id`),
  CONSTRAINT `fk_tools_session` FOREIGN KEY (`session_id`) REFERENCES `data_sessions`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 工具参数表
CREATE TABLE IF NOT EXISTS `tool_parameters` (
  `id` VARCHAR(36) PRIMARY KEY,
  `tool_id` VARCHAR(36) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `type` ENUM('string', 'number', 'boolean', 'date', 'array') NOT NULL,
  `mapped_field` VARCHAR(255) NOT NULL,
  `operator` ENUM('eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'in', 'like', 'like_prefix', 'like_suffix', 'like_contains', 'between', 'is_null', 'is_not_null') NOT NULL,
  `is_required` BOOLEAN DEFAULT FALSE,
  `default_value` TEXT,
  `description` VARCHAR(255),
  `display_order` INT DEFAULT 0,
  `fuzzy_search_enabled` BOOLEAN DEFAULT FALSE,
  INDEX `idx_tool_parameters_tool_id` (`tool_id`),
  CONSTRAINT `fk_tool_parameters_tool` FOREIGN KEY (`tool_id`) REFERENCES `tools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 工具调用记录表
CREATE TABLE IF NOT EXISTS `tool_invocations` (
  `id` VARCHAR(36) PRIMARY KEY,
  `tool_id` VARCHAR(36) NOT NULL,
  `status` ENUM('success', 'failed') NOT NULL,
  `input_params` JSON NOT NULL,
  `result_count` INT,
  `error_message` TEXT,
  `execution_time_ms` INT,
  `invoked_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  INDEX `idx_tool_invocations_tool_id` (`tool_id`),
  INDEX `idx_tool_invocations_invoked_at` (`invoked_at`),
  CONSTRAINT `fk_tool_invocations_tool` FOREIGN KEY (`tool_id`) REFERENCES `tools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
