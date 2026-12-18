-- Company profile fields editable by employers and visible to candidates.
ALTER TABLE companies
  ADD COLUMN about TEXT NULL AFTER website,
  ADD COLUMN industry VARCHAR(120) NULL AFTER about;
