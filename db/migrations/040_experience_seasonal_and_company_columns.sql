-- Add 'seasonal' to candidate_experiences.employment_type ENUM and add missing
-- companies / job_postings columns idempotently without runtime DDL.

ALTER TABLE candidate_experiences
  MODIFY COLUMN employment_type ENUM(
    'full_time',
    'part_time',
    'self_employed',
    'freelance',
    'contract',
    'internship',
    'apprenticeship',
    'seasonal'
  ) NOT NULL DEFAULT 'full_time';

SET @has_company_country = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companies' AND COLUMN_NAME = 'country'
);
SET @sql = IF(
  @has_company_country = 0,
  'ALTER TABLE companies ADD COLUMN country VARCHAR(100) NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_company_region = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companies' AND COLUMN_NAME = 'region'
);
SET @sql = IF(
  @has_company_region = 0,
  'ALTER TABLE companies ADD COLUMN region VARCHAR(100) NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_company_district = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companies' AND COLUMN_NAME = 'district'
);
SET @sql = IF(
  @has_company_district = 0,
  'ALTER TABLE companies ADD COLUMN district VARCHAR(100) NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_company_postal_code = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companies' AND COLUMN_NAME = 'postal_code'
);
SET @sql = IF(
  @has_company_postal_code = 0,
  'ALTER TABLE companies ADD COLUMN postal_code VARCHAR(30) NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_company_addresses = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companies' AND COLUMN_NAME = 'addresses'
);
SET @sql = IF(
  @has_company_addresses = 0,
  'ALTER TABLE companies ADD COLUMN addresses JSON NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_job_workplace_address = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'job_postings' AND COLUMN_NAME = 'workplace_address'
);
SET @sql = IF(
  @has_job_workplace_address = 0,
  'ALTER TABLE job_postings ADD COLUMN workplace_address JSON NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
