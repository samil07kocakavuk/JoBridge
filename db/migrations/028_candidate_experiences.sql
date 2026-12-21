CREATE TABLE IF NOT EXISTS candidate_experiences (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  title VARCHAR(140) NOT NULL,
  employment_type ENUM(
    'full_time',
    'part_time',
    'self_employed',
    'freelance',
    'contract',
    'internship',
    'apprenticeship'
  ) NOT NULL DEFAULT 'full_time',
  company VARCHAR(140) NOT NULL,
  location VARCHAR(140) NULL,
  location_type ENUM('on_site', 'hybrid', 'remote') NOT NULL DEFAULT 'on_site',
  start_month CHAR(7) NOT NULL,
  end_month CHAR(7) NULL,
  is_current TINYINT(1) NOT NULL DEFAULT 0,
  description TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  INDEX idx_candidate_experiences_user (user_id, is_current, start_month),
  CONSTRAINT fk_candidate_experiences_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
