-- Soft-delete trash bin for rejected applications (30-day retention).
ALTER TABLE applications
  ADD COLUMN deleted_at DATETIME(3) NULL AFTER updated_at,
  ADD INDEX idx_applications_deleted_at (deleted_at);
