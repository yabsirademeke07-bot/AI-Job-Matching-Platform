-- Run this script in phpMyAdmin with job_matching selected.
-- It preserves existing company_profiles values and only drops legacy tables
-- after all source rows have been verified as copied.
DROP PROCEDURE IF EXISTS consolidate_company_profile_tables;
DELIMITER //
CREATE PROCEDURE consolidate_company_profile_tables()
BEGIN
  DECLARE v_table_exists INT DEFAULT 0;
  DECLARE v_invalid_rows INT DEFAULT 0;
  DECLARE v_duplicate_users INT DEFAULT 0;
  DECLARE v_missing_profiles INT DEFAULT 0;
  DECLARE v_external_foreign_keys INT DEFAULT 0;
  DECLARE v_household_rows INT DEFAULT 0;
  DECLARE v_unique_employer_key INT DEFAULT 0;
  DECLARE v_correct_employer_foreign_key INT DEFAULT 0;
  DECLARE v_existing_employer_foreign_keys INT DEFAULT 0;
  DECLARE v_foreign_key_name VARCHAR(64) DEFAULT NULL;
  DECLARE v_employer_column_type VARCHAR(64) DEFAULT NULL;
  DECLARE v_user_column_type VARCHAR(64) DEFAULT NULL;
  DECLARE v_reviewer_foreign_key INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF DATABASE() <> 'job_matching' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Select the job_matching database before running this migration.';
  END IF;

  ALTER TABLE company_profiles
    ADD COLUMN IF NOT EXISTS mission TEXT NULL,
    ADD COLUMN IF NOT EXISTS vision TEXT NULL,
    ADD COLUMN IF NOT EXISTS services TEXT NULL,
    ADD COLUMN IF NOT EXISTS culture TEXT NULL,
    ADD COLUMN IF NOT EXISTS benefits TEXT NULL,
    ADD COLUMN IF NOT EXISTS legal_business_name VARCHAR(150) NULL,
    ADD COLUMN IF NOT EXISTS phone_operator VARCHAR(30) NULL,
    ADD COLUMN IF NOT EXISTS email_alerts BOOLEAN NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS matching_alerts BOOLEAN NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS weekly_digest BOOLEAN NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS notification_email VARCHAR(150) NULL,
    ADD COLUMN IF NOT EXISTS team_permissions JSON NULL,
    ADD COLUMN IF NOT EXISTS workspace_preferences JSON NULL,
    ADD COLUMN IF NOT EXISTS verification_document_url VARCHAR(255) NULL,
    ADD COLUMN IF NOT EXISTS verification_requested_at TIMESTAMP NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS verification_reviewed_at TIMESTAMP NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS verification_reviewed_by INT NULL DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS verification_rejection_reason TEXT NULL;

  SELECT COUNT(*) INTO v_unique_employer_key
  FROM (
    SELECT INDEX_NAME
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'company_profiles'
      AND NON_UNIQUE = 0
    GROUP BY INDEX_NAME
    HAVING COUNT(*) = 1 AND MAX(COLUMN_NAME = 'employer_id') = 1
  ) employer_keys;
  IF v_unique_employer_key = 0 THEN
    ALTER TABLE company_profiles
      ADD UNIQUE KEY uq_company_profiles_employer (employer_id);
  END IF;

  SELECT COLUMN_TYPE INTO v_employer_column_type
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'company_profiles'
    AND COLUMN_NAME = 'employer_id';
  SELECT COLUMN_TYPE INTO v_user_column_type
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'id';
  IF v_employer_column_type IS NULL OR v_employer_column_type <> v_user_column_type THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: company_profiles.employer_id must match users.id.';
  END IF;

  SELECT COUNT(*) INTO v_correct_employer_foreign_key
  FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE k
  JOIN INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS r
    ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
    AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
  WHERE k.CONSTRAINT_SCHEMA = DATABASE()
    AND k.TABLE_NAME = 'company_profiles'
    AND k.COLUMN_NAME = 'employer_id'
    AND k.REFERENCED_TABLE_NAME = 'users'
    AND k.REFERENCED_COLUMN_NAME = 'id'
    AND r.DELETE_RULE = 'CASCADE';
  IF v_correct_employer_foreign_key = 0 THEN
    SELECT COUNT(*) INTO v_invalid_rows
    FROM company_profiles cp
    LEFT JOIN users u ON u.id = cp.employer_id
    WHERE u.id IS NULL;
    IF v_invalid_rows > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: company profiles reference missing users.';
    END IF;

    SELECT COUNT(*) INTO v_existing_employer_foreign_keys
    FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'company_profiles'
      AND COLUMN_NAME = 'employer_id'
      AND REFERENCED_TABLE_NAME IS NOT NULL;
    IF v_existing_employer_foreign_keys > 1 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: multiple employer_id foreign keys need manual review.';
    END IF;

    SELECT CONSTRAINT_NAME INTO v_foreign_key_name
    FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'company_profiles'
      AND COLUMN_NAME = 'employer_id'
      AND REFERENCED_TABLE_NAME IS NOT NULL
    LIMIT 1;
    IF v_foreign_key_name IS NOT NULL THEN
      SET @drop_employer_fk_sql = CONCAT(
        'ALTER TABLE company_profiles DROP FOREIGN KEY `',
        REPLACE(v_foreign_key_name, '`', '``'),
        '`'
      );
      PREPARE drop_employer_fk_statement FROM @drop_employer_fk_sql;
      EXECUTE drop_employer_fk_statement;
      DEALLOCATE PREPARE drop_employer_fk_statement;
    END IF;

    ALTER TABLE company_profiles
      ADD CONSTRAINT fk_company_profiles_employer
      FOREIGN KEY (employer_id) REFERENCES users(id) ON DELETE CASCADE;
  END IF;

  UPDATE company_profiles cp
  LEFT JOIN users reviewer ON reviewer.id = cp.verification_reviewed_by
  SET cp.verification_reviewed_by = NULL
  WHERE cp.verification_reviewed_by IS NOT NULL AND reviewer.id IS NULL;

  SELECT COUNT(*) INTO v_reviewer_foreign_key
  FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'company_profiles'
    AND COLUMN_NAME = 'verification_reviewed_by'
    AND REFERENCED_TABLE_NAME = 'users'
    AND REFERENCED_COLUMN_NAME = 'id';
  IF v_reviewer_foreign_key = 0 THEN
    ALTER TABLE company_profiles
      ADD CONSTRAINT fk_company_profiles_verification_reviewer
      FOREIGN KEY (verification_reviewed_by) REFERENCES users(id) ON DELETE SET NULL;
  END IF;

  SELECT COUNT(*) INTO v_external_foreign_keys
  FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND REFERENCED_TABLE_NAME IN (
      'employers', 'employer_settings', 'household_employers',
      'company_verification_requests'
    )
    AND TABLE_NAME NOT IN (
      'employers', 'employer_settings', 'household_employers',
      'company_verification_requests'
    );
  IF v_external_foreign_keys > 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: an external foreign key references a legacy table.';
  END IF;

  SELECT COUNT(*) INTO v_table_exists
  FROM INFORMATION_SCHEMA.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'household_employers';
  IF v_table_exists > 0 THEN
    SELECT COUNT(*) INTO v_household_rows FROM household_employers;
    IF v_household_rows > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: household_employers contains rows that must be reviewed before removal.';
    END IF;
  END IF;

  START TRANSACTION;

  SELECT COUNT(*) INTO v_table_exists
  FROM INFORMATION_SCHEMA.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employers';
  IF v_table_exists > 0 THEN
    SELECT COUNT(*) INTO v_invalid_rows
    FROM employers e
    LEFT JOIN users u ON u.id = COALESCE(e.user_id, e.userId)
    WHERE COALESCE(e.user_id, e.userId) IS NULL OR u.id IS NULL;
    IF v_invalid_rows > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: employers contains users missing from users.';
    END IF;

    SELECT COUNT(*) INTO v_duplicate_users
    FROM (
      SELECT COALESCE(e.user_id, e.userId) AS employer_id
      FROM employers e
      GROUP BY COALESCE(e.user_id, e.userId)
      HAVING COUNT(*) > 1
    ) duplicate_employers;
    IF v_duplicate_users > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: duplicate legacy employer profiles exist for a user.';
    END IF;

    INSERT INTO company_profiles (
      employer_id, company_name, representative_name, representative_title,
      employer_type, work_email, phone, tin_number, trade_license_number,
      trade_license_url, industry, company_size, website, logo_url, description,
      company_summary, mission, vision, services, culture, benefits,
      legal_business_name, phone_operator, location, founded_year, is_verified,
      verification_status, social_media_urls
    )
    SELECT
      COALESCE(e.user_id, e.userId),
      COALESCE(NULLIF(e.company_name, ''), NULLIF(e.companyName, ''), NULLIF(u.full_name, ''), CONCAT('Company ', u.id)),
      COALESCE(NULLIF(e.representative_name, ''), NULLIF(e.full_name, ''), u.full_name),
      COALESCE(NULLIF(e.representative_title, ''), NULLIF(e.job_title, '')),
      'company',
      NULLIF(e.work_email, ''),
      COALESCE(NULLIF(e.phone_number, ''), NULLIF(e.phoneNumber, '')),
      COALESCE(NULLIF(e.tin_number, ''), NULLIF(e.tinNumber, '')),
      NULL,
      COALESCE(NULLIF(e.licenseDocumentUrl, ''), NULLIF(e.trade_license_document, '')),
      NULLIF(e.industry, ''),
      COALESCE(NULLIF(e.company_size, ''), NULLIF(e.companySize, '')),
      NULLIF(e.website, ''),
      COALESCE(NULLIF(e.logo_url, ''), NULLIF(e.logoUrl, '')),
      COALESCE(NULLIF(e.description, ''), NULLIF(e.about_company, '')),
      COALESCE(NULLIF(e.about_company, ''), NULLIF(e.description, '')),
      NULLIF(e.mission, ''),
      NULLIF(e.vision, ''),
      NULLIF(e.services, ''),
      NULLIF(e.culture, ''),
      NULLIF(e.benefits, ''),
      NULLIF(e.legalBusinessName, ''),
      NULLIF(e.phoneOperator, ''),
      COALESCE(NULLIF(e.headquarters_location, ''), NULLIF(e.location, '')),
      e.founded_year,
      COALESCE(e.is_verified, FALSE),
      CASE LOWER(COALESCE(e.verification_status, e.verificationStatus, 'pending'))
        WHEN 'verified' THEN 'verified'
        WHEN 'approved' THEN 'verified'
        WHEN 'rejected' THEN 'rejected'
        ELSE 'pending'
      END,
      CASE
        WHEN e.social_media IS NULL OR TRIM(e.social_media) = '' THEN NULL
        WHEN JSON_VALID(e.social_media) THEN e.social_media
        ELSE JSON_OBJECT('legacy', e.social_media)
      END
    FROM employers e
    INNER JOIN users u ON u.id = COALESCE(e.user_id, e.userId)
    ON DUPLICATE KEY UPDATE
      company_name = COALESCE(company_profiles.company_name, VALUES(company_name)),
      representative_name = COALESCE(company_profiles.representative_name, VALUES(representative_name)),
      representative_title = COALESCE(company_profiles.representative_title, VALUES(representative_title)),
      employer_type = 'company',
      work_email = COALESCE(company_profiles.work_email, VALUES(work_email)),
      phone = COALESCE(company_profiles.phone, VALUES(phone)),
      tin_number = COALESCE(company_profiles.tin_number, VALUES(tin_number)),
      trade_license_number = COALESCE(company_profiles.trade_license_number, VALUES(trade_license_number)),
      trade_license_url = COALESCE(company_profiles.trade_license_url, VALUES(trade_license_url)),
      industry = COALESCE(company_profiles.industry, VALUES(industry)),
      company_size = COALESCE(company_profiles.company_size, VALUES(company_size)),
      website = COALESCE(company_profiles.website, VALUES(website)),
      logo_url = COALESCE(company_profiles.logo_url, VALUES(logo_url)),
      description = COALESCE(company_profiles.description, VALUES(description)),
      company_summary = COALESCE(company_profiles.company_summary, VALUES(company_summary)),
      mission = COALESCE(company_profiles.mission, VALUES(mission)),
      vision = COALESCE(company_profiles.vision, VALUES(vision)),
      services = COALESCE(company_profiles.services, VALUES(services)),
      culture = COALESCE(company_profiles.culture, VALUES(culture)),
      benefits = COALESCE(company_profiles.benefits, VALUES(benefits)),
      legal_business_name = COALESCE(company_profiles.legal_business_name, VALUES(legal_business_name)),
      phone_operator = COALESCE(company_profiles.phone_operator, VALUES(phone_operator)),
      location = COALESCE(company_profiles.location, VALUES(location)),
      founded_year = COALESCE(company_profiles.founded_year, VALUES(founded_year)),
      is_verified = COALESCE(company_profiles.is_verified, VALUES(is_verified)),
      verification_status = COALESCE(company_profiles.verification_status, VALUES(verification_status)),
      social_media_urls = COALESCE(company_profiles.social_media_urls, VALUES(social_media_urls));

    SELECT COUNT(*) INTO v_missing_profiles
    FROM employers e
    INNER JOIN users u ON u.id = COALESCE(e.user_id, e.userId)
    LEFT JOIN company_profiles cp ON cp.employer_id = u.id
    WHERE cp.id IS NULL;
    IF v_missing_profiles > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: one or more employer profiles were not copied.';
    END IF;
  END IF;

  SELECT COUNT(*) INTO v_table_exists
  FROM INFORMATION_SCHEMA.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_settings';
  IF v_table_exists > 0 THEN
    SELECT COUNT(*) INTO v_invalid_rows
    FROM employer_settings s
    LEFT JOIN users u ON u.id = s.userId
    WHERE u.id IS NULL;
    IF v_invalid_rows > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: employer_settings contains users missing from users.';
    END IF;

    INSERT INTO company_profiles (
      employer_id, company_name, email_alerts, matching_alerts, weekly_digest,
      notification_email, team_permissions, workspace_preferences
    )
    SELECT
      s.userId,
      COALESCE(NULLIF(cp.company_name, ''), NULLIF(u.full_name, ''), CONCAT('Company ', u.id)),
      s.emailAlerts, s.matchingAlerts, s.weeklyDigest, NULLIF(s.notificationEmail, ''),
      CASE
        WHEN s.teamPermissions IS NULL THEN NULL
        WHEN JSON_VALID(s.teamPermissions) THEN s.teamPermissions
        ELSE JSON_OBJECT('legacy', s.teamPermissions)
      END,
      CASE
        WHEN s.workspacePreferences IS NULL THEN NULL
        WHEN JSON_VALID(s.workspacePreferences) THEN s.workspacePreferences
        ELSE JSON_OBJECT('legacy', s.workspacePreferences)
      END
    FROM employer_settings s
    INNER JOIN users u ON u.id = s.userId
    LEFT JOIN company_profiles cp ON cp.employer_id = u.id
    ON DUPLICATE KEY UPDATE
      email_alerts = COALESCE(company_profiles.email_alerts, VALUES(email_alerts)),
      matching_alerts = COALESCE(company_profiles.matching_alerts, VALUES(matching_alerts)),
      weekly_digest = COALESCE(company_profiles.weekly_digest, VALUES(weekly_digest)),
      notification_email = COALESCE(company_profiles.notification_email, VALUES(notification_email)),
      team_permissions = COALESCE(company_profiles.team_permissions, VALUES(team_permissions)),
      workspace_preferences = COALESCE(company_profiles.workspace_preferences, VALUES(workspace_preferences));

    SELECT COUNT(*) INTO v_missing_profiles
    FROM employer_settings s
    INNER JOIN users u ON u.id = s.userId
    LEFT JOIN company_profiles cp ON cp.employer_id = u.id
    WHERE cp.id IS NULL;
    IF v_missing_profiles > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: one or more employer settings rows were not copied.';
    END IF;
  END IF;

  SELECT COUNT(*) INTO v_table_exists
  FROM INFORMATION_SCHEMA.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'company_verification_requests';
  IF v_table_exists > 0 THEN
    SELECT COUNT(*) INTO v_invalid_rows
    FROM company_verification_requests request
    LEFT JOIN company_profiles cp ON cp.id = request.company_id
    WHERE cp.id IS NULL;
    IF v_invalid_rows > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration stopped: verification requests reference missing company profiles.';
    END IF;

    UPDATE company_profiles cp
    INNER JOIN (
      SELECT request.*
      FROM company_verification_requests request
      WHERE NOT EXISTS (
        SELECT 1
        FROM company_verification_requests newer
        WHERE newer.company_id = request.company_id
          AND (newer.requested_at > request.requested_at
            OR (newer.requested_at = request.requested_at AND newer.id > request.id))
      )
    ) latest ON latest.company_id = cp.id
    LEFT JOIN users reviewer ON reviewer.id = latest.reviewed_by
    SET cp.verification_document_url = COALESCE(cp.verification_document_url, latest.verification_document_url),
        cp.verification_requested_at = COALESCE(cp.verification_requested_at, latest.requested_at),
        cp.verification_reviewed_at = COALESCE(cp.verification_reviewed_at, latest.reviewed_at),
        cp.verification_reviewed_by = COALESCE(cp.verification_reviewed_by, reviewer.id),
        cp.verification_rejection_reason = COALESCE(cp.verification_rejection_reason, latest.rejection_reason),
        cp.verification_status = CASE
          WHEN cp.verification_requested_at IS NULL THEN
            CASE LOWER(latest.status)
              WHEN 'approved' THEN 'verified'
              WHEN 'verified' THEN 'verified'
              WHEN 'rejected' THEN 'rejected'
              ELSE 'pending'
            END
          ELSE cp.verification_status
        END,
        cp.is_verified = CASE
          WHEN cp.verification_requested_at IS NULL THEN LOWER(latest.status) IN ('approved', 'verified')
          ELSE cp.is_verified
        END,
        cp.verified_at = CASE
          WHEN LOWER(latest.status) IN ('approved', 'verified')
            THEN COALESCE(cp.verified_at, latest.reviewed_at)
          ELSE cp.verified_at
        END;
  END IF;

  UPDATE company_profiles SET employer_type = 'company'
  WHERE LOWER(employer_type) = 'individual';

  COMMIT;

  DROP TABLE IF EXISTS employer_settings;
  DROP TABLE IF EXISTS employers;
  DROP TABLE IF EXISTS household_employers;
  DROP TABLE IF EXISTS company_verification_requests;
END//
DELIMITER ;

CALL consolidate_company_profile_tables();
DROP PROCEDURE consolidate_company_profile_tables;
