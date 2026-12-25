SET @has_openings := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'job_postings'
    AND COLUMN_NAME = 'openings'
);

SET @sql_openings := IF(
  @has_openings = 0,
  'ALTER TABLE job_postings ADD COLUMN openings INT UNSIGNED NOT NULL DEFAULT 1 AFTER employment_type',
  'SELECT 1'
);

PREPARE stmt_openings FROM @sql_openings;
EXECUTE stmt_openings;
DEALLOCATE PREPARE stmt_openings;
