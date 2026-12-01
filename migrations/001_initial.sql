CREATE TABLE IF NOT EXISTS profiles (
  id VARCHAR(191) NOT NULL PRIMARY KEY,
  full_name VARCHAR(255) NOT NULL DEFAULT 'Usuário',
  email VARCHAR(320) NULL,
  role ENUM('principal','admin','normal') NOT NULL DEFAULT 'normal',
  permissions JSON NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_profiles_email (email),
  INDEX idx_profiles_role_active (role, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS categories (
  id CHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(255) NOT NULL UNIQUE,
  created_by VARCHAR(191) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_categories_creator FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS documents (
  id CHAR(36) NOT NULL PRIMARY KEY,
  category_id CHAR(36) NOT NULL,
  title VARCHAR(500) NOT NULL,
  content MEDIUMTEXT NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by VARCHAR(191) NULL,
  updated_by_name VARCHAR(255) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_documents_category (category_id),
  INDEX idx_documents_visibility (is_public, is_archived),
  INDEX idx_documents_updated (updated_at),
  CONSTRAINT fk_documents_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
  CONSTRAINT fk_documents_editor FOREIGN KEY (updated_by) REFERENCES profiles(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS schedules (
  id CHAR(36) NOT NULL PRIMARY KEY,
  title VARCHAR(500) NOT NULL,
  category_id CHAR(36) NOT NULL,
  due_date DATE NOT NULL,
  assignee VARCHAR(255) NOT NULL DEFAULT '',
  status ENUM('Pendente','Concluído') NOT NULL DEFAULT 'Pendente',
  created_by VARCHAR(191) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_schedules_due_date (due_date),
  CONSTRAINT fk_schedules_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
  CONSTRAINT fk_schedules_creator FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id CHAR(36) NOT NULL PRIMARY KEY,
  type ENUM('user_doc','user_request','system_change') NOT NULL,
  title VARCHAR(500) NOT NULL,
  content MEDIUMTEXT NOT NULL,
  sender_id VARCHAR(191) NULL,
  sender_name VARCHAR(255) NOT NULL DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_notifications_created (created_at),
  INDEX idx_notifications_read (is_read),
  CONSTRAINT fk_notifications_sender FOREIGN KEY (sender_id) REFERENCES profiles(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS history (
  id CHAR(36) NOT NULL PRIMARY KEY,
  actor_id VARCHAR(191) NULL,
  actor_name VARCHAR(255) NOT NULL DEFAULT 'Sistema',
  action VARCHAR(1000) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_history_created (created_at),
  CONSTRAINT fk_history_actor FOREIGN KEY (actor_id) REFERENCES profiles(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  id TINYINT NOT NULL PRIMARY KEY,
  whatsapp VARCHAR(32) NOT NULL DEFAULT '',
  facebook VARCHAR(2048) NOT NULL DEFAULT '',
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO settings (id, whatsapp, facebook) VALUES (1, '', '');
