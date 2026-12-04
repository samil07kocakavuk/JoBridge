-- Public company career boards (Lever) are an additional job source.
ALTER TABLE job_postings DROP CHECK chk_job_source;
ALTER TABLE job_postings
  ADD CONSTRAINT chk_job_source CHECK (source IN ('internal', 'jooble', 'lever'));
