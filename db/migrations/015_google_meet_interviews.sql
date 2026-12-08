-- Per-employer Google OAuth tokens and real Google Meet interviews

CREATE TABLE IF NOT EXISTS user_google_tokens (
  user_id VARCHAR(64) NOT NULL,
  google_email VARCHAR(255) NULL,
  refresh_token TEXT NOT NULL,
  access_token TEXT NULL,
  expiry_date BIGINT NULL,
  scope TEXT NULL,
  token_type VARCHAR(32) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_user_google_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS interviews (
  id CHAR(36) NOT NULL,
  application_id CHAR(36) NULL,
  employer_id VARCHAR(64) NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT NULL,
  start_at DATETIME(3) NOT NULL,
  end_at DATETIME(3) NOT NULL,
  meet_link VARCHAR(500) NOT NULL,
  calendar_event_id VARCHAR(255) NOT NULL,
  html_link VARCHAR(500) NULL,
  organizer_email VARCHAR(255) NULL,
  attendees JSON NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'scheduled',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_interviews_application (application_id),
  KEY idx_interviews_employer (employer_id, start_at),
  KEY idx_interviews_start (start_at),
  CONSTRAINT chk_interviews_status CHECK (status IN ('scheduled', 'cancelled', 'completed')),
  CONSTRAINT fk_interviews_application FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
  CONSTRAINT fk_interviews_employer FOREIGN KEY (employer_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
