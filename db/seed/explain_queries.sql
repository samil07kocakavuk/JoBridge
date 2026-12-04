-- Run after db/seed/benchmark_data.sql.
-- Usage:
--   mysql -u app_user -p -h 127.0.0.1 --protocol=TCP employment_oltp < db/seed/explain_queries.sql

USE employment_oltp;

SELECT 'Q1: job feed by source (source, posted_at)' AS query_label;
EXPLAIN ANALYZE
SELECT *
FROM job_postings
WHERE source = 'jooble'
ORDER BY posted_at DESC;

SELECT 'Q2: employer shortlist (job_id, match_score, applied_at)' AS query_label;
EXPLAIN ANALYZE
SELECT *
FROM applications
WHERE job_id = 'seed-job-0001'
ORDER BY match_score DESC, applied_at ASC;

SELECT 'Q3: candidate applications (candidate_id, applied_at)' AS query_label;
EXPLAIN ANALYZE
SELECT *
FROM applications
WHERE candidate_id = 'seed-cand-0001'
ORDER BY applied_at DESC;

SELECT 'Q4: city skill demand view' AS query_label;
EXPLAIN ANALYZE
SELECT city, skill, demand
FROM vw_city_skill_demand
ORDER BY demand DESC
LIMIT 10;
