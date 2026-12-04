-- CV presentation templates.
ALTER TABLE cvs
  ADD COLUMN template VARCHAR(30) NOT NULL DEFAULT 'editorial' AFTER is_active;
