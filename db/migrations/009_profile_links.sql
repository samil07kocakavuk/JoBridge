-- Candidate profile links and contact surface.
ALTER TABLE candidate_profiles
  ADD COLUMN linkedin_url VARCHAR(500) NULL AFTER city_id,
  ADD COLUMN github_url VARCHAR(500) NULL AFTER linkedin_url,
  ADD COLUMN portfolio_url VARCHAR(500) NULL AFTER github_url;
