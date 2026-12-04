-- Real account authentication: bcrypt hashes only, never plaintext.
ALTER TABLE users
  ADD COLUMN password_hash VARCHAR(255) NULL AFTER name;
