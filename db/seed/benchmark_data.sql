-- Benchmark seed for the DB course performance evidence.
-- Idempotent: fixed IDs + INSERT IGNORE. Safe to rerun.
-- Usage:
--   mysql -u app_user -p -h 127.0.0.1 --protocol=TCP employment_oltp < db/seed/benchmark_data.sql
-- Then:
--   mysql -u app_user -p -h 127.0.0.1 --protocol=TCP employment_oltp < db/seed/explain_queries.sql

USE employment_oltp;

SET SESSION cte_max_recursion_depth = 10000;

DROP TABLE IF EXISTS seed_seq;
CREATE TABLE seed_seq (n INT PRIMARY KEY);
INSERT IGNORE INTO seed_seq (n)
WITH RECURSIVE seq AS (
  SELECT 1 AS n
  UNION ALL
  SELECT n + 1 FROM seq WHERE n < 5000
)
SELECT n FROM seq;

DROP TABLE IF EXISTS seed_skill_names;
CREATE TABLE seed_skill_names (
  n INT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  category VARCHAR(100) NOT NULL
);
INSERT INTO seed_skill_names (n, name, category) VALUES
  (1, 'Node.js', 'Backend'),
  (2, 'JavaScript', 'Language'),
  (3, 'TypeScript', 'Language'),
  (4, 'Vue.js', 'Frontend'),
  (5, 'React', 'Frontend'),
  (6, 'MySQL', 'Database'),
  (7, 'PostgreSQL', 'Database'),
  (8, 'Docker', 'DevOps'),
  (9, 'gRPC', 'Integration'),
  (10, 'SOAP', 'Integration'),
  (11, 'REST', 'Integration'),
  (12, 'Python', 'Language'),
  (13, 'Java', 'Language'),
  (14, 'AWS', 'Cloud'),
  (15, 'Kubernetes', 'DevOps'),
  (16, 'Git', 'Tooling'),
  (17, 'Linux', 'Tooling'),
  (18, 'Redis', 'Database'),
  (19, 'MongoDB', 'Database'),
  (20, 'Neo4j', 'Database'),
  (21, 'GraphQL', 'Integration'),
  (22, 'CI/CD', 'DevOps'),
  (23, 'Kafka', 'Messaging'),
  (24, 'RabbitMQ', 'Messaging'),
  (25, 'Spring Boot', 'Backend'),
  (26, '.NET', 'Backend'),
  (27, 'Go', 'Language'),
  (28, 'Rust', 'Language'),
  (29, 'Terraform', 'DevOps'),
  (30, 'Nginx', 'DevOps');

DROP TABLE IF EXISTS seed_city_names;
CREATE TABLE seed_city_names (
  n INT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  region VARCHAR(100) NOT NULL
);
INSERT INTO seed_city_names (n, name, region) VALUES
  (1, 'İstanbul', 'Marmara'),
  (2, 'Ankara', 'İç Anadolu'),
  (3, 'İzmir', 'Ege'),
  (4, 'Bursa', 'Marmara'),
  (5, 'Antalya', 'Akdeniz'),
  (6, 'Konya', 'İç Anadolu'),
  (7, 'Kocaeli', 'Marmara'),
  (8, 'Eskişehir', 'İç Anadolu'),
  (9, 'Gaziantep', 'Güneydoğu Anadolu'),
  (10, 'Adana', 'Akdeniz');

DROP TABLE IF EXISTS seed_company_names;
CREATE TABLE seed_company_names (
  n INT PRIMARY KEY,
  name VARCHAR(200) NOT NULL UNIQUE
);
INSERT INTO seed_company_names (n, name)
WITH RECURSIVE seq AS (
  SELECT 1 AS n
  UNION ALL
  SELECT n + 1 FROM seq WHERE n < 20
)
SELECT n, CONCAT('Seed Company ', LPAD(n, 2, '0')) FROM seq;

INSERT IGNORE INTO skills (name, category)
SELECT name, category FROM seed_skill_names;

INSERT IGNORE INTO cities (name, region)
SELECT name, region FROM seed_city_names;

INSERT IGNORE INTO companies (name, city_id, created_at, updated_at)
SELECT sc.name, ci.id, NOW(3), NOW(3)
FROM seed_company_names sc
JOIN seed_city_names sci ON sci.n = 1 + ((sc.n - 1) % 10)
JOIN cities ci ON ci.name = sci.name;

INSERT IGNORE INTO users (id, email, role, name, created_at, updated_at)
SELECT
  CONCAT('seed-cand-', LPAD(sq.n, 4, '0')),
  CONCAT('seed-cand-', LPAD(sq.n, 4, '0'), '@example.com'),
  'candidate',
  CONCAT('Candidate ', sq.n),
  NOW(3),
  NOW(3)
FROM seed_seq sq
WHERE sq.n <= 200;

INSERT IGNORE INTO users (id, email, role, name, created_at, updated_at)
SELECT
  CONCAT('seed-emp-', LPAD(sq.n, 4, '0')),
  CONCAT('seed-emp-', LPAD(sq.n, 4, '0'), '@example.com'),
  'employer',
  CONCAT('Employer ', sq.n),
  NOW(3),
  NOW(3)
