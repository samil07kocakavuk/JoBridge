CREATE TABLE IF NOT EXISTS candidate_educations (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  school VARCHAR(140) NOT NULL,
  degree VARCHAR(120) NULL,
  field_of_study VARCHAR(140) NULL,
  start_month CHAR(7) NOT NULL,
  end_month CHAR(7) NULL,
  is_current TINYINT(1) NOT NULL DEFAULT 0,
  grade VARCHAR(40) NULL,
  description TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  INDEX idx_candidate_educations_user (user_id, is_current, start_month),
  CONSTRAINT fk_candidate_educations_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
