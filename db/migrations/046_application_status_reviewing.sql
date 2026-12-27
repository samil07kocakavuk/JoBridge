-- Allow the 'reviewing' application status end to end.
-- The API schema and the employer UI ("İnceleniyor" / "Reddi geri al") already send it,
-- but the CHECK constraint and sp_set_application_status rejected it (HTTP 500).

ALTER TABLE applications
  DROP CHECK chk_application_status;

ALTER TABLE applications
  ADD CONSTRAINT chk_application_status
  CHECK (status IN ('applied', 'reviewing', 'shortlisted', 'rejected', 'interview', 'withdrawn'));

DROP PROCEDURE IF EXISTS sp_set_application_status;
CREATE PROCEDURE sp_set_application_status(
  IN p_id CHAR(36),
  IN p_status VARCHAR(20),
  IN p_updated_at DATETIME(3)
)
BEGIN
  IF p_status NOT IN ('applied', 'reviewing', 'shortlisted', 'rejected', 'interview', 'withdrawn') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INVALID_APPLICATION_STATUS';
  END IF;

  UPDATE applications
  SET status = p_status, updated_at = p_updated_at
  WHERE id = p_id;
END;
