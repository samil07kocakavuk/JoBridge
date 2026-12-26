-- Idempotent academic profile and snapshot columns.
-- Note: shares the 040_ prefix historically with 040_experience_seasonal_and_company_columns.sql;
-- filename is kept unchanged so existing schema_migrations entries remain valid.

SET @has_academic_title := (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_research_profiles' AND COLUMN_NAME = 'academic_title'
);
SET @sql := IF(@has_academic_title = 0, 'ALTER TABLE student_research_profiles ADD COLUMN academic_title VARCHAR(100)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_institution := (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_research_profiles' AND COLUMN_NAME = 'institution'
);
SET @sql := IF(@has_institution = 0, 'ALTER TABLE student_research_profiles ADD COLUMN institution VARCHAR(200)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_department := (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_research_profiles' AND COLUMN_NAME = 'department'
);
SET @sql := IF(@has_department = 0, 'ALTER TABLE student_research_profiles ADD COLUMN department VARCHAR(200)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_biography := (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_research_profiles' AND COLUMN_NAME = 'biography'
);
SET @sql := IF(@has_biography = 0, 'ALTER TABLE student_research_profiles ADD COLUMN biography TEXT', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_academic_snapshot := (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'research_applications' AND COLUMN_NAME = 'academic_snapshot'
);
SET @sql := IF(@has_academic_snapshot = 0, 'ALTER TABLE research_applications ADD COLUMN academic_snapshot JSON', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
