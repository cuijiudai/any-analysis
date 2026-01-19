# ************************************************************
# Sequel Ace SQL dump - Fixed table order for foreign key constraints
# ************************************************************

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
SET NAMES utf8mb4;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE='NO_AUTO_VALUE_ON_ZERO', SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;


# 1. users (无外键依赖)
# ------------------------------------------------------------

CREATE TABLE `users` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `username` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `password` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nickname` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `avatar` text COLLATE utf8mb4_unicode_ci,
  `isActive` tinyint NOT NULL DEFAULT '1',
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `IDX_fe0bb3f6520ee0469504521e71` (`username`),
  UNIQUE KEY `IDX_97672ac88f789774dd47f7c8be` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


# 2. migrations (无外键依赖)
# ------------------------------------------------------------

CREATE TABLE `migrations` (
  `id` int NOT NULL AUTO_INCREMENT,
  `timestamp` bigint NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


# 3. data_sessions (依赖 users)
# ------------------------------------------------------------

CREATE TABLE `data_sessions` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('unconfigured','unfetched','fetched','analyzed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'unconfigured',
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  `user_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `FK_c920d9aa8bb0ac241c24729eded` (`user_id`),
  CONSTRAINT `FK_c920d9aa8bb0ac241c24729eded` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


# 4. data_views (无外键约束)
# ------------------------------------------------------------

CREATE TABLE `data_views` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sessionId` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `filters` json DEFAULT NULL,
  `sorts` json DEFAULT NULL,
  `visibleColumns` json DEFAULT NULL,
  `columnOrder` json DEFAULT NULL,
  `columnWidths` json DEFAULT NULL,
  `pageSize` int DEFAULT NULL,
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `IDX_data_views_sessionId` (`sessionId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


# 5. chart_configs (依赖 data_sessions)
# ------------------------------------------------------------

CREATE TABLE `chart_configs` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `session_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `chart_type` enum('line','bar','pie','scatter') COLLATE utf8mb4_unicode_ci NOT NULL,
  `x_axis` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `y_axis` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `aggregation` enum('sum','avg','count','min','max','none') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'none',
  `filters` json DEFAULT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  `title` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `x_axis_aggregation` enum('none','group','date_group','range') COLLATE utf8mb4_unicode_ci DEFAULT 'none',
  `sort_by` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `FK_d298233db6b8bc9b02308419307` (`session_id`),
  CONSTRAINT `FK_d298233db6b8bc9b02308419307` FOREIGN KEY (`session_id`) REFERENCES `data_sessions` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


# 6. data_table_schemas (依赖 data_sessions)
# ------------------------------------------------------------

CREATE TABLE `data_table_schemas` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `session_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `table_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `field_definitions` json NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_session_table` (`session_id`,`table_name`),
  CONSTRAINT `FK_272e7b179882c32798892e31d44` FOREIGN KEY (`session_id`) REFERENCES `data_sessions` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


# 7. fetch_configs (依赖 data_sessions)
# ------------------------------------------------------------

CREATE TABLE `fetch_configs` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `session_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `api_url` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `method` enum('GET','POST','PUT','DELETE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'GET',
  `headers` json DEFAULT NULL,
  `data` json DEFAULT NULL,
  `enable_pagination` tinyint NOT NULL DEFAULT '0',
  `page_field` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `page_size` int NOT NULL DEFAULT '20',
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `query_params` json DEFAULT NULL,
  `total_field` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `data_path` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reference_table` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '引用的表名',
  `reference_field` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '引用的字段名',
  `parameter_mappings` json DEFAULT NULL COMMENT '参数映射配置，如 {"code": "${a.code}"}',
  `page_field_start_value` int DEFAULT NULL,
  `pagination_type` enum('page','offset') COLLATE utf8mb4_unicode_ci DEFAULT 'page',
  `step_size` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `REL_3eaafd6bd24586b5050d022005` (`session_id`),
  CONSTRAINT `FK_3eaafd6bd24586b5050d0220059` FOREIGN KEY (`session_id`) REFERENCES `data_sessions` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


# 8. field_annotations (依赖 data_sessions)
# ------------------------------------------------------------

