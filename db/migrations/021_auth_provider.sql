-- Track how an account was created so Google-only accounts can delete
-- their account without a password (they never had one).
ALTER TABLE users
  ADD COLUMN auth_provider VARCHAR(20) NOT NULL DEFAULT 'password' AFTER password_hash,
  ADD CONSTRAINT chk_users_auth_provider CHECK (auth_provider IN ('password', 'google'));

-- Before this column existed, Google-created accounts were given a random
-- bcrypt(10) password; password registrations use bcrypt(12).
UPDATE users
SET auth_provider = 'google'
WHERE password_hash LIKE '$2a$10$%';
