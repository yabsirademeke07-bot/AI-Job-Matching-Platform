const notificationsTable = `CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  type VARCHAR(40) NOT NULL DEFAULT 'SYSTEM',
  title VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  reference_type VARCHAR(40) DEFAULT NULL,
  reference_id INT DEFAULT NULL,
  related_job_id INT NULL,
  related_application_id INT NULL,
  related_user_id INT NULL,
  is_read BOOLEAN DEFAULT FALSE,
  read_at TIMESTAMP NULL DEFAULT NULL,
  action_url VARCHAR(255),
  target_role ENUM('seeker', 'employer', 'admin') NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (related_job_id) REFERENCES jobs(id) ON DELETE SET NULL,
  FOREIGN KEY (related_application_id) REFERENCES applications(id) ON DELETE SET NULL,
  FOREIGN KEY (related_user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_user_role_unread (user_id, target_role, is_read),
  INDEX idx_notifications_created (created_at),
  INDEX idx_notifications_reference (reference_type, reference_id),
  INDEX idx_type (type)
)`;

const preferencesTable = `CREATE TABLE IF NOT EXISTS notification_preferences (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  email_job_matches BOOLEAN DEFAULT TRUE,
  email_application_updates BOOLEAN DEFAULT TRUE,
  email_messages BOOLEAN DEFAULT TRUE,
  email_interviews BOOLEAN DEFAULT TRUE,
  email_ai_recommendations BOOLEAN DEFAULT TRUE,
  push_notifications_enabled BOOLEAN DEFAULT TRUE,
  daily_digest BOOLEAN DEFAULT FALSE,
  telegram_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  application_updates BOOLEAN NOT NULL DEFAULT TRUE,
  interview_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  matching_job_recommendations BOOLEAN NOT NULL DEFAULT FALSE,
  chat_messages BOOLEAN NOT NULL DEFAULT TRUE,
  sms_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
)`;

const dispatchLogsTable = `CREATE TABLE IF NOT EXISTS notification_dispatch_logs (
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
)`;

const legacyTables = [
  'employer_notifications',
  'sms_notification_preferences',
  'notification_logs',
  'notification_failure_logs',
  'dispatched_events',
];

async function tableExists(db, tableName) {
  const [[row]] = await db.execute(
    `SELECT 1 AS present
     FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
     LIMIT 1`,
    [tableName],
  );
  return Boolean(row);
}

