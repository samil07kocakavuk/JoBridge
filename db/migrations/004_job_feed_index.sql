-- Replace the speculative feed index with one that matches the actual job-list query:
--   WHERE source = ? ORDER BY posted_at DESC
-- and remove the status/score index that no product query uses.

DROP INDEX idx_job_feed ON job_postings;
CREATE INDEX idx_job_source_posted ON job_postings (source, posted_at);

DROP INDEX idx_application_job_status_score ON applications;
