const authTokensTable = `CREATE TABLE IF NOT EXISTS telegram_auth_tokens (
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
)`;

const eventsTable = `CREATE TABLE IF NOT EXISTS telegram_events (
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
)`;

const legacyTables = [
  'telegram_notification_events',
  'telegram_link_verifications',
  'telegram_bot_link_tokens',
  'telegram_admin_sso_tokens',
  'telegram_candidate_match_events',
  'telegram_admin_daily_stats',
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

async function assertRowsMigrated(db, sourceTable, targetType, sourceKeySql, targetKeySql) {
  const [[result]] = await db.execute(
    `SELECT COUNT(*) AS missing_count
     FROM ${sourceTable} AS source
     LEFT JOIN ${targetKeySql} AS target
       ON target.event_type = '${targetType}'
      AND target.event_key = ${sourceKeySql}
     WHERE target.id IS NULL`,
  );
  if (Number(result.missing_count) > 0) {
    throw new Error(
      `Telegram schema migration stopped safely: ${result.missing_count} rows from ${sourceTable} are missing from telegram_events.`,
    );
  }
}

async function migrateLegacyTelegramTables(db) {
  await db.execute(authTokensTable);
  const [authTokenColumns] = await db.execute(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'telegram_auth_tokens'`,
  );
  const hasUserTokenSlot = authTokenColumns.some(({ COLUMN_NAME: name }) => name === 'user_token_slot');
  if (!hasUserTokenSlot) {
    await db.execute(
      `ALTER TABLE telegram_auth_tokens
       ADD COLUMN user_token_slot TINYINT GENERATED ALWAYS AS (
         CASE WHEN token_type = 'admin_sso' THEN NULL ELSE 1 END
       ) STORED`,
    );
  }
  const [[authTokenIndex]] = await db.execute(
    `SELECT GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS indexed_columns
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'telegram_auth_tokens'
       AND INDEX_NAME = 'uq_telegram_user_token_type'`,
  );
  if (authTokenIndex?.indexed_columns === 'user_id,token_type') {
    const [[migrationIndex]] = await db.execute(
      `SELECT 1 AS present
       FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'telegram_auth_tokens'
         AND INDEX_NAME = 'idx_telegram_auth_user_migration'
       LIMIT 1`,
    );
    if (!migrationIndex) {
      await db.execute(
        'ALTER TABLE telegram_auth_tokens ADD INDEX idx_telegram_auth_user_migration (user_id)',
      );
    }
    await db.execute('ALTER TABLE telegram_auth_tokens DROP INDEX uq_telegram_user_token_type');
  }
  if (authTokenIndex?.indexed_columns !== 'user_id,token_type,user_token_slot') {
    await db.execute(
      `ALTER TABLE telegram_auth_tokens
       ADD UNIQUE KEY uq_telegram_user_token_type (user_id, token_type, user_token_slot)`,
    );
  }
  const [[migrationIndex]] = await db.execute(
    `SELECT 1 AS present
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'telegram_auth_tokens'
       AND INDEX_NAME = 'idx_telegram_auth_user_migration'
     LIMIT 1`,
  );
  if (migrationIndex) {
    await db.execute('ALTER TABLE telegram_auth_tokens DROP INDEX idx_telegram_auth_user_migration');
  }
  await db.execute(eventsTable);

  if (await tableExists(db, 'telegram_link_verifications')) {
    await db.execute(
      `INSERT INTO telegram_auth_tokens
        (user_id, token_type, token_hash, chat_id, telegram_username, attempts, expires_at, created_at)
       SELECT user_id, 'link_verification', code_hash, chat_id, telegram_username,
              attempts, expires_at, requested_at
       FROM telegram_link_verifications
       ON DUPLICATE KEY UPDATE token_hash = VALUES(token_hash),
         chat_id = VALUES(chat_id), telegram_username = VALUES(telegram_username),
         attempts = VALUES(attempts), expires_at = VALUES(expires_at),
         created_at = VALUES(created_at)`,
    );
  }

  if (await tableExists(db, 'telegram_bot_link_tokens')) {
    await db.execute(
      `INSERT INTO telegram_auth_tokens
        (user_id, token_type, token_hash, expires_at, created_at)
       SELECT user_id, 'bot_link', token_hash, expires_at, created_at
       FROM telegram_bot_link_tokens
       ON DUPLICATE KEY UPDATE token_hash = VALUES(token_hash),
         expires_at = VALUES(expires_at), created_at = VALUES(created_at)`,
    );
  }

  if (await tableExists(db, 'telegram_admin_sso_tokens')) {
    await db.execute(
      `INSERT INTO telegram_auth_tokens
        (user_id, token_type, token_hash, expires_at, created_at)
       SELECT user_id, 'admin_sso', token_hash, expires_at, created_at
       FROM telegram_admin_sso_tokens
       ON DUPLICATE KEY UPDATE token_hash = VALUES(token_hash),
         expires_at = VALUES(expires_at), created_at = VALUES(created_at)`,
    );
  }

  if (await tableExists(db, 'telegram_notification_events')) {
    await db.execute(
      `INSERT IGNORE INTO telegram_events
        (event_type, event_key, job_id, event_date, created_at)
       SELECT 'deadline_reminder',
              CONCAT('job:', job_id, ':deadline:', DATE_FORMAT(event_date, '%Y-%m-%d')),
              job_id, event_date, created_at
       FROM telegram_notification_events`,
    );
  }

  if (await tableExists(db, 'telegram_candidate_match_events')) {
    await db.execute(
      `INSERT IGNORE INTO telegram_events
        (event_type, event_key, user_id, job_id, created_at)
       SELECT 'candidate_match',
              CONCAT('user:', user_id, ':job:', job_id),
              user_id, job_id, created_at
       FROM telegram_candidate_match_events`,
    );
  }

  if (await tableExists(db, 'telegram_admin_daily_stats')) {
    await db.execute(
      `INSERT INTO telegram_events
        (event_type, event_key, event_date, status, locked_at, sent_at)
       SELECT 'admin_daily_stats', DATE_FORMAT(stat_date, '%Y-%m-%d'),
              stat_date, status, locked_at, sent_at
       FROM telegram_admin_daily_stats
       ON DUPLICATE KEY UPDATE status = VALUES(status),
         locked_at = VALUES(locked_at), sent_at = VALUES(sent_at)`,
    );
  }

  if (await tableExists(db, 'telegram_notification_events')) {
    await assertRowsMigrated(
      db,
      'telegram_notification_events',
      'deadline_reminder',
      "CONCAT('job:', source.job_id, ':deadline:', DATE_FORMAT(source.event_date, '%Y-%m-%d'))",
      'telegram_events',
    );
  }
  if (await tableExists(db, 'telegram_candidate_match_events')) {
    await assertRowsMigrated(
      db,
      'telegram_candidate_match_events',
      'candidate_match',
      "CONCAT('user:', source.user_id, ':job:', source.job_id)",
      'telegram_events',
    );
  }
  if (await tableExists(db, 'telegram_admin_daily_stats')) {
    const [[result]] = await db.execute(
      `SELECT COUNT(*) AS missing_count
       FROM telegram_admin_daily_stats AS source
       LEFT JOIN telegram_events AS target
         ON target.event_type = 'admin_daily_stats'
        AND target.event_date = source.stat_date
       WHERE target.id IS NULL`,
    );
    if (Number(result.missing_count) > 0) {
      throw new Error(
        `Telegram schema migration stopped safely: ${result.missing_count} daily-stat rows are missing from telegram_events.`,
      );
    }
  }

  const authSources = [
    ['telegram_link_verifications', 'link_verification', 'code_hash'],
    ['telegram_bot_link_tokens', 'bot_link', 'token_hash'],
    ['telegram_admin_sso_tokens', 'admin_sso', 'token_hash'],
  ];
  for (const [sourceTable, tokenType, hashColumn] of authSources) {
    if (!await tableExists(db, sourceTable)) continue;
    const [[result]] = await db.execute(
      `SELECT COUNT(*) AS missing_count
       FROM ${sourceTable} AS source
       LEFT JOIN telegram_auth_tokens AS target
         ON target.user_id = source.user_id
        AND target.token_type = ?
        AND target.token_hash = source.${hashColumn}
       WHERE target.id IS NULL`,
      [tokenType],
    );
    if (Number(result.missing_count) > 0) {
      throw new Error(
        `Telegram schema migration stopped safely: ${result.missing_count} rows from ${sourceTable} are missing from telegram_auth_tokens.`,
      );
    }
  }

  const existingLegacyTables = [];
  for (const tableName of legacyTables) {
    if (await tableExists(db, tableName)) existingLegacyTables.push(tableName);
  }
  if (existingLegacyTables.length) {
    await db.execute(`DROP TABLE ${existingLegacyTables.join(', ')}`);
    console.log(`Migrated Telegram data and removed legacy tables: ${existingLegacyTables.join(', ')}`);
  }
}

module.exports = { migrateLegacyTelegramTables };
