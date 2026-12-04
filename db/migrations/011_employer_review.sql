-- Employer notes/rating and application status timeline.
ALTER TABLE applications
  ADD COLUMN employer_note TEXT NULL AFTER model_version,
  ADD COLUMN employer_rating TINYINT NULL AFTER employer_note;

ALTER TABLE applications
  ADD CONSTRAINT chk_application_rating
  CHECK (employer_rating IS NULL OR employer_rating BETWEEN 1 AND 5);

CREATE TABLE IF NOT EXISTS application_status_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id CHAR(36) NOT NULL,
  from_status VARCHAR(20) NULL,
  to_status VARCHAR(20) NOT NULL,
  changed_by VARCHAR(64) NULL,
  changed_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_application_history (application_id, changed_at),
  CONSTRAINT fk_application_history_application
    FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO application_status_history (application_id, from_status, to_status, changed_by, changed_at)
SELECT a.id, NULL, a.status, NULL, a.applied_at
FROM applications a
WHERE NOT EXISTS (
  SELECT 1 FROM application_status_history h WHERE h.application_id = a.id
);
