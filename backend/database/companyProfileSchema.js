const profileColumns = {
  mission: 'TEXT NULL',
  vision: 'TEXT NULL',
  services: 'TEXT NULL',
  culture: 'TEXT NULL',
  benefits: 'TEXT NULL',
  legal_business_name: 'VARCHAR(150) NULL',
  phone_operator: 'VARCHAR(30) NULL',
  email_alerts: 'BOOLEAN NULL DEFAULT NULL',
  matching_alerts: 'BOOLEAN NULL DEFAULT NULL',
  weekly_digest: 'BOOLEAN NULL DEFAULT NULL',
  notification_email: 'VARCHAR(150) NULL',
  team_permissions: 'JSON NULL',
  workspace_preferences: 'JSON NULL',
  verification_document_url: 'VARCHAR(255) NULL',
  verification_requested_at: 'TIMESTAMP NULL DEFAULT NULL',
  verification_reviewed_at: 'TIMESTAMP NULL DEFAULT NULL',
  verification_reviewed_by: 'INT NULL DEFAULT NULL',
  verification_rejection_reason: 'TEXT NULL',
};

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
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [tableName],
  );
  return new Set(rows.map(({ COLUMN_NAME }) => COLUMN_NAME));
}

async function ensureProfileColumns(db) {
  const existingColumns = await getColumns(db, 'company_profiles');
  for (const [columnName, definition] of Object.entries(profileColumns)) {
    if (!existingColumns.has(columnName)) {
      await db.execute(
        `ALTER TABLE company_profiles ADD COLUMN \`${columnName}\` ${definition}`,
      );
    }
  }

  const [[uniqueEmployerKey]] = await db.execute(
    `SELECT INDEX_NAME
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'company_profiles'
       AND NON_UNIQUE = 0
     GROUP BY INDEX_NAME
     HAVING COUNT(*) = 1 AND MAX(COLUMN_NAME = 'employer_id') = 1
     LIMIT 1`,
  );
  if (!uniqueEmployerKey) {
    const [[duplicate]] = await db.execute(
      `SELECT employer_id, COUNT(*) AS row_count
       FROM company_profiles
       GROUP BY employer_id
       HAVING COUNT(*) > 1
       LIMIT 1`,
    );
    if (duplicate) {
      throw new Error(
        `Company profile migration stopped: company_profiles has ${duplicate.row_count} rows for employer ${duplicate.employer_id}.`,
      );
    }
    await db.execute(
      'ALTER TABLE company_profiles ADD UNIQUE KEY uq_company_profiles_employer (employer_id)',
    );
  }

  const [employerKeyColumns] = await db.execute(
    `SELECT TABLE_NAME, COLUMN_TYPE
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND ((TABLE_NAME = 'company_profiles' AND COLUMN_NAME = 'employer_id')
         OR (TABLE_NAME = 'users' AND COLUMN_NAME = 'id'))`,
  );
  const employerColumnType = employerKeyColumns.find(
    ({ TABLE_NAME }) => TABLE_NAME === 'company_profiles',
  )?.COLUMN_TYPE;
  const userColumnType = employerKeyColumns.find(
    ({ TABLE_NAME }) => TABLE_NAME === 'users',
  )?.COLUMN_TYPE;
  if (!employerColumnType || employerColumnType !== userColumnType) {
    throw new Error(
      `Company profile migration stopped: company_profiles.employer_id (${employerColumnType || 'missing'}) must match users.id (${userColumnType || 'missing'}).`,
    );
  }

  const [employerForeignKeys] = await db.execute(
    `SELECT key_columns.CONSTRAINT_NAME, key_columns.REFERENCED_TABLE_NAME,
            key_columns.REFERENCED_COLUMN_NAME, rules.DELETE_RULE
     FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE key_columns
     LEFT JOIN INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS rules
       ON rules.CONSTRAINT_SCHEMA = key_columns.CONSTRAINT_SCHEMA
       AND rules.CONSTRAINT_NAME = key_columns.CONSTRAINT_NAME
     WHERE key_columns.CONSTRAINT_SCHEMA = DATABASE()
       AND key_columns.TABLE_NAME = 'company_profiles'
       AND key_columns.COLUMN_NAME = 'employer_id'
       AND key_columns.REFERENCED_TABLE_NAME IS NOT NULL`,
  );
  const hasRequiredEmployerForeignKey = employerForeignKeys.some(
    ({ REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME, DELETE_RULE }) => (
      REFERENCED_TABLE_NAME === 'users'
      && REFERENCED_COLUMN_NAME === 'id'
      && DELETE_RULE === 'CASCADE'
    ),
  );
  if (!hasRequiredEmployerForeignKey) {
    const [[orphanProfiles]] = await db.execute(
      `SELECT COUNT(*) AS row_count
       FROM company_profiles cp
       LEFT JOIN users u ON u.id = cp.employer_id
       WHERE u.id IS NULL`,
    );
    if (Number(orphanProfiles.row_count) > 0) {
      throw new Error(
        `Company profile migration stopped: ${orphanProfiles.row_count} company profiles do not reference users.`,
      );
    }
    for (const { CONSTRAINT_NAME } of employerForeignKeys) {
      await db.execute(
        `ALTER TABLE company_profiles DROP FOREIGN KEY \`${CONSTRAINT_NAME.replace(/`/g, '``')}\``,
      );
    }
    await db.execute(
      `ALTER TABLE company_profiles
       ADD CONSTRAINT fk_company_profiles_employer
       FOREIGN KEY (employer_id) REFERENCES users(id) ON DELETE CASCADE`,
    );
  }

  const [[reviewerConstraint]] = await db.execute(
    `SELECT CONSTRAINT_NAME
     FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
     WHERE CONSTRAINT_SCHEMA = DATABASE()
       AND TABLE_NAME = 'company_profiles'
       AND COLUMN_NAME = 'verification_reviewed_by'
       AND REFERENCED_TABLE_NAME = 'users'
       AND REFERENCED_COLUMN_NAME = 'id'
     LIMIT 1`,
  );
  if (!reviewerConstraint) {
    await db.execute(
      `UPDATE company_profiles cp
       LEFT JOIN users u ON u.id = cp.verification_reviewed_by
       SET cp.verification_reviewed_by = NULL
       WHERE cp.verification_reviewed_by IS NOT NULL AND u.id IS NULL`,
    );
    await db.execute(
      `ALTER TABLE company_profiles
       ADD CONSTRAINT fk_company_profiles_verification_reviewer
       FOREIGN KEY (verification_reviewed_by) REFERENCES users(id) ON DELETE SET NULL`,
    );
  }
}

