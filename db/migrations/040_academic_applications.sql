ALTER TABLE student_research_profiles
  ADD COLUMN academic_title VARCHAR(100),
  ADD COLUMN institution VARCHAR(200),
  ADD COLUMN department VARCHAR(200),
  ADD COLUMN biography TEXT;

ALTER TABLE research_applications ADD COLUMN academic_snapshot JSON;
