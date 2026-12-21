ALTER TABLE candidate_profiles
  ADD COLUMN additional_name VARCHAR(120) NULL AFTER headline,
  ADD COLUMN country VARCHAR(100) NULL AFTER city_id,
  ADD COLUMN region VARCHAR(100) NULL AFTER country,
  ADD COLUMN industry VARCHAR(120) NULL AFTER region,
  ADD COLUMN profile_slug VARCHAR(80) NULL AFTER portfolio_url,
  ADD COLUMN phone VARCHAR(40) NULL AFTER profile_slug,
  ADD COLUMN phone_type ENUM('mobile', 'home', 'work') NOT NULL DEFAULT 'mobile' AFTER phone,
  ADD COLUMN address VARCHAR(220) NULL AFTER phone_type,
  ADD COLUMN birthday DATE NULL AFTER address,
  ADD COLUMN website_type ENUM('blog', 'company', 'other', 'personal', 'portfolio') NOT NULL DEFAULT 'portfolio' AFTER birthday,
  ADD COLUMN privacy_settings JSON NULL AFTER website_type,
  ADD UNIQUE INDEX uq_candidate_profile_slug (profile_slug);