function coalesceSource(columns, alias, candidates, fallback = 'NULL') {
  const values = candidates
    .filter((name) => columns.has(name))
    .map((name) => `NULLIF(${alias}.\`${name}\`, '')`);
  if (fallback !== 'NULL') values.push(fallback);
  return values.length ? `COALESCE(${values.join(', ')})` : fallback;
}

function directSource(columns, alias, candidates, fallback = 'NULL') {
  const values = candidates
    .filter((name) => columns.has(name))
    .map((name) => `${alias}.\`${name}\``);
  if (fallback !== 'NULL') values.push(fallback);
  return values.length ? `COALESCE(${values.join(', ')})` : fallback;
}

async function assertNoIncomingForeignKeys(db, tableNames) {
  const [rows] = await db.execute(
    `SELECT TABLE_NAME, CONSTRAINT_NAME, REFERENCED_TABLE_NAME
     FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
     WHERE CONSTRAINT_SCHEMA = DATABASE()
       AND REFERENCED_TABLE_NAME IN (${tableNames.map(() => '?').join(', ')})
       AND TABLE_NAME NOT IN (${tableNames.map(() => '?').join(', ')})`,
    [...tableNames, ...tableNames],
  );
  if (rows.length) {
    throw new Error(
      `Company profile migration stopped: external foreign keys still reference tables scheduled for removal: ${rows.map(({ TABLE_NAME, CONSTRAINT_NAME, REFERENCED_TABLE_NAME }) => `${TABLE_NAME}.${CONSTRAINT_NAME} -> ${REFERENCED_TABLE_NAME}`).join(', ')}.`,
    );
  }
}