CREATE TABLE `field_annotations` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `session_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `field_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `label` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `display_order` int NOT NULL DEFAULT '0' COMMENT '显示顺序',
  `is_visible` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否可见',
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `field_type` enum('string','integer','number','decimal','float','boolean','date','datetime','email','url','json','enum') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'string',
  `enabled` tinyint(1) DEFAULT '1',
  `mapped_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_custom_field` tinyint(1) DEFAULT '0' COMMENT '是否为用户手动添加的字段',
  `processing_code` text COLLATE utf8mb4_unicode_ci COMMENT 'JS处理代码',
  `processing_params` json DEFAULT NULL COMMENT '处理函数的参数字段列表',
  `is_unique_key` tinyint(1) DEFAULT '0',
  `is_indexed` tinyint(1) DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_session_field` (`session_id`,`field_name`),
  KEY `idx_display_order` (`session_id`,`display_order`),
  KEY `idx_is_visible` (`session_id`,`is_visible`),
  KEY `idx_field_annotations_is_custom` (`is_custom_field`),
  CONSTRAINT `FK_868ad8bfa4dcc70021fbba9adc5` FOREIGN KEY (`session_id`) REFERENCES `data_sessions` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


# 9. tools (依赖 data_sessions)
# ------------------------------------------------------------

CREATE TABLE `tools` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `session_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `endpoint_path` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `is_enabled` tinyint(1) DEFAULT '1',
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `endpoint_path` (`endpoint_path`),
  KEY `idx_tools_session_id` (`session_id`),
  CONSTRAINT `fk_tools_session` FOREIGN KEY (`session_id`) REFERENCES `data_sessions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


# 10. market_sessions (依赖 users 和 data_sessions)
# ------------------------------------------------------------

CREATE TABLE `market_sessions` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `session_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `tags` json DEFAULT NULL,
  `status` enum('enabled','disabled','pending','approved','rejected') COLLATE utf8mb4_unicode_ci DEFAULT 'enabled',
  `download_count` int NOT NULL DEFAULT '0',
  `view_count` int NOT NULL DEFAULT '0',
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `FK_3c3086a1b343ebbb8a694d2e7d5` (`user_id`),
  KEY `FK_0e311064584d3b0851679ae8d34` (`session_id`),
  CONSTRAINT `FK_0e311064584d3b0851679ae8d34` FOREIGN KEY (`session_id`) REFERENCES `data_sessions` (`id`),
  CONSTRAINT `FK_3c3086a1b343ebbb8a694d2e7d5` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


# 11. tool_parameters (依赖 tools)
# ------------------------------------------------------------

CREATE TABLE `tool_parameters` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `tool_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `type` enum('string','number','boolean','date','array') COLLATE utf8mb4_unicode_ci NOT NULL,
  `mapped_field` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `operator` enum('eq','ne','gt','lt','gte','lte','in','like','like_prefix','like_suffix','like_contains','between','is_null','is_not_null') COLLATE utf8mb4_unicode_ci NOT NULL,
  `is_required` tinyint(1) DEFAULT '0',
  `default_value` text COLLATE utf8mb4_unicode_ci,
  `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `display_order` int DEFAULT '0',
  `fuzzy_search_enabled` tinyint(1) DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `idx_tool_parameters_tool_id` (`tool_id`),
  CONSTRAINT `fk_tool_parameters_tool` FOREIGN KEY (`tool_id`) REFERENCES `tools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


# 12. tool_invocations (依赖 tools)
# ------------------------------------------------------------

CREATE TABLE `tool_invocations` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `tool_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('success','failed') COLLATE utf8mb4_unicode_ci NOT NULL,
  `input_params` json NOT NULL,
  `result_count` int DEFAULT NULL,
  `error_message` text COLLATE utf8mb4_unicode_ci,
  `execution_time_ms` int DEFAULT NULL,
  `invoked_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_tool_invocations_tool_id` (`tool_id`),
  KEY `idx_tool_invocations_invoked_at` (`invoked_at`),
  CONSTRAINT `fk_tool_invocations_tool` FOREIGN KEY (`tool_id`) REFERENCES `tools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


# ------------------------------------------------------------
# 数据插入 (注释掉，因为缺少 data_sessions 数据)
# 如需导入数据，请先导入 data_sessions 表的数据
# ------------------------------------------------------------

# LOCK TABLES `fetch_configs` WRITE;
# /*!40000 ALTER TABLE `fetch_configs` DISABLE KEYS */;
# -- fetch_configs INSERT 语句已注释，需要先有对应的 data_sessions 记录
# /*!40000 ALTER TABLE `fetch_configs` ENABLE KEYS */;
# UNLOCK TABLES;


/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;
/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
