-- Existing Telegram data is consolidated and legacy tables are removed by
-- database/telegramSchema.js during backend startup after row verification.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS telegram_chat_id VARCHAR(50) NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS telegram_username VARCHAR(100) NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS is_telegram_alerts_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS is_alerts_enabled BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE users
  ADD INDEX idx_users_telegram_chat_id (telegram_chat_id);

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS target_role ENUM('seeker', 'employer', 'admin') NULL DEFAULT NULL;

ALTER TABLE notification_preferences
  ADD COLUMN IF NOT EXISTS telegram_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS application_updates BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS interview_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS matching_job_recommendations BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS chat_messages BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS sms_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS notification_dispatch_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  log_kind ENUM('delivery', 'failure', 'dispatch_lock') NOT NULL,
  event_key VARCHAR(120) NULL,
  recipient_role ENUM('seeker', 'employer', 'admin') NULL,
  recipient_id VARCHAR(50) NULL,
  event_type VARCHAR(60) NULL,
  title VARCHAR(150) NULL,
  delivered BOOLEAN NOT NULL DEFAULT FALSE,
  error_code VARCHAR(60) NULL,
  payload JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_dispatch_event_key (event_key),
  INDEX idx_dispatch_logs_kind_created (log_kind, created_at),
  INDEX idx_dispatch_logs_event_type (event_type),
  INDEX idx_dispatch_logs_recipient (recipient_id, created_at)
);

CREATE TABLE IF NOT EXISTS telegram_auth_tokens (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_type ENUM('link_verification', 'bot_link', 'admin_sso') NOT NULL,
  user_token_slot TINYINT GENERATED ALWAYS AS (
    CASE WHEN token_type = 'admin_sso' THEN NULL ELSE 1 END
  ) STORED,
  token_hash CHAR(64) NOT NULL,
  chat_id VARCHAR(50) NULL,
  telegram_username VARCHAR(100) NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_telegram_user_token_type (user_id, token_type, user_token_slot),
  UNIQUE KEY uq_telegram_token_hash (token_type, token_hash),
  INDEX idx_telegram_tokens_expiry (expires_at)
);

CREATE TABLE IF NOT EXISTS telegram_events (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  event_type ENUM('deadline_reminder', 'candidate_match', 'admin_daily_stats') NOT NULL,
  event_key VARCHAR(120) NOT NULL,
  user_id INT NULL,
  job_id INT NULL,
  event_date DATE NULL,
  status ENUM('sending', 'sent', 'failed') NULL,
  locked_at DATETIME NULL,
  sent_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  UNIQUE KEY uq_telegram_event_identity (event_type, event_key),
  INDEX idx_telegram_events_job_date (event_type, job_id, event_date),
  INDEX idx_telegram_events_user_job (event_type, user_id, job_id),
  INDEX idx_telegram_events_date_status (event_type, event_date, status)
);
