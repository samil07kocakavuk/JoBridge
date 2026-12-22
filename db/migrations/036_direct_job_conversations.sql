-- Allow starting a conversation directly from an internal job posting before applying.
ALTER TABLE conversations
  MODIFY COLUMN application_id CHAR(36) NULL,
  ADD COLUMN job_id CHAR(36) NULL AFTER application_id,
  ADD KEY idx_conversation_job_candidate (job_id, candidate_id),
  ADD CONSTRAINT fk_conversation_job FOREIGN KEY (job_id) REFERENCES job_postings (id) ON DELETE CASCADE;
