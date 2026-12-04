-- Query-performance indexes used by the product flows.
-- The job feed filters by (source, status) and sorts by posted_at.
-- The employer shortlist filters by (job_id, status) and sorts by match_score.

ALTER TABLE job_postings
  ADD INDEX idx_job_feed (source, status, posted_at);

ALTER TABLE applications
  ADD INDEX idx_application_job_status_score (job_id, status, match_score);
