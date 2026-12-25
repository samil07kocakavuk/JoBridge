SET @has_legal_accepted_at := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'legal_accepted_at'
);

SET @sql_legal := IF(
  @has_legal_accepted_at = 0,
  'ALTER TABLE users ADD COLUMN legal_accepted_at DATETIME(3) NULL AFTER email_verified_at',
  'SELECT 1'
);

PREPARE stmt_legal FROM @sql_legal;
EXECUTE stmt_legal;
DEALLOCATE PREPARE stmt_legal;

SET @has_marketing_opt_in := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'marketing_opt_in'
);

SET @sql_mkt := IF(
  @has_marketing_opt_in = 0,
  'ALTER TABLE users ADD COLUMN marketing_opt_in TINYINT(1) NOT NULL DEFAULT 0 AFTER legal_accepted_at',
  'SELECT 1'
);

PREPARE stmt_mkt FROM @sql_mkt;
EXECUTE stmt_mkt;
DEALLOCATE PREPARE stmt_mkt;

SET @has_marketing_opt_in_at := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'marketing_opt_in_at'
);

SET @sql_mkt_at := IF(
  @has_marketing_opt_in_at = 0,
  'ALTER TABLE users ADD COLUMN marketing_opt_in_at DATETIME(3) NULL AFTER marketing_opt_in',
  'SELECT 1'
);

PREPARE stmt_mkt_at FROM @sql_mkt_at;
EXECUTE stmt_mkt_at;
DEALLOCATE PREPARE stmt_mkt_at;