FROM seed_seq sq
WHERE sq.n <= 20;

INSERT IGNORE INTO candidate_profiles (user_id, headline, summary, city_id, created_at, updated_at)
SELECT
  CONCAT('seed-cand-', LPAD(sq.n, 4, '0')),
  CONCAT('Software Engineer ', sq.n),
  CONCAT('Benchmark candidate profile ', sq.n, '.'),
  ci.id,
  NOW(3),
  NOW(3)
FROM seed_seq sq
JOIN seed_city_names sci ON sci.n = 1 + ((sq.n - 1) % 10)
JOIN cities ci ON ci.name = sci.name
WHERE sq.n <= 200;

INSERT IGNORE INTO cvs (
  id, candidate_id, title, headline, summary,
  experiences, education, projects, skills, is_active, created_at, updated_at
)
SELECT
  CONCAT('seed-cv-', LPAD(sq.n, 4, '0')),
  CONCAT('seed-cand-', LPAD(sq.n, 4, '0')),
  CONCAT('CV ', sq.n),
  CONCAT('Software Engineer ', sq.n),
  CONCAT('Benchmark CV ', sq.n, ' for query-plan evidence.'),
  JSON_ARRAY(JSON_OBJECT(
    'company', CONCAT('Seed Company ', LPAD(1 + ((sq.n - 1) % 20), 2, '0')),
    'title', 'Engineer',
    'years', 1 + (sq.n % 5)
  )),
  JSON_ARRAY(JSON_OBJECT(
    'school', 'Seed University',
    'degree', 'BSc',
    'year', 2010 + (sq.n % 10)
  )),
  JSON_ARRAY(JSON_OBJECT(
    'name', CONCAT('Project ', sq.n),
    'description', 'Benchmark project'
  )),
  (
    SELECT JSON_ARRAYAGG(s.name)
    FROM seed_skill_names ss
    JOIN skills s ON s.name = ss.name
    WHERE ss.n IN (
      1 + ((sq.n - 1) % 30),
      1 + ((sq.n + 5) % 30),
      1 + ((sq.n + 11) % 30),
      1 + ((sq.n + 17) % 30)
    )
  ),
  1,
  NOW(3),
  NOW(3)
FROM seed_seq sq
WHERE sq.n <= 200;

INSERT IGNORE INTO candidate_skills (candidate_id, skill_id, level, years)
SELECT
  CONCAT('seed-cand-', LPAD(sq.n, 4, '0')),
  s.id,
  1 + (sq.n % 5),
  1.0 + (sq.n % 5)
FROM seed_seq sq
JOIN seed_skill_names ss ON ss.n IN (
  1 + ((sq.n - 1) % 30),
  1 + ((sq.n + 5) % 30),
  1 + ((sq.n + 11) % 30),
  1 + ((sq.n + 17) % 30)
)
JOIN skills s ON s.name = ss.name
WHERE sq.n <= 200;

INSERT IGNORE INTO job_postings (
  id, source, external_id, employer_id, title, company, city,
  description, snippet, salary, employment_type, url, posted_at, skills,
  status, raw_payload, created_at, updated_at, company_id, city_id
)
SELECT
  CONCAT('seed-job-', LPAD(sq.n, 4, '0')),
  'internal',
  NULL,
  CONCAT('seed-emp-', LPAD(1 + ((sq.n - 1) % 20), 4, '0')),
  CONCAT(sk.name, ' Developer ', sq.n),
  co.name,
  ci.name,
  CONCAT('Benchmark job ', sq.n, ' for ', sk.name, ' with a normalized skill list.'),
  CONCAT('Benchmark job ', sq.n),
  '',
  'Full-time',
  CONCAT('http://localhost/jobs/seed-', sq.n),
  TIMESTAMPADD(DAY, -(sq.n % 60), NOW(3)),
  (
    SELECT JSON_ARRAYAGG(s2.name)
    FROM seed_skill_names ss
    JOIN skills s2 ON s2.name = ss.name
    WHERE ss.n IN (
      1 + ((sq.n - 1) % 30),
      1 + ((sq.n + 3) % 30),
      1 + ((sq.n + 7) % 30),
      1 + ((sq.n + 13) % 30)
    )
  ),
  'open',
  NULL,
  NOW(3),
  NOW(3),
  co.id,
  ci.id
FROM seed_seq sq
JOIN seed_skill_names sk ON sk.n = 1 + ((sq.n - 1) % 30)
JOIN seed_company_names sc ON sc.n = 1 + ((sq.n - 1) % 20)
JOIN companies co ON co.name = sc.name
JOIN seed_city_names sci ON sci.n = 1 + ((sq.n - 1) % 10)
JOIN cities ci ON ci.name = sci.name
WHERE sq.n <= 500;

INSERT IGNORE INTO job_requirements (job_id, skill_id, weight, mandatory)
SELECT
  CONCAT('seed-job-', LPAD(sq.n, 4, '0')),
  s.id,
  1.00,
  1
