-- Candidate Meet access requires explicit employer approval.
ALTER TABLE interviews
  ADD COLUMN join_status VARCHAR(20) NOT NULL DEFAULT 'pending' AFTER status,
  ADD CONSTRAINT chk_interviews_join_status CHECK (join_status IN ('pending', 'approved', 'rejected'));

-- Existing interviews were already shared before this approval step existed.
UPDATE interviews SET join_status = 'approved' WHERE join_status = 'pending';
