-- Academic research opportunities, labs and applications.

CREATE TABLE IF NOT EXISTS research_institutions (
  id CHAR(36) NOT NULL,
  name VARCHAR(200) NOT NULL,
  country VARCHAR(100) NOT NULL,
  city VARCHAR(100) NULL,
  website VARCHAR(300) NULL,
  about TEXT NULL,
  verified TINYINT(1) NOT NULL DEFAULT 0,
  created_by VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_research_institutions_name (name),
  KEY idx_research_institutions_country (country),
  CONSTRAINT fk_research_institutions_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS research_labs (
  id CHAR(36) NOT NULL,
  institution_id CHAR(36) NOT NULL,
  name VARCHAR(200) NOT NULL,
  field VARCHAR(150) NULL,
  pi_name VARCHAR(150) NULL,
  website VARCHAR(300) NULL,
  about TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_research_labs_institution (institution_id),
  CONSTRAINT fk_research_labs_institution FOREIGN KEY (institution_id) REFERENCES research_institutions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS research_opportunities (
  id CHAR(36) NOT NULL,
  institution_id CHAR(36) NOT NULL,
  lab_id CHAR(36) NULL,
  created_by VARCHAR(64) NULL,
  title VARCHAR(250) NOT NULL,
  type VARCHAR(60) NOT NULL,
  field VARCHAR(150) NOT NULL,
  country VARCHAR(100) NOT NULL,
  city VARCHAR(100) NULL,
  remote TINYINT(1) NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  degree_level VARCHAR(60) NULL,
  language VARCHAR(100) NULL,
  funding VARCHAR(200) NULL,
  deadline DATE NULL,
  official_url VARCHAR(500) NULL,
  source VARCHAR(60) NOT NULL DEFAULT 'internal',
  verified TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_research_opps_deadline (deadline),
  KEY idx_research_opps_field_country (field, country),
  KEY idx_research_opps_status (status),
  FULLTEXT KEY ft_research_opps (title, description, field),
  CONSTRAINT chk_research_opps_status CHECK (status IN ('open', 'closed')),
  CONSTRAINT fk_research_opps_institution FOREIGN KEY (institution_id) REFERENCES research_institutions (id) ON DELETE CASCADE,
  CONSTRAINT fk_research_opps_lab FOREIGN KEY (lab_id) REFERENCES research_labs (id) ON DELETE SET NULL,
  CONSTRAINT fk_research_opps_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS saved_research_opportunities (
  candidate_id VARCHAR(64) NOT NULL,
  opportunity_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (candidate_id, opportunity_id),
  CONSTRAINT fk_saved_research_candidate FOREIGN KEY (candidate_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_saved_research_opportunity FOREIGN KEY (opportunity_id) REFERENCES research_opportunities (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS research_applications (
  id CHAR(36) NOT NULL,
  opportunity_id CHAR(36) NOT NULL,
  candidate_id VARCHAR(64) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'applied',
  note TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_research_application (opportunity_id, candidate_id),
  KEY idx_research_apps_candidate (candidate_id, created_at),
  CONSTRAINT fk_research_apps_opportunity FOREIGN KEY (opportunity_id) REFERENCES research_opportunities (id) ON DELETE CASCADE,
  CONSTRAINT fk_research_apps_candidate FOREIGN KEY (candidate_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS student_research_profiles (
  user_id VARCHAR(64) NOT NULL,
  field VARCHAR(150) NULL,
  degree_level VARCHAR(60) NULL,
  research_interests TEXT NULL,
  methods TEXT NULL,
  publications TEXT NULL,
  languages VARCHAR(255) NULL,
  orcid VARCHAR(50) NULL,
  scholar_url VARCHAR(300) NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_research_profile_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