async function getColumns(db, tableName) {
  const [rows] = await db.execute(
    `SELECT COLUMN_NAME, COLUMN_TYPE
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [tableName],
  );
  return new Map(rows.map(({ COLUMN_NAME, COLUMN_TYPE }) => [COLUMN_NAME, COLUMN_TYPE]));
}

async function ensureUniqueUserPreferenceIndex(db) {
  const [[index]] = await db.execute(
    `SELECT INDEX_NAME
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'notification_preferences'
       AND NON_UNIQUE = 0
     GROUP BY INDEX_NAME
     HAVING COUNT(*) = 1 AND MAX(COLUMN_NAME = 'user_id') = 1
     LIMIT 1`,
  );
  if (!index) {
    const [[duplicate]] = await db.execute(
      `SELECT user_id, COUNT(*) AS row_count
       FROM notification_preferences
       GROUP BY user_id
       HAVING COUNT(*) > 1
       LIMIT 1`,
    );
    if (duplicate) {
      throw new Error(
        `Cannot consolidate SMS preferences safely: notification_preferences contains ${duplicate.row_count} rows for user ${duplicate.user_id}. Resolve duplicates before adding the required unique user_id key.`,
      );
    }
    await db.execute(
      'ALTER TABLE notification_preferences ADD UNIQUE KEY uq_notification_preferences_user (user_id)',
    );
  }
}

async function ensureNotificationRoleIndex(db) {
  const [[index]] = await db.execute(
    `SELECT 1 AS present
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'notifications'
       AND INDEX_NAME = 'idx_user_role_unread'
     LIMIT 1`,
  );
  if (!index) {
    await db.execute(
      'CREATE INDEX idx_user_role_unread ON notifications (user_id, target_role, is_read)',
    );
  }
}

async function assertMigrated(db, sourceTable, logKind, keyPrefix) {
  const [[result]] = await db.execute(
    `SELECT COUNT(*) AS missing_count
     FROM ${sourceTable} AS source
     LEFT JOIN notification_dispatch_logs AS target
       ON target.log_kind = ?
      AND target.event_key = CONCAT(?, source.id)
     WHERE target.id IS NULL`,
    [logKind, keyPrefix],
  );
  if (Number(result.missing_count) > 0) {
    throw new Error(
      `Notification migration stopped safely: ${result.missing_count} rows from ${sourceTable} are missing from notification_dispatch_logs.`,
    );
  }
}

async function migrateLegacyNotificationTables(db) {
  await db.execute(notificationsTable);
  await db.execute(preferencesTable);
  await db.execute(dispatchLogsTable);

  const notificationColumns = await getColumns(db, 'notifications');
  if (!notificationColumns.has('target_role')) {
    await db.execute(
      "ALTER TABLE notifications ADD COLUMN target_role ENUM('seeker', 'employer', 'admin') NULL DEFAULT NULL",
    );
  }
  const notificationType = notificationColumns.get('type') || '';
  if (notificationType.startsWith('enum(')) {
    await db.execute(
      "ALTER TABLE notifications MODIFY COLUMN type VARCHAR(40) NOT NULL DEFAULT 'SYSTEM'",
    );
  }
  await ensureNotificationRoleIndex(db);

  const preferenceColumns = await getColumns(db, 'notification_preferences');
  if (!preferenceColumns.has('sms_alerts_enabled')) {
    await db.execute(
      'ALTER TABLE notification_preferences ADD COLUMN sms_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE',
    );
  }
  await ensureUniqueUserPreferenceIndex(db);

  if (await tableExists(db, 'sms_notification_preferences')) {
    await db.execute(
      `INSERT INTO notification_preferences (user_id, sms_alerts_enabled)
       SELECT user_id, sms_alerts_enabled FROM sms_notification_preferences
       ON DUPLICATE KEY UPDATE sms_alerts_enabled = VALUES(sms_alerts_enabled)`,
    );
    const [[result]] = await db.execute(
      `SELECT COUNT(*) AS missing_count
       FROM sms_notification_preferences AS source
       LEFT JOIN notification_preferences AS target
         ON target.user_id = source.user_id
        AND target.sms_alerts_enabled = source.sms_alerts_enabled
       WHERE target.user_id IS NULL`,
    );
    if (Number(result.missing_count) > 0) {
      throw new Error(
        `Notification migration stopped safely: ${result.missing_count} SMS preference rows are missing or differ in notification_preferences.`,
      );
    }
  }

  const notificationsNow = await getColumns(db, 'notifications');
  if (notificationsNow.has('target_role')) {
    await db.execute(
      `UPDATE notifications n
       JOIN users u ON u.id = n.user_id
       SET n.target_role = CASE
         WHEN LOWER(REPLACE(REPLACE(u.role, '-', '_'), ' ', '_'))
           IN ('employer', 'company', 'recruiter') THEN 'employer'
         WHEN LOWER(REPLACE(REPLACE(u.role, '-', '_'), ' ', '_'))
           IN ('admin', 'super_admin', 'superadmin') THEN 'admin'
         ELSE 'seeker'
       END
       WHERE n.target_role IS NULL`,
    );
  }

  if (await tableExists(db, 'employer_notifications')) {
    await db.execute(
      `INSERT INTO notifications
        (user_id, type, title, message, reference_type, reference_id,
         related_job_id, related_application_id, is_read, read_at, action_url,
         target_role, created_at)
       SELECT source.employerId, 'SYSTEM', source.title, source.body,
              'EMPLOYER_NOTIFICATION', source.id,
              NULLIF(source.related_job_id, 0), NULLIF(source.related_application_id, 0),
              COALESCE(source.isRead, FALSE),
              CASE WHEN COALESCE(source.isRead, FALSE) THEN source.createdAt ELSE NULL END,
              CASE WHEN NULLIF(source.related_job_id, 0) IS NOT NULL THEN '/employer/jobs' ELSE NULL END,
              'employer', source.createdAt
       FROM employer_notifications AS source
       WHERE NOT EXISTS (
         SELECT 1 FROM notifications AS target
         WHERE target.target_role = 'employer'
           AND target.reference_type = 'EMPLOYER_NOTIFICATION'
           AND target.reference_id = source.id
       )`,
    );
    const [[result]] = await db.execute(
      `SELECT COUNT(*) AS missing_count
       FROM employer_notifications AS source
       LEFT JOIN notifications AS target
         ON target.target_role = 'employer'
        AND target.reference_type = 'EMPLOYER_NOTIFICATION'
        AND target.reference_id = source.id
       WHERE target.id IS NULL`,
    );
    if (Number(result.missing_count) > 0) {
      throw new Error(
        `Notification migration stopped safely: ${result.missing_count} employer notification rows are missing from notifications.`,
      );
    }
  }

  if (await tableExists(db, 'notification_logs')) {
    await db.execute(
      `INSERT IGNORE INTO notification_dispatch_logs
        (log_kind, event_key, recipient_role, recipient_id, event_type, title, delivered, created_at)
       SELECT 'delivery', CONCAT('legacy:delivery:', id), recipient_role,
              recipient_chat_id, event_type, title, delivered, sent_at
       FROM notification_logs`,
    );
    await assertMigrated(db, 'notification_logs', 'delivery', 'legacy:delivery:');
  }

  if (await tableExists(db, 'notification_failure_logs')) {
    await db.execute(
      `INSERT IGNORE INTO notification_dispatch_logs
        (log_kind, event_key, recipient_id, event_type, delivered, error_code, payload, created_at)
       SELECT 'failure', CONCAT('legacy:failure:', id), recipient_id,
              event_type, FALSE, error_code, payload, created_at
       FROM notification_failure_logs`,
    );
    await assertMigrated(db, 'notification_failure_logs', 'failure', 'legacy:failure:');
  }

  if (await tableExists(db, 'dispatched_events')) {
    await db.execute(
      `INSERT IGNORE INTO notification_dispatch_logs
        (log_kind, event_key, recipient_id, delivered, created_at)
       SELECT 'dispatch_lock', event_key, recipient_id, FALSE, dispatched_at
       FROM dispatched_events`,
    );
    const [[result]] = await db.execute(
      `SELECT COUNT(*) AS missing_count
       FROM dispatched_events AS source
       LEFT JOIN notification_dispatch_logs AS target
         ON target.log_kind = 'dispatch_lock'
        AND target.event_key = source.event_key
        AND target.recipient_id = source.recipient_id
       WHERE target.id IS NULL`,
    );
    if (Number(result.missing_count) > 0) {
      throw new Error(
        `Notification migration stopped safely: ${result.missing_count} dispatch locks are missing from notification_dispatch_logs.`,
      );
    }
  }

  const existingLegacyTables = [];
  for (const tableName of legacyTables) {
    if (await tableExists(db, tableName)) existingLegacyTables.push(tableName);
  }
  if (existingLegacyTables.length) {
    await db.execute(`DROP TABLE ${existingLegacyTables.join(', ')}`);
    console.log(`Migrated notification data and removed legacy tables: ${existingLegacyTables.join(', ')}`);
  }
}

module.exports = { migrateLegacyNotificationTables };
