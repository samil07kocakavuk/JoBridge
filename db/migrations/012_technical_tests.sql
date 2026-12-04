-- Deterministic, LLM-free technical test engine.
CREATE TABLE IF NOT EXISTS question_bank (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  skill VARCHAR(100) NULL,
  kind VARCHAR(20) NOT NULL DEFAULT 'single',
  prompt TEXT NOT NULL,
  options JSON NULL,
  correct_option CHAR(1) NULL,
  answer_key VARCHAR(255) NULL,
  points INT NOT NULL DEFAULT 1,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_question_skill (skill, active),
  CONSTRAINT chk_question_kind CHECK (kind IN ('single', 'short')),
  CONSTRAINT chk_question_points CHECK (points BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS technical_tests (
  id CHAR(36) NOT NULL,
  application_id CHAR(36) NOT NULL,
  job_id CHAR(36) NOT NULL,
  candidate_id VARCHAR(64) NOT NULL,
  attempt_no INT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'in_progress',
  question_ids JSON NOT NULL,
  score INT NULL,
  passed TINYINT(1) NULL,
  started_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  submitted_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_test_application_attempt (application_id, attempt_no),
  KEY idx_test_application (application_id, status),
  CONSTRAINT fk_test_application FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
  CONSTRAINT fk_test_job FOREIGN KEY (job_id) REFERENCES job_postings (id) ON DELETE CASCADE,
  CONSTRAINT chk_test_status CHECK (status IN ('in_progress', 'submitted', 'expired')),
  CONSTRAINT chk_test_score CHECK (score IS NULL OR score BETWEEN 0 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS test_answers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  test_id CHAR(36) NOT NULL,
  question_id BIGINT UNSIGNED NOT NULL,
  answer_text TEXT NULL,
  is_correct TINYINT(1) NULL,
  points_awarded INT NOT NULL DEFAULT 0,
  answered_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_test_answer (test_id, question_id),
  CONSTRAINT fk_answer_test FOREIGN KEY (test_id) REFERENCES technical_tests (id) ON DELETE CASCADE,
  CONSTRAINT fk_answer_question FOREIGN KEY (question_id) REFERENCES question_bank (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE applications
  ADD COLUMN technical_score INT NULL AFTER employer_rating,
  ADD COLUMN technical_verified_at DATETIME(3) NULL AFTER technical_score;

ALTER TABLE applications
  ADD CONSTRAINT chk_application_technical_score
  CHECK (technical_score IS NULL OR technical_score BETWEEN 0 AND 100);

INSERT INTO question_bank (skill, kind, prompt, options, correct_option, answer_key, points, active, created_at) VALUES
('Node.js', 'single', 'Node.js tek iş parçacıklı olmasına rağmen çok sayıda isteği nasıl karşılar?', '["A) Her istek için yeni thread açar", "B) Event loop ve libuv ile asenkron I/O yapar", "C) İstekleri sırayla bloklar", "D) Sadece WebSocket kullanır"]', 'B', NULL, 1, 1, NOW(3)),
('Node.js', 'short', 'Node.js asenkron I/O için kullandığı C kütüphanesinin adı nedir?', NULL, NULL, 'libuv', 2, 1, NOW(3)),
('Node.js', 'single', 'Aşağıdakilerden hangisi Node.js için doğrudur?', '["A) package.json zorunludur", "B) require yalnızca ESM ile çalışır", "C) npm bağımlılık yönetimi sağlar", "D) Node tarayıcıda çalışır"]', 'C', NULL, 1, 1, NOW(3)),
('Vue.js', 'single', 'Vue 3 Composition API’de reactive() ne döndürür?', '["A) Salt okunur ref", "B) Derin reaktif proxy", "C) Yalnızca string", "D) HTML elementi"]', 'B', NULL, 1, 1, NOW(3)),
('Vue.js', 'single', 'computed() kullanmanın temel avantajı nedir?', '["A) Her render’da yeniden hesaplar", "B) Bağımlılıkları önbelleğe alır", "C) DOM’a doğrudan yazar", "D) API çağrısı yapar"]', 'B', NULL, 1, 1, NOW(3)),
('Vue.js', 'single', 'v-model hangi davranışı sağlar?', '["A) İki yönlü veri bağlama", "B) Sadece stil bağlama", "C) Route yönlendirme", "D) Sunucu render"]', 'A', NULL, 1, 1, NOW(3)),
('MySQL', 'single', 'InnoDB ile MyISAM arasındaki temel fark nedir?', '["A) InnoDB transaction ve FK destekler", "B) MyISAM JSON destekler", "C) InnoDB yalnızca okuma yapar", "D) MyISAM foreign key zorunludur"]', 'A', NULL, 1, 1, NOW(3)),
('MySQL', 'single', 'Composite index (a,b) hangi sorguda daha etkilidir?', '["A) WHERE b = ?", "B) WHERE a = ? AND b = ?", "C) ORDER BY c", "D) WHERE b LIKE ?"]', 'B', NULL, 1, 1, NOW(3)),
('MySQL', 'short', 'Sorgu planını görmek için kullanılan SQL komutu nedir?', NULL, NULL, 'EXPLAIN', 2, 1, NOW(3)),
('Docker', 'single', 'Docker image ile container arasındaki ilişki nedir?', '["A) Container image’ın çalışan örneğidir", "B) Image container’ın çalışan örneğidir", "C) İkisi aynıdır", "D) Container yalnızca dosyadır"]', 'A', NULL, 1, 1, NOW(3)),
('Docker', 'single', 'Dockerfile’da CMD ile ENTRYPOINT arasındaki fark nedir?', '["A) CMD override edilebilir, ENTRYPOINT daha sabittir", "B) İkisi aynıdır", "C) ENTRYPOINT yalnızca port açar", "D) CMD volume oluşturur"]', 'A', NULL, 1, 1, NOW(3)),
('Docker', 'single', 'Veri kalıcılığı için hangisi kullanılır?', '["A) Volume", "B) Container layer", "C) ENV", "D) EXPOSE"]', 'A', NULL, 1, 1, NOW(3)),
('gRPC', 'single', 'gRPC hangi taşıma protokolünü kullanır?', '["A) HTTP/1.0", "B) HTTP/2", "C) FTP", "D) SMTP"]', 'B', NULL, 1, 1, NOW(3)),
('gRPC', 'single', 'gRPC sözleşmesi tipik olarak hangi dosyada tanımlanır?', '["A) package.json", "B) .proto", "C) .env", "D) Dockerfile"]', 'B', NULL, 1, 1, NOW(3)),
('gRPC', 'single', 'Unary RPC ne demektir?', '["A) Tek istek, tek yanıt", "B) Çok istek, tek yanıt", "C) Yalnızca stream", "D) Sadece HTTP GET"]', 'A', NULL, 1, 1, NOW(3)),
('REST', 'single', 'Hangi HTTP metodu idempotent kabul edilir?', '["A) POST", "B) PUT", "C) PATCH", "D) CONNECT"]', 'B', NULL, 1, 1, NOW(3)),
('REST', 'single', 'Kaynak bulunamadığında hangi durum kodu uygundur?', '["A) 200", "B) 301", "C) 404", "D) 500"]', 'C', NULL, 1, 1, NOW(3)),
('REST', 'single', 'PUT ile PATCH arasındaki temel fark nedir?', '["A) PUT tüm kaynağı, PATCH kısmi güncellemeyi hedefler", "B) İkisi aynıdır", "C) PATCH yalnızca siler", "D) PUT yalnızca okur"]', 'A', NULL, 1, 1, NOW(3)),
(NULL, 'single', 'Git’te merge ile rebase arasındaki fark nedir?', '["A) Merge geçmişi korur, rebase geçmişi yeniden yazar", "B) İkisi aynıdır", "C) Rebase sadece siler", "D) Merge uzak sunucuya bağlanır"]', 'A', NULL, 1, 1, NOW(3)),
(NULL, 'single', 'HTTP 401 ile 403 arasındaki fark nedir?', '["A) 401 kimlik doğrulama, 403 yetki hatası", "B) İkisi aynıdır", "C) 403 sunucu hatasıdır", "D) 401 yönlendirmedir"]', 'A', NULL, 1, 1, NOW(3)),
(NULL, 'single', 'Test piramidinde en fazla hangi test türü bulunur?', '["A) E2E", "B) Unit", "C) Manuel", "D) Yük"]', 'B', NULL, 1, 1, NOW(3));
