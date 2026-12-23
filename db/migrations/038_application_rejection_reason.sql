-- Optional employer feedback shown to candidate when an application is rejected.
ALTER TABLE applications
  ADD COLUMN rejection_reason TEXT NULL AFTER employer_note;
