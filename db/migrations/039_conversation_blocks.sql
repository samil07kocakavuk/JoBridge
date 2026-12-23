-- Allows employers to block candidates on a conversation after rejecting their application.
ALTER TABLE conversations
  ADD COLUMN blocked_by_employer_at DATETIME(3) NULL AFTER updated_at;
