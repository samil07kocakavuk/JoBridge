-- Server-side AI assistant plans. A plan is created before any side-effect
-- runs, then atomically claimed by exactly one execute request.
CREATE TABLE IF NOT EXISTS ai_plans (
  id CHAR(36) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  steps JSON NOT NULL,
  result JSON NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_ai_plans_user_status (user_id, status, expires_at),
  CONSTRAINT chk_ai_plans_status CHECK (status IN ('pending', 'executing', 'completed', 'failed', 'cancelled')),
  CONSTRAINT fk_ai_plans_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
