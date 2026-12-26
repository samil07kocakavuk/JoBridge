-- Track when a candidate joins a scheduled Google Meet interview.
-- Used to distinguish attended interviews from missed interviews after the scheduled time passes.

SET @has_candidate_joined_at := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'interviews'
    AND COLUMN_NAME = 'candidate_joined_at'
);
SET @sql_candidate_joined_at := IF(
  @has_candidate_joined_at = 0,
  'ALTER TABLE interviews ADD COLUMN candidate_joined_at DATETIME NULL AFTER join_status',
  'SELECT 1'
);
PREPARE stmt_candidate_joined_at FROM @sql_candidate_joined_at;
EXECUTE stmt_candidate_joined_at;
DEALLOCATE PREPARE stmt_candidate_joined_at;
