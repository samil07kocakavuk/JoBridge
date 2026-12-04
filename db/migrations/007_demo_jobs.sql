-- Benchmark seed jobs are evidence, not a production feed.
-- Mark them and keep them out of the default user-facing list.
ALTER TABLE job_postings
  ADD COLUMN is_demo TINYINT(1) NOT NULL DEFAULT 0 AFTER raw_payload;

UPDATE job_postings
SET is_demo = 1
WHERE id LIKE 'seed-%';
