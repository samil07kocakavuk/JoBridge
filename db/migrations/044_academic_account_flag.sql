-- Persist candidate academic profile mode (Instagram "switch to professional account" style).
-- Idempotent migration with automatic backfill for users who already have academic data.

SET @has_is_academic := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'is_academic'
);
SET @sql_is_academic := IF(
  @has_is_academic = 0,
  'ALTER TABLE users ADD COLUMN is_academic TINYINT(1) NOT NULL DEFAULT 0 AFTER is_active',
  'SELECT 1'
);
PREPARE stmt_is_academic FROM @sql_is_academic;
EXECUTE stmt_is_academic;
DEALLOCATE PREPARE stmt_is_academic;

UPDATE users u
SET u.is_academic = 1
WHERE u.role = 'candidate'
  AND u.is_academic = 0
  AND (
    EXISTS (SELECT 1 FROM student_research_profiles srp WHERE srp.user_id = u.id)
    OR EXISTS (SELECT 1 FROM academic_works aw WHERE aw.user_id = u.id)
  );