async function migrateEmployerProfiles(db) {
  const columns = await getColumns(db, 'employers');
  const userReference = columns.has('user_id') && columns.has('userId')
    ? 'COALESCE(e.user_id, e.userId)'
    : columns.has('user_id') ? 'e.user_id' : columns.has('userId') ? 'e.userId' : null;
  if (!userReference) {
    throw new Error('Company profile migration stopped: employers has no supported user ID column.');
  }

  const [[orphans]] = await db.execute(
    `SELECT COUNT(*) AS row_count FROM employers e
     LEFT JOIN users u ON u.id = ${userReference}
     WHERE ${userReference} IS NULL OR u.id IS NULL`,
  );
  if (Number(orphans.row_count) > 0) {
    throw new Error(
      `Company profile migration stopped: ${orphans.row_count} employer rows have no matching users row.`,
    );
  }
  const [[duplicates]] = await db.execute(
    `SELECT COUNT(*) AS row_count
     FROM (
       SELECT ${userReference} AS employer_id
       FROM employers e
       GROUP BY ${userReference}
       HAVING COUNT(*) > 1
     ) duplicate_employers`,
  );
  if (Number(duplicates.row_count) > 0) {
    throw new Error(
      `Company profile migration stopped: ${duplicates.row_count} users have multiple legacy employer profiles.`,
    );
  }

  const legalStatus = coalesceSource(columns, 'e', ['verification_status', 'verificationStatus'], "'pending'");
  const socialMedia = columns.has('social_media')
    ? `CASE
        WHEN e.social_media IS NULL OR TRIM(e.social_media) = '' THEN NULL
        WHEN JSON_VALID(e.social_media) THEN e.social_media
        ELSE JSON_OBJECT('legacy', e.social_media)
       END`
    : 'NULL';
  const targetColumns = [
    'employer_id',
    'company_name',
    'representative_name',
    'representative_title',
    'employer_type',
    'work_email',
    'phone',
    'tin_number',
    'trade_license_number',
    'trade_license_url',
    'industry',
    'company_size',
    'website',
    'logo_url',
    'description',
    'company_summary',
    'mission',
    'vision',
    'services',
    'culture',
    'benefits',
    'legal_business_name',
    'phone_operator',
    'location',
    'founded_year',
    'is_verified',
    'verification_status',
    'social_media_urls',
  ];
  const sourceExpressions = [
    userReference,
    coalesceSource(columns, 'e', ['company_name', 'companyName'], "COALESCE(NULLIF(u.full_name, ''), CONCAT('Company ', u.id))"),
    coalesceSource(columns, 'e', ['representative_name', 'full_name'], 'u.full_name'),
    coalesceSource(columns, 'e', ['representative_title', 'job_title']),
    "'company'",
    coalesceSource(columns, 'e', ['work_email']),
    coalesceSource(columns, 'e', ['phone', 'phone_number', 'phoneNumber']),
    coalesceSource(columns, 'e', ['tin_number', 'tinNumber']),
    coalesceSource(columns, 'e', ['trade_license_number']),
    coalesceSource(columns, 'e', ['trade_license_url', 'licenseDocumentUrl', 'trade_license_document']),
    coalesceSource(columns, 'e', ['industry']),
    coalesceSource(columns, 'e', ['company_size', 'companySize']),
    coalesceSource(columns, 'e', ['website']),
    coalesceSource(columns, 'e', ['logo_url', 'logoUrl']),
    coalesceSource(columns, 'e', ['description', 'about_company']),
    coalesceSource(columns, 'e', ['company_summary', 'about_company', 'description']),
    coalesceSource(columns, 'e', ['mission']),
    coalesceSource(columns, 'e', ['vision']),
    coalesceSource(columns, 'e', ['services']),
    coalesceSource(columns, 'e', ['culture']),
    coalesceSource(columns, 'e', ['benefits']),
    coalesceSource(columns, 'e', ['legal_business_name', 'legalBusinessName']),
    coalesceSource(columns, 'e', ['phone_operator', 'phoneOperator']),
    coalesceSource(columns, 'e', ['headquarters_location', 'location']),
    directSource(columns, 'e', ['founded_year']),
    directSource(columns, 'e', ['is_verified'], 'FALSE'),
    `CASE LOWER(${legalStatus})
       WHEN 'verified' THEN 'verified'
       WHEN 'approved' THEN 'verified'
       WHEN 'rejected' THEN 'rejected'
       ELSE 'pending'
     END`,
    socialMedia,
  ];
  const updates = targetColumns
    .filter((columnName) => columnName !== 'employer_id')
    .map((columnName) => (
      `\`${columnName}\` = COALESCE(company_profiles.\`${columnName}\`, VALUES(\`${columnName}\`))`
    ));
  await db.execute(
    `INSERT INTO company_profiles (${targetColumns.map((columnName) => `\`${columnName}\``).join(', ')})
     SELECT ${sourceExpressions.join(', ')}
     FROM employers e
     INNER JOIN users u ON u.id = ${userReference}
     ON DUPLICATE KEY UPDATE ${updates.join(', ')}`,
  );

  const [[missingProfiles]] = await db.execute(
    `SELECT COUNT(*) AS row_count
     FROM employers e
     INNER JOIN users u ON u.id = ${userReference}
     LEFT JOIN company_profiles cp ON cp.employer_id = u.id
     WHERE cp.id IS NULL`,
  );
  if (Number(missingProfiles.row_count) > 0) {
    throw new Error(
      `Company profile migration stopped: ${missingProfiles.row_count} legacy employer rows were not copied.`,
    );
  }
}

async function migrateEmployerSettings(db) {
  const columns = await getColumns(db, 'employer_settings');
  const userColumn = columns.has('userId') ? 's.userId' : columns.has('user_id') ? 's.user_id' : null;
  if (!userColumn) {
    throw new Error('Company profile migration stopped: employer_settings has no supported user ID column.');
  }
  const [[orphans]] = await db.execute(
    `SELECT COUNT(*) AS row_count
     FROM employer_settings s
     LEFT JOIN users u ON u.id = ${userColumn}
     WHERE ${userColumn} IS NULL OR u.id IS NULL`,
  );
  if (Number(orphans.row_count) > 0) {
    throw new Error(
      `Company profile migration stopped: ${orphans.row_count} settings rows have no matching users row.`,
    );
  }

  const settings = [
    ['email_alerts', directSource(columns, 's', ['email_alerts', 'emailAlerts'])],
    ['matching_alerts', directSource(columns, 's', ['matching_alerts', 'matchingAlerts'])],
    ['weekly_digest', directSource(columns, 's', ['weekly_digest', 'weeklyDigest'])],
    ['notification_email', coalesceSource(columns, 's', ['notification_email', 'notificationEmail'])],
    ['team_permissions', directSource(columns, 's', ['team_permissions', 'teamPermissions'])],
    ['workspace_preferences', directSource(columns, 's', ['workspace_preferences', 'workspacePreferences'])],
  ];
  const jsonExpression = (expression) => (
    expression === 'NULL'
      ? 'NULL'
      : `CASE WHEN ${expression} IS NULL THEN NULL
          WHEN JSON_VALID(${expression}) THEN ${expression}
          ELSE JSON_OBJECT('legacy', ${expression}) END`
  );
  const targetColumns = ['employer_id', 'company_name', ...settings.map(([columnName]) => columnName)];
  const sourceExpressions = [
    userColumn,
    `COALESCE(NULLIF(cp.company_name, ''), NULLIF(u.full_name, ''), CONCAT('Company ', u.id))`,
    ...settings.map(([columnName, expression]) => (
      ['team_permissions', 'workspace_preferences'].includes(columnName)
        ? jsonExpression(expression)
        : expression
    )),
  ];
  const updates = settings.map(([columnName]) => (
    `\`${columnName}\` = COALESCE(company_profiles.\`${columnName}\`, VALUES(\`${columnName}\`))`
  ));
  await db.execute(
    `INSERT INTO company_profiles (${targetColumns.map((columnName) => `\`${columnName}\``).join(', ')})
     SELECT ${sourceExpressions.join(', ')}
     FROM employer_settings s
     INNER JOIN users u ON u.id = ${userColumn}
     LEFT JOIN company_profiles cp ON cp.employer_id = u.id
     ON DUPLICATE KEY UPDATE ${updates.join(', ')}`,
  );

  const [[missingProfiles]] = await db.execute(
    `SELECT COUNT(*) AS row_count
     FROM employer_settings s
     INNER JOIN users u ON u.id = ${userColumn}
     LEFT JOIN company_profiles cp ON cp.employer_id = u.id
     WHERE cp.id IS NULL`,
  );
  if (Number(missingProfiles.row_count) > 0) {
    throw new Error(
      `Company profile migration stopped: ${missingProfiles.row_count} settings rows were not copied.`,
    );
  }
}

async function migrateVerificationRequests(db) {
  const [columns] = await db.execute(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'company_verification_requests'`,
  );
  const requestColumns = new Set(columns.map(({ COLUMN_NAME }) => COLUMN_NAME));
  const required = ['company_id', 'status', 'requested_at'];
  const missing = required.filter((columnName) => !requestColumns.has(columnName));
  if (missing.length) {
    throw new Error(
      `Company profile migration stopped: company_verification_requests is missing required columns: ${missing.join(', ')}.`,
    );
  }

  const [[orphans]] = await db.execute(
    `SELECT COUNT(*) AS row_count
     FROM company_verification_requests request
     LEFT JOIN company_profiles cp ON cp.id = request.company_id
     WHERE cp.id IS NULL`,
  );
  if (Number(orphans.row_count) > 0) {
    throw new Error(
      `Company profile migration stopped: ${orphans.row_count} verification requests reference missing profiles.`,
    );
  }

  const latest = (columnName) => (
    requestColumns.has(columnName) ? `request.\`${columnName}\`` : 'NULL'
  );
  await db.execute(
    `UPDATE company_profiles cp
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
     LEFT JOIN users reviewer ON reviewer.id = ${latest('reviewed_by')}
     SET cp.verification_document_url = COALESCE(cp.verification_document_url, ${latest('verification_document_url')}),
         cp.verification_requested_at = COALESCE(cp.verification_requested_at, ${latest('requested_at')}),
         cp.verification_reviewed_at = COALESCE(cp.verification_reviewed_at, ${latest('reviewed_at')}),
         cp.verification_reviewed_by = COALESCE(cp.verification_reviewed_by, reviewer.id),
         cp.verification_rejection_reason = COALESCE(cp.verification_rejection_reason, ${latest('rejection_reason')}),
         cp.verification_status = CASE
           WHEN cp.verification_requested_at IS NULL THEN
             CASE LOWER(${latest('status')})
               WHEN 'approved' THEN 'verified'
               WHEN 'verified' THEN 'verified'
               WHEN 'rejected' THEN 'rejected'
               ELSE 'pending'
             END
           ELSE cp.verification_status
         END,
         cp.is_verified = CASE
           WHEN cp.verification_requested_at IS NULL THEN LOWER(${latest('status')}) IN ('approved', 'verified')
           ELSE cp.is_verified
         END,
         cp.verified_at = CASE
           WHEN LOWER(${latest('status')}) IN ('approved', 'verified')
             THEN COALESCE(cp.verified_at, ${latest('reviewed_at')})
           ELSE cp.verified_at
         END`,
  );
}

