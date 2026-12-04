-- The employer shortlist orders by match_score DESC, applied_at ASC within one job.
-- A descending composite index satisfies that order without a filesort.

CREATE INDEX idx_application_job_rank
  ON applications (job_id, match_score DESC, applied_at ASC);

DROP INDEX idx_application_job_score ON applications;
