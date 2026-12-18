-- Run in phpMyAdmin with the job_matching database selected.
-- Existing employer_messages rows are copied once, preserving their IDs in a
-- temporary mapping table until all copied rows have been verified.
USE job_matching;

CREATE TABLE IF NOT EXISTS conversations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  job_id INT NULL,
  employer_id INT NOT NULL,
  job_seeker_id INT NOT NULL,
  subject VARCHAR(255) NULL,
  status ENUM('active', 'archived', 'closed') NOT NULL DEFAULT 'active',
  last_message_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE SET NULL,
  FOREIGN KEY (employer_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (job_seeker_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_participants (employer_id, job_seeker_id),
  INDEX idx_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  conversation_id INT NOT NULL,
  sender_id INT NOT NULL,
  receiver_id INT NULL,
  message_text TEXT NOT NULL,
  attachment_url VARCHAR(255) NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_conversation_id (conversation_id),
  INDEX idx_sender_id (sender_id),
  INDEX idx_receiver_id (receiver_id),
  INDEX idx_message_created_at (created_at),
  INDEX idx_is_read (is_read)
) ENGINE=InnoDB;

DROP PROCEDURE IF EXISTS migrate_employer_messages_to_conversations;
DELIMITER //
CREATE PROCEDURE migrate_employer_messages_to_conversations()
BEGIN
  DECLARE v_legacy_table_exists INT DEFAULT 0;
  DECLARE v_invalid_participants INT DEFAULT 0;
  DECLARE v_unmapped_messages INT DEFAULT 0;
  DECLARE v_orphan_receivers INT DEFAULT 0;
  DECLARE v_user_id_type VARCHAR(64) DEFAULT NULL;
  DECLARE v_job_id_type VARCHAR(64) DEFAULT NULL;
  DECLARE v_conversation_id_type VARCHAR(64) DEFAULT NULL;
  DECLARE v_message_id_type VARCHAR(64) DEFAULT NULL;
  DECLARE v_message_conversation_id_type VARCHAR(64) DEFAULT NULL;
  DECLARE v_sender_id_type VARCHAR(64) DEFAULT NULL;
  DECLARE v_receiver_id_type VARCHAR(64) DEFAULT NULL;
  DECLARE v_legacy_id_type VARCHAR(64) DEFAULT NULL;
  DECLARE v_legacy_employer_id_type VARCHAR(64) DEFAULT NULL;
  DECLARE v_legacy_candidate_id_type VARCHAR(64) DEFAULT NULL;
  DECLARE v_receiver_fk_count INT DEFAULT 0;
  DECLARE v_any_receiver_fk_count INT DEFAULT 0;
  DECLARE v_expected_fk_count INT DEFAULT 0;
  DECLARE v_last_id INT DEFAULT 0;
  DECLARE v_source_id INT DEFAULT NULL;
  DECLARE v_employer_id INT DEFAULT NULL;
  DECLARE v_candidate_id INT DEFAULT NULL;
  DECLARE v_subject VARCHAR(200) DEFAULT NULL;
  DECLARE v_body TEXT DEFAULT NULL;
  DECLARE v_is_read BOOLEAN DEFAULT FALSE;
  DECLARE v_created_at TIMESTAMP DEFAULT NULL;
  DECLARE v_conversation_id INT DEFAULT NULL;
  DECLARE v_message_id INT DEFAULT NULL;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF DATABASE() <> 'job_matching' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Select the job_matching database before running this migration.';
  END IF;

  SELECT COLUMN_TYPE INTO v_user_id_type
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'id';
  SELECT COLUMN_TYPE INTO v_job_id_type
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jobs' AND COLUMN_NAME = 'id';
  SELECT COLUMN_TYPE INTO v_conversation_id_type
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'conversations' AND COLUMN_NAME = 'id';
  SELECT COLUMN_TYPE INTO v_message_id_type
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'id';
  SELECT COLUMN_TYPE INTO v_message_conversation_id_type
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'conversation_id';
  SELECT COLUMN_TYPE INTO v_sender_id_type
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'sender_id';
  SELECT COLUMN_TYPE INTO v_receiver_id_type
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'receiver_id';
  IF v_user_id_type IS NULL OR v_job_id_type IS NULL
    OR v_conversation_id_type IS NULL OR v_message_id_type IS NULL
    OR v_message_conversation_id_type IS NULL OR v_sender_id_type IS NULL
    OR v_receiver_id_type IS NULL
    OR REPLACE(v_user_id_type, '(11)', '') <> 'int'
    OR REPLACE(v_job_id_type, '(11)', '') <> 'int'
    OR REPLACE(v_conversation_id_type, '(11)', '') <> 'int'
    OR REPLACE(v_message_id_type, '(11)', '') <> 'int'
    OR REPLACE(v_message_conversation_id_type, '(11)', '') <> 'int'
    OR REPLACE(v_sender_id_type, '(11)', '') <> 'int'
    OR REPLACE(v_receiver_id_type, '(11)', '') <> 'int'
    OR v_user_id_type <> v_job_id_type
    OR v_user_id_type <> v_conversation_id_type
    OR v_message_conversation_id_type <> v_conversation_id_type
    OR v_sender_id_type <> v_user_id_type
    OR v_receiver_id_type <> v_user_id_type THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Messaging migration stopped: users, jobs, conversations, and messages ID types must all match as INT.';
  END IF;

  SELECT COUNT(*) INTO v_receiver_fk_count
  FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE k
  JOIN INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS r
    ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
    AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
  WHERE k.CONSTRAINT_SCHEMA = DATABASE()
    AND k.TABLE_NAME = 'messages'
    AND k.COLUMN_NAME = 'receiver_id'
    AND k.REFERENCED_TABLE_NAME = 'users'
    AND k.REFERENCED_COLUMN_NAME = 'id'
    AND r.DELETE_RULE = 'SET NULL';
  SELECT COUNT(*) INTO v_any_receiver_fk_count
  FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'messages'
    AND COLUMN_NAME = 'receiver_id'
    AND REFERENCED_TABLE_NAME IS NOT NULL;
  IF v_any_receiver_fk_count > 1
    OR (v_any_receiver_fk_count = 1 AND v_receiver_fk_count = 0) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Messaging migration stopped: messages.receiver_id has an unexpected or conflicting foreign key.';
  END IF;
  IF v_any_receiver_fk_count = 0 THEN
    SELECT COUNT(*) INTO v_orphan_receivers
    FROM messages m
    LEFT JOIN users u ON u.id = m.receiver_id
    WHERE m.receiver_id IS NOT NULL AND u.id IS NULL;
    IF v_orphan_receivers > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Messaging migration stopped: existing messages contain receiver IDs with no users row.';
    END IF;
    ALTER TABLE messages
      ADD CONSTRAINT fk_messages_receiver
      FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE SET NULL;
  END IF;

  SELECT COUNT(*) INTO v_expected_fk_count
  FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE k
  JOIN INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS r
    ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
    AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
  WHERE k.CONSTRAINT_SCHEMA = DATABASE()
    AND (
      (k.TABLE_NAME = 'conversations' AND k.COLUMN_NAME = 'job_id'
        AND k.REFERENCED_TABLE_NAME = 'jobs' AND k.REFERENCED_COLUMN_NAME = 'id'
        AND r.DELETE_RULE = 'SET NULL')
      OR (k.TABLE_NAME = 'conversations' AND k.COLUMN_NAME = 'employer_id'
        AND k.REFERENCED_TABLE_NAME = 'users' AND k.REFERENCED_COLUMN_NAME = 'id'
        AND r.DELETE_RULE = 'CASCADE')
      OR (k.TABLE_NAME = 'conversations' AND k.COLUMN_NAME = 'job_seeker_id'
        AND k.REFERENCED_TABLE_NAME = 'users' AND k.REFERENCED_COLUMN_NAME = 'id'
        AND r.DELETE_RULE = 'CASCADE')
      OR (k.TABLE_NAME = 'messages' AND k.COLUMN_NAME = 'conversation_id'
        AND k.REFERENCED_TABLE_NAME = 'conversations' AND k.REFERENCED_COLUMN_NAME = 'id'
        AND r.DELETE_RULE = 'CASCADE')
      OR (k.TABLE_NAME = 'messages' AND k.COLUMN_NAME = 'sender_id'
        AND k.REFERENCED_TABLE_NAME = 'users' AND k.REFERENCED_COLUMN_NAME = 'id'
        AND r.DELETE_RULE = 'CASCADE')
      OR (k.TABLE_NAME = 'messages' AND k.COLUMN_NAME = 'receiver_id'
        AND k.REFERENCED_TABLE_NAME = 'users' AND k.REFERENCED_COLUMN_NAME = 'id'
        AND r.DELETE_RULE = 'SET NULL')
    );
  IF v_expected_fk_count <> 6 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Messaging migration stopped: required conversations/messages foreign keys are missing or inconsistent.';
  END IF;

  SELECT COUNT(*) INTO v_legacy_table_exists
  FROM INFORMATION_SCHEMA.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_messages';
  IF v_legacy_table_exists = 0 THEN
    DROP TABLE IF EXISTS employer_message_migration_map;
  ELSE
    SELECT COLUMN_TYPE INTO v_legacy_id_type
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_messages' AND COLUMN_NAME = 'id';
    SELECT COLUMN_TYPE INTO v_legacy_employer_id_type
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_messages' AND COLUMN_NAME = 'employerId';
    SELECT COLUMN_TYPE INTO v_legacy_candidate_id_type
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_messages' AND COLUMN_NAME = 'candidateId';
    IF v_legacy_id_type IS NULL OR v_legacy_employer_id_type IS NULL
      OR v_legacy_candidate_id_type IS NULL
      OR REPLACE(v_legacy_id_type, '(11)', '') <> 'int'
      OR v_legacy_employer_id_type <> v_user_id_type
      OR v_legacy_candidate_id_type <> v_user_id_type THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: legacy employer_messages columns do not match the canonical INT identifiers.';
    END IF;

    SELECT COUNT(*) INTO v_invalid_participants
    FROM employer_messages legacy
    LEFT JOIN users employer ON employer.id = legacy.employerId
    LEFT JOIN users candidate ON candidate.id = legacy.candidateId
    WHERE employer.id IS NULL OR candidate.id IS NULL;
    IF v_invalid_participants > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: employer_messages has orphan participants. Correct or archive those rows before retrying.';
    END IF;

    SELECT COUNT(*) INTO v_invalid_participants
    FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND REFERENCED_TABLE_NAME = 'employer_messages'
      AND TABLE_NAME <> 'employer_messages';
    IF v_invalid_participants > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: another table has a foreign key to employer_messages.';
    END IF;

    CREATE TABLE IF NOT EXISTS employer_message_migration_map (
      legacy_message_id INT NOT NULL PRIMARY KEY,
      conversation_id INT NOT NULL,
      message_id INT NOT NULL,
      UNIQUE KEY uq_migrated_message_id (message_id)
    ) ENGINE=InnoDB;

    START TRANSACTION;
    SET v_last_id = 0;
    message_migration_loop: LOOP
      SELECT MIN(legacy.id) INTO v_source_id
      FROM employer_messages legacy
      WHERE legacy.id > v_last_id;
      IF v_source_id IS NULL THEN
        LEAVE message_migration_loop;
      END IF;

      SELECT legacy.employerId, legacy.candidateId, legacy.subject,
             legacy.body, COALESCE(legacy.isRead, FALSE), legacy.createdAt
      INTO v_employer_id, v_candidate_id, v_subject, v_body, v_is_read, v_created_at
      FROM employer_messages legacy
      WHERE legacy.id = v_source_id;

      SET v_conversation_id = NULL;
      SELECT MIN(c.id) INTO v_conversation_id
      FROM conversations c
      WHERE c.employer_id = v_employer_id
        AND c.job_seeker_id = v_candidate_id
        AND c.subject <=> v_subject;

      IF v_conversation_id IS NULL THEN
        INSERT INTO conversations
          (job_id, employer_id, job_seeker_id, subject, status, last_message_at)
        VALUES
          (NULL, v_employer_id, v_candidate_id, v_subject, 'active', v_created_at);
        SET v_conversation_id = LAST_INSERT_ID();
      END IF;

      SET v_message_id = NULL;
      SELECT COALESCE(MAX(map.message_id), 0) INTO v_message_id
      FROM employer_message_migration_map map
      WHERE map.legacy_message_id = v_source_id
      LIMIT 1;
      IF v_message_id = 0 THEN
        INSERT INTO messages
          (conversation_id, sender_id, receiver_id, message_text, is_read, created_at)
        VALUES
          (v_conversation_id, v_employer_id, v_candidate_id, v_body, v_is_read, v_created_at);
        SET v_message_id = LAST_INSERT_ID();
        INSERT INTO employer_message_migration_map
          (legacy_message_id, conversation_id, message_id)
        VALUES
          (v_source_id, v_conversation_id, v_message_id);
      END IF;
      SET v_last_id = v_source_id;
    END LOOP;

    UPDATE conversations c
    JOIN (
      SELECT map.conversation_id, MAX(m.created_at) AS latest_message_at
      FROM employer_message_migration_map map
      JOIN messages m ON m.id = map.message_id
      GROUP BY map.conversation_id
    ) latest ON latest.conversation_id = c.id
    SET c.last_message_at = CASE
          WHEN c.last_message_at IS NULL OR c.last_message_at < latest.latest_message_at
            THEN latest.latest_message_at
          ELSE c.last_message_at
        END,
        c.updated_at = GREATEST(c.updated_at, latest.latest_message_at);

    SELECT COUNT(*) INTO v_unmapped_messages
    FROM employer_messages legacy
    LEFT JOIN employer_message_migration_map map ON map.legacy_message_id = legacy.id
    LEFT JOIN messages m ON m.id = map.message_id AND m.conversation_id = map.conversation_id
    LEFT JOIN conversations c ON c.id = map.conversation_id
    WHERE map.legacy_message_id IS NULL OR m.id IS NULL OR c.id IS NULL
      OR m.sender_id <> legacy.employerId
      OR NOT (m.receiver_id <=> legacy.candidateId)
      OR NOT (m.message_text <=> legacy.body)
      OR m.is_read <> COALESCE(legacy.isRead, FALSE)
      OR m.created_at <> legacy.createdAt
      OR c.employer_id <> legacy.employerId
      OR c.job_seeker_id <> legacy.candidateId
      OR NOT (c.subject <=> legacy.subject);
    IF v_unmapped_messages > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: one or more employer messages were not copied and verified.';
    END IF;
    COMMIT;

    DROP TABLE employer_messages;
    DROP TABLE employer_message_migration_map;
  END IF;
END//
DELIMITER ;

CALL migrate_employer_messages_to_conversations();
DROP PROCEDURE migrate_employer_messages_to_conversations;