async function migrateLegacyCompanyTables(pool) {
  const connection = await pool.getConnection();
  const removableTables = [
    'employer_settings',
    'employers',
    'household_employers',
    'company_verification_requests',
  ];
  try {
    if (!(await tableExists(connection, 'company_profiles'))) {
      throw new Error('Company profile migration stopped: company_profiles does not exist.');
    }
    await ensureProfileColumns(connection);

    if (await tableExists(connection, 'household_employers')) {
      const [[householdProfiles]] = await connection.execute(
        'SELECT COUNT(*) AS row_count FROM household_employers',
      );
      if (Number(householdProfiles.row_count) > 0) {
        throw new Error(
          `Company profile migration stopped without dropping data: household_employers contains ${householdProfiles.row_count} rows. Export or review those records before removing the legacy table.`,
        );
      }
    }
    await assertNoIncomingForeignKeys(connection, removableTables);

    await connection.beginTransaction();
    if (await tableExists(connection, 'employers')) {
      await migrateEmployerProfiles(connection);
    }
    if (await tableExists(connection, 'employer_settings')) {
      await migrateEmployerSettings(connection);
    }
    if (await tableExists(connection, 'company_verification_requests')) {
      await migrateVerificationRequests(connection);
    }
    await connection.execute(
      "UPDATE company_profiles SET employer_type = 'company' WHERE LOWER(employer_type) = 'individual'",
    );
    await connection.commit();

    const tablesToDrop = [];
    for (const tableName of removableTables) {
      if (await tableExists(connection, tableName)) tablesToDrop.push(tableName);
    }
    if (tablesToDrop.length) {
      await connection.query(`DROP TABLE ${tablesToDrop.map((name) => `\`${name}\``).join(', ')}`);
      console.log(`Consolidated company profiles and removed legacy tables: ${tablesToDrop.join(', ')}`);
    }
  } catch (error) {
    try {
      await connection.rollback();
    } catch (rollbackError) {
      console.error('Company profile migration rollback failed:', rollbackError.message);
    }
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = { migrateLegacyCompanyTables };
