CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) NOT NULL,
  email VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL,
  name VARCHAR(100) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  CONSTRAINT chk_users_role CHECK (role IN ('candidate', 'employer', 'admin'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS cities (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  region VARCHAR(100) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_cities_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS companies (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(200) NOT NULL,
  city_id INT NULL,
  website VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_companies_name (name),
  KEY idx_companies_city (city_id),
  CONSTRAINT fk_companies_city FOREIGN KEY (city_id) REFERENCES cities (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS candidate_profiles (
  user_id VARCHAR(64) NOT NULL,
  headline VARCHAR(200) NULL,
  summary TEXT NULL,
  city_id INT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id),
  KEY idx_candidate_profiles_city (city_id),
  CONSTRAINT fk_candidate_profiles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_candidate_profiles_city FOREIGN KEY (city_id) REFERENCES cities (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS skills (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  category VARCHAR(100) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_skills_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS candidate_skills (
  candidate_id VARCHAR(64) NOT NULL,
  skill_id INT NOT NULL,
  level TINYINT NULL,
  years DECIMAL(3,1) NULL,
  PRIMARY KEY (candidate_id, skill_id),
  KEY idx_candidate_skills_skill (skill_id),
  CONSTRAINT fk_candidate_skills_user FOREIGN KEY (candidate_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_candidate_skills_skill FOREIGN KEY (skill_id) REFERENCES skills (id) ON DELETE CASCADE,
  CONSTRAINT chk_candidate_skill_level CHECK (level IS NULL OR level BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS job_requirements (
  job_id CHAR(36) NOT NULL,
  skill_id INT NOT NULL,
  weight DECIMAL(3,2) NOT NULL DEFAULT 1.00,
  mandatory TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (job_id, skill_id),
  KEY idx_job_requirements_skill (skill_id),
  CONSTRAINT fk_job_requirements_job FOREIGN KEY (job_id) REFERENCES job_postings (id) ON DELETE CASCADE,
  CONSTRAINT fk_job_requirements_skill FOREIGN KEY (skill_id) REFERENCES skills (id) ON DELETE CASCADE,
  CONSTRAINT chk_job_requirement_weight CHECK (weight > 0 AND weight <= 1),
  CONSTRAINT chk_job_requirement_mandatory CHECK (mandatory IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE job_postings
  ADD COLUMN company_id INT NULL,
  ADD COLUMN city_id INT NULL;

INSERT IGNORE INTO users (id, email, role, name, created_at, updated_at)
SELECT DISTINCT candidate_id, CONCAT(candidate_id, '@local'), 'candidate', candidate_id, NOW(3), NOW(3)
FROM cvs
WHERE candidate_id IS NOT NULL;

INSERT IGNORE INTO users (id, email, role, name, created_at, updated_at)
SELECT DISTINCT employer_id, CONCAT(employer_id, '@local'), 'employer', employer_id, NOW(3), NOW(3)
FROM job_postings
WHERE employer_id IS NOT NULL;

INSERT IGNORE INTO users (id, email, role, name, created_at, updated_at)
SELECT DISTINCT candidate_id, CONCAT(candidate_id, '@local'), 'candidate', candidate_id, NOW(3), NOW(3)
FROM applications
WHERE candidate_id IS NOT NULL;

INSERT IGNORE INTO cities (name)
SELECT DISTINCT city FROM job_postings WHERE city IS NOT NULL AND city <> '';

INSERT IGNORE INTO companies (name, city_id, created_at, updated_at)
SELECT DISTINCT j.company, c.id, NOW(3), NOW(3)
FROM job_postings j
LEFT JOIN cities c ON c.name = j.city
WHERE j.company IS NOT NULL AND j.company <> '';

UPDATE job_postings j
JOIN cities c ON c.name = j.city
SET j.city_id = c.id
WHERE j.city_id IS NULL;

UPDATE job_postings j
JOIN companies c ON c.name = j.company
SET j.company_id = c.id
WHERE j.company_id IS NULL;

INSERT IGNORE INTO candidate_profiles (user_id, headline, summary, city_id, created_at, updated_at)
SELECT c.candidate_id, c.headline, c.summary, NULL, NOW(3), NOW(3)
FROM cvs c
WHERE c.is_active = 1;

INSERT IGNORE INTO skills (name)
SELECT DISTINCT jt.skill
FROM cvs c
CROSS JOIN JSON_TABLE(c.skills, '$[*]' COLUMNS (skill VARCHAR(100) PATH '$')) AS jt
WHERE jt.skill IS NOT NULL AND jt.skill <> '';

INSERT IGNORE INTO skills (name)
SELECT DISTINCT jt.skill
FROM job_postings j
CROSS JOIN JSON_TABLE(j.skills, '$[*]' COLUMNS (skill VARCHAR(100) PATH '$')) AS jt
WHERE jt.skill IS NOT NULL AND jt.skill <> '';

INSERT IGNORE INTO candidate_skills (candidate_id, skill_id)
SELECT DISTINCT c.candidate_id, s.id
FROM cvs c
CROSS JOIN JSON_TABLE(c.skills, '$[*]' COLUMNS (skill VARCHAR(100) PATH '$')) AS jt
JOIN skills s ON s.name = jt.skill
WHERE jt.skill IS NOT NULL AND jt.skill <> '';

INSERT IGNORE INTO job_requirements (job_id, skill_id, weight, mandatory)
SELECT DISTINCT j.id, s.id, 1.00, 1
FROM job_postings j
CROSS JOIN JSON_TABLE(j.skills, '$[*]' COLUMNS (skill VARCHAR(100) PATH '$')) AS jt
JOIN skills s ON s.name = jt.skill
WHERE jt.skill IS NOT NULL AND jt.skill <> '';

ALTER TABLE cvs
  ADD CONSTRAINT fk_cvs_candidate FOREIGN KEY (candidate_id) REFERENCES users (id) ON DELETE CASCADE;

ALTER TABLE job_postings
  ADD CONSTRAINT fk_job_employer FOREIGN KEY (employer_id) REFERENCES users (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_job_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_job_city FOREIGN KEY (city_id) REFERENCES cities (id) ON DELETE SET NULL;

ALTER TABLE applications
  ADD CONSTRAINT fk_application_candidate FOREIGN KEY (candidate_id) REFERENCES users (id) ON DELETE CASCADE;

DROP FUNCTION IF EXISTS fn_mask_email;
CREATE FUNCTION fn_mask_email(p_email VARCHAR(255))
RETURNS VARCHAR(255)
DETERMINISTIC
BEGIN
  IF p_email IS NULL OR CHAR_LENGTH(p_email) = 0 THEN
    RETURN NULL;
  END IF;
  IF LOCATE('@', p_email) = 0 THEN
    RETURN CONCAT(LEFT(p_email, 1), '***');
  END IF;
  RETURN CONCAT(LEFT(p_email, 1), '***@', SUBSTRING_INDEX(p_email, '@', -1));
END;

DROP FUNCTION IF EXISTS fn_skill_overlap_score;
CREATE FUNCTION fn_skill_overlap_score(p_cv_id CHAR(36), p_job_id CHAR(36))
RETURNS DECIMAL(5,2)
READS SQL DATA
BEGIN
  DECLARE v_total INT DEFAULT 0;
  DECLARE v_matched INT DEFAULT 0;

  SELECT COUNT(*) INTO v_total FROM job_requirements WHERE job_id = p_job_id;
  IF v_total = 0 THEN
    RETURN 0;
  END IF;

  SELECT COUNT(*) INTO v_matched
  FROM job_requirements jr
  JOIN cvs c ON c.id = p_cv_id
  JOIN candidate_skills cs ON cs.candidate_id = c.candidate_id AND cs.skill_id = jr.skill_id
  WHERE jr.job_id = p_job_id;

  RETURN ROUND((v_matched * 100.0) / v_total, 2);
END;

DROP PROCEDURE IF EXISTS sp_apply_to_job;
CREATE PROCEDURE sp_apply_to_job(
  IN p_id CHAR(36),
  IN p_candidate_id VARCHAR(64),
  IN p_candidate_email VARCHAR(255),
  IN p_candidate_name VARCHAR(100),
  IN p_job_id CHAR(36),
  IN p_cv_id CHAR(36),
  IN p_status VARCHAR(20),
  IN p_match_score INT,
  IN p_match_components JSON,
  IN p_matched_skills JSON,
  IN p_missing_skills JSON,
  IN p_model_version VARCHAR(20),
  IN p_applied_at DATETIME(3),
  IN p_updated_at DATETIME(3)
)
BEGIN
  IF EXISTS (SELECT 1 FROM applications WHERE candidate_id = p_candidate_id AND job_id = p_job_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ALREADY_APPLIED';
  END IF;

  INSERT INTO applications (
    id, candidate_id, candidate_email, candidate_name, job_id, cv_id,
    status, match_score, match_components, matched_skills, missing_skills,
    model_version, applied_at, updated_at
  ) VALUES (
    p_id, p_candidate_id, p_candidate_email, p_candidate_name, p_job_id, p_cv_id,
    p_status, p_match_score, p_match_components, p_matched_skills, p_missing_skills,
    p_model_version, p_applied_at, p_updated_at
  );
END;

DROP PROCEDURE IF EXISTS sp_set_application_status;
CREATE PROCEDURE sp_set_application_status(
  IN p_id CHAR(36),
  IN p_status VARCHAR(20),
  IN p_updated_at DATETIME(3)
)
BEGIN
  IF p_status NOT IN ('applied', 'shortlisted', 'rejected', 'interview', 'withdrawn') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INVALID_APPLICATION_STATUS';
  END IF;

  UPDATE applications
  SET status = p_status, updated_at = p_updated_at
  WHERE id = p_id;
END;

CREATE OR REPLACE VIEW vw_job_catalog AS
SELECT
  j.id,
  j.title,
  j.company,
  j.city,
  j.source,
  j.status,
  j.posted_at,
  c.id AS company_id,
  ci.id AS city_id,
  COUNT(jr.skill_id) AS requirement_count
FROM job_postings j
LEFT JOIN companies c ON c.id = j.company_id
LEFT JOIN cities ci ON ci.id = j.city_id
LEFT JOIN job_requirements jr ON jr.job_id = j.id
GROUP BY j.id, j.title, j.company, j.city, j.source, j.status, j.posted_at, c.id, ci.id;

CREATE OR REPLACE VIEW vw_employer_shortlist AS
SELECT
  a.id AS application_id,
  a.job_id,
  j.title AS job_title,
  j.employer_id,
  a.candidate_id,
  u.name AS candidate_name,
  fn_mask_email(u.email) AS candidate_email_masked,
  a.cv_id,
  c.title AS cv_title,
  a.status,
  a.match_score,
  fn_skill_overlap_score(a.cv_id, a.job_id) AS skill_overlap_score,
  a.applied_at
FROM applications a
JOIN job_postings j ON j.id = a.job_id
JOIN users u ON u.id = a.candidate_id
JOIN cvs c ON c.id = a.cv_id;

CREATE OR REPLACE VIEW vw_candidate_gap_report AS
SELECT
  a.id AS application_id,
  a.candidate_id,
  a.job_id,
  s.id AS skill_id,
  s.name AS missing_skill
FROM applications a
JOIN job_requirements jr ON jr.job_id = a.job_id
JOIN skills s ON s.id = jr.skill_id
LEFT JOIN candidate_skills cs
  ON cs.candidate_id = a.candidate_id AND cs.skill_id = jr.skill_id
WHERE cs.skill_id IS NULL;

CREATE OR REPLACE VIEW vw_city_skill_demand AS
SELECT
  ci.id AS city_id,
  ci.name AS city,
  s.id AS skill_id,
  s.name AS skill,
  COUNT(DISTINCT jr.job_id) AS demand
FROM job_requirements jr
JOIN job_postings j ON j.id = jr.job_id
JOIN cities ci ON ci.id = j.city_id
JOIN skills s ON s.id = jr.skill_id
GROUP BY ci.id, ci.name, s.id, s.name;

CREATE OR REPLACE VIEW vw_application_funnel AS
SELECT
  j.id AS job_id,
  j.title,
  j.employer_id,
  COUNT(a.id) AS applications,
  SUM(CASE WHEN a.status = 'applied' THEN 1 ELSE 0 END) AS applied,
  SUM(CASE WHEN a.status = 'shortlisted' THEN 1 ELSE 0 END) AS shortlisted,
  SUM(CASE WHEN a.status = 'interview' THEN 1 ELSE 0 END) AS interview,
  SUM(CASE WHEN a.status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
  ROUND(AVG(a.match_score), 2) AS avg_match_score
FROM job_postings j
LEFT JOIN applications a ON a.job_id = j.id
GROUP BY j.id, j.title, j.employer_id;
