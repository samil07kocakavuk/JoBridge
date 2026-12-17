ALTER TABLE candidate_profiles
  ADD COLUMN is_seeking TINYINT(1) NOT NULL DEFAULT 1 AFTER photo_path;