FROM seed_seq sq
JOIN seed_skill_names ss ON ss.n IN (
  1 + ((sq.n - 1) % 30),
  1 + ((sq.n + 3) % 30),
  1 + ((sq.n + 7) % 30),
  1 + ((sq.n + 13) % 30)
)
JOIN skills s ON s.name = ss.name
WHERE sq.n <= 500;

INSERT IGNORE INTO job_postings (
  id, source, external_id, employer_id, title, company, city,
  description, snippet, salary, employment_type, url, posted_at, skills,
  status, raw_payload, created_at, updated_at, company_id, city_id
)
SELECT
  CONCAT('seed-jooble-', LPAD(sq.n, 4, '0')),
  'jooble',
  CONCAT('seed-ext-', LPAD(sq.n, 4, '0')),
  NULL,
  CONCAT(sk.name, ' Uzmanı ', sq.n),
  co.name,
  ci.name,
  CONCAT('Jooble kaynaklı benchmark ilanı ', sq.n, ' (', sk.name, ').'),
  CONCAT('Jooble benchmark ', sq.n),
  '',
  'Full-time',
  CONCAT('https://tr.jooble.org/job/seed-', sq.n),
  TIMESTAMPADD(DAY, -(sq.n % 30), NOW(3)),
  (
    SELECT JSON_ARRAYAGG(s2.name)
    FROM seed_skill_names ss
    JOIN skills s2 ON s2.name = ss.name
    WHERE ss.n IN (
      1 + ((sq.n - 1) % 30),
      1 + ((sq.n + 9) % 30),
      1 + ((sq.n + 15) % 30)
    )
  ),
  'open',
  NULL,
  NOW(3),
  NOW(3),
  co.id,
  ci.id
FROM seed_seq sq
JOIN seed_skill_names sk ON sk.n = 1 + ((sq.n - 1) % 30)
JOIN seed_company_names sc ON sc.n = 1 + ((sq.n - 1) % 20)
JOIN companies co ON co.name = sc.name
JOIN seed_city_names sci ON sci.n = 1 + ((sq.n - 1) % 10)
JOIN cities ci ON ci.name = sci.name
WHERE sq.n <= 50;

INSERT IGNORE INTO job_requirements (job_id, skill_id, weight, mandatory)
SELECT
  CONCAT('seed-jooble-', LPAD(sq.n, 4, '0')),
  s.id,
  1.00,
  1
FROM seed_seq sq
JOIN seed_skill_names ss ON ss.n IN (
  1 + ((sq.n - 1) % 30),
  1 + ((sq.n + 9) % 30),
  1 + ((sq.n + 15) % 30)
)
JOIN skills s ON s.name = ss.name
WHERE sq.n <= 50;

INSERT IGNORE INTO applications (
  id, candidate_id, candidate_email, candidate_name, job_id, cv_id,
  status, match_score, match_components, matched_skills, missing_skills,
  model_version, applied_at, updated_at
)
SELECT
  CONCAT('seed-app-', LPAD(sq.n, 5, '0')),
  CONCAT('seed-cand-', LPAD(1 + ((sq.n - 1) % 200), 4, '0')),
  CONCAT('seed-cand-', LPAD(1 + ((sq.n - 1) % 200), 4, '0'), '@example.com'),
  CONCAT('Candidate ', 1 + ((sq.n - 1) % 200)),
  CONCAT('seed-job-', LPAD(1 + FLOOR((sq.n - 1) / 200), 4, '0')),
  CONCAT('seed-cv-', LPAD(1 + ((sq.n - 1) % 200), 4, '0')),
  ELT(
    1 + ((sq.n - 1) % 5),
    'applied', 'shortlisted', 'interview', 'rejected', 'withdrawn'
  ),
  40 + (sq.n % 61),
  JSON_OBJECT('skills', 60, 'text', 25, 'experience', 15),
  JSON_ARRAY('Node.js', 'MySQL'),
  JSON_ARRAY('Docker', 'gRPC'),
  'v1',
  TIMESTAMPADD(DAY, -(sq.n % 90), NOW(3)),
  TIMESTAMPADD(DAY, -(sq.n % 90), NOW(3))
FROM seed_seq sq
WHERE sq.n <= 5000;

UPDATE job_postings SET is_demo = 1 WHERE id LIKE 'seed-%';

DROP TABLE IF EXISTS seed_seq, seed_skill_names, seed_city_names, seed_company_names;

ANALYZE TABLE users, cities, companies, candidate_profiles, skills,
  candidate_skills, cvs, job_postings, job_requirements, applications;

SELECT 'seed counts' AS label,
  (SELECT COUNT(*) FROM users) AS users,
  (SELECT COUNT(*) FROM cvs) AS cvs,
  (SELECT COUNT(*) FROM job_postings) AS jobs,
  (SELECT COUNT(*) FROM job_requirements) AS job_requirements,
  (SELECT COUNT(*) FROM applications) AS applications;
