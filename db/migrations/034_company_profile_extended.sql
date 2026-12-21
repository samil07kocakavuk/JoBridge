-- Extend companies table with full employer profile fields and logo support

ALTER TABLE companies
  ADD COLUMN logo_path VARCHAR(500) NULL AFTER website,
  ADD COLUMN tagline VARCHAR(200) NULL AFTER industry,
  ADD COLUMN company_size VARCHAR(60) NULL AFTER tagline,
  ADD COLUMN founded_year SMALLINT NULL AFTER company_size,
  ADD COLUMN email VARCHAR(255) NULL AFTER founded_year,
  ADD COLUMN phone VARCHAR(40) NULL AFTER email,
  ADD COLUMN address VARCHAR(300) NULL AFTER phone,
  ADD COLUMN linkedin_url VARCHAR(500) NULL AFTER address,
  ADD COLUMN github_url VARCHAR(500) NULL AFTER linkedin_url,
  ADD COLUMN custom_links JSON NULL AFTER github_url,
  ADD COLUMN owner_user_id VARCHAR(64) NULL AFTER custom_links;
