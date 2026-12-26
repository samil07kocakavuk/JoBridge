-- Multi-company workspace memberships and invites for employer access.
-- Idempotent migration with backfill from existing companies.owner_user_id.

CREATE TABLE IF NOT EXISTS company_members (
  id CHAR(36) NOT NULL,
  company_id INT NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  role ENUM('owner', 'admin', 'member') NOT NULL DEFAULT 'member',
  status ENUM('active', 'revoked') NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_company_member (company_id, user_id),
  KEY idx_company_members_user_status (user_id, status),
  CONSTRAINT fk_company_members_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  CONSTRAINT fk_company_members_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS company_invites (
  id CHAR(36) NOT NULL,
  company_id INT NOT NULL,
  email VARCHAR(255) NOT NULL,
  role ENUM('admin', 'member') NOT NULL DEFAULT 'member',
  token VARCHAR(64) NOT NULL,
  invited_by VARCHAR(64) NULL,
  status ENUM('pending', 'accepted', 'revoked') NOT NULL DEFAULT 'pending',
  expires_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_company_invite_token (token),
  KEY idx_company_invites_company_status (company_id, status),
  KEY idx_company_invites_email (email),
  CONSTRAINT fk_company_invites_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  CONSTRAINT fk_company_invites_inviter FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT IGNORE INTO company_members (id, company_id, user_id, role, status, created_at, updated_at)
SELECT UUID(), c.id, c.owner_user_id, 'owner', 'active', COALESCE(c.created_at, NOW(3)), NOW(3)
FROM companies c
JOIN users u ON u.id = c.owner_user_id
WHERE c.owner_user_id IS NOT NULL;
