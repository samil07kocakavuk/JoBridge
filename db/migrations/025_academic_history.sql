-- Imported academic identities and works for research profiles.
CREATE TABLE IF NOT EXISTS academic_identities (
  id CHAR(36) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  source VARCHAR(30) NOT NULL,
  external_id VARCHAR(200) NOT NULL,
  display_name VARCHAR(300) NOT NULL,
  institution VARCHAR(300) NULL,
  orcid VARCHAR(50) NULL,
  works_count INT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_academic_identity (user_id, source, external_id),
  CONSTRAINT fk_academic_identity_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS academic_works (
  id CHAR(36) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  source VARCHAR(30) NOT NULL,
  external_id VARCHAR(200) NOT NULL,
  doi VARCHAR(300) NULL,
  title VARCHAR(500) NOT NULL,
  type VARCHAR(60) NULL,
  venue VARCHAR(300) NULL,
  year INT NULL,
  authors JSON NULL,
  citations INT NULL,
  url VARCHAR(500) NULL,
  imported_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_academic_work (user_id, source, external_id),
  KEY idx_academic_work_user_year (user_id, year),
  CONSTRAINT fk_academic_work_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
