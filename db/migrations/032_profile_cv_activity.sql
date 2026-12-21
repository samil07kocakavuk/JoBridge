CREATE TABLE IF NOT EXISTS candidate_projects (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  name VARCHAR(160) NOT NULL,
  description TEXT NULL,
  technologies JSON NULL,
  url VARCHAR(500) NULL,
  start_month CHAR(7) NULL,
  end_month CHAR(7) NULL,
  is_current TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  INDEX idx_candidate_projects_user (user_id, is_current, start_month),
  CONSTRAINT fk_candidate_projects_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS candidate_certificates (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  name VARCHAR(160) NOT NULL,
  issuer VARCHAR(160) NOT NULL,
  issue_month CHAR(7) NULL,
  expiration_month CHAR(7) NULL,
  credential_id VARCHAR(120) NULL,
  credential_url VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  INDEX idx_candidate_certificates_user (user_id, issue_month),
  CONSTRAINT fk_candidate_certificates_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS candidate_languages (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  language VARCHAR(100) NOT NULL,
  proficiency ENUM('native', 'fluent', 'advanced', 'intermediate', 'beginner') NOT NULL DEFAULT 'intermediate',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  INDEX idx_candidate_languages_user (user_id),
  CONSTRAINT fk_candidate_languages_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS candidate_job_activities (
  user_id CHAR(36) NOT NULL,
  job_id CHAR(36) NOT NULL,
  is_saved TINYINT(1) NOT NULL DEFAULT 0,
  viewed_at DATETIME(3) NULL,
  cv_generated_at DATETIME(3) NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id, job_id),
  INDEX idx_candidate_job_activities_user (user_id, is_saved, viewed_at, cv_generated_at),
  CONSTRAINT fk_candidate_job_activities_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_candidate_job_activities_job FOREIGN KEY (job_id) REFERENCES job_postings (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE applications
  ADD COLUMN cv_snapshot JSON NULL;
