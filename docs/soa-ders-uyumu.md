# SOA Dersi (YZM 3219) ↔ Proje Uyumu

Kaynak: `soa/slaytlar/SOA1.pdf` (Sayfa 8 — Proje İsterleri) ve `soa/DOC-20261012-WA0002(3)(1).pdf` (Aşama 1 Proje Önerisi).

## 1. Veritabanı Güncelleme Notu (PostgreSQL → MySQL 8.4)

Aşama 1 önerisinde Katman 6 (Operational Systems) altında **PostgreSQL** yazılmıştı. Veritabanı Yönetim Sistemleri dersi ile tek veritabanı ve tek şema üzerinden ilerlemek amacıyla üretim ve geliştirme ortamında **MySQL 8.4 (`employment_oltp`, InnoDB, `utf8mb4_0900_ai_ci`)** kullanılmaktadır.

## 2. 6 Katmanlı SOA Mimarisi Eşlemesi (Papazoglou, 2012)

| Katman | Açıklama | Projede Karşılığı |
|---|---|---|
| **Katman 1 — Business Domain** | Akıllı şehir yerel istihdam ve yetenek ekosistemi | Aday, işveren ve akademik araştırma rolleri; şehir × yetkinlik iş gücü talebi modeli (`vw_city_skill_demand`). |
| **Katman 2 — Business Processes** | Uçtan uca iş süreçleri ve orkestrasyon | Profil/PDF içe aktarma → ilan eşleştirme → başvuru → teknik test → mesajlaşma → Google Meet mülakat planlama ve `ai_plans` onay akışı. |
| **Katman 3 — Business Services** | İş mantığı servisleri | `server/src/modules/` altındaki 18 modül: `profile`, `jobs`, `applications`, `matching`, `tests`, `meet`, `messages`, `research`, `ai`, `analytics`, `companies`, `admin`, `auth`, `cv`, `notifications`, `events`, `locations`, `users`. |
| **Katman 4 — Infrastructure & Utility** | Altyapı ve protokol servisleri | JWT/RBAC (`requireRole`), e-posta doğrulama (`requireVerifiedEmail`), Gemini Gateway, Brevo SMTP Mailer, SOAP/WSDL (`8081`), gRPC (`50051`), SSE (`events`), AES-256-GCM token şifreleme. |
| **Katman 5 — Service Realizations** | Bileşen ve algoritma gerçeklemeleri | Node.js/Express bileşenleri, `cv.parser.js`, `job-document-import.service.js`, `profile.merge.js`, `matching.service.js`, `ai/tools.js`. |
| **Katman 6 — Operational Systems** | Veri depoları ve dış IT varlıkları | **MySQL 8.4 (`employment_oltp`)**, Jooble API, Lever API, Google OAuth/Calendar/Meet API, Google Gemini API, Nature Careers RSS, Brevo SMTP. |

## 3. Protokol ve Teknoloji İsterleri

### SOAP / WSDL (XML)
- **WSDL tanımı:** `server/src/soap/cv-service.wsdl` (`CvService`, Document/Literal; operasyonlar: `GetCvSummary`, `ValidateCv`).
- **Sunucu ve istemci:** `server/src/soap/cv-soap-server.js` (`127.0.0.1:8081/cv?wsdl`) ve `server/src/soap/cv-soap-client.js`.
- **Dışarıya açık salt-okunur WSDL endpoint'i (Coolify & yerel):**
  - Yerel backend: `http://127.0.0.1:3100/api/soap/wsdl` (ve `http://127.0.0.1:8081/cv?wsdl`)
  - Yerel Vite proxy: `http://localhost:5173/api/soap/wsdl`
  - Üretim (Coolify): `https://jobridge.samilk.dev/api/soap/wsdl`
- **REST → SOAP köprüleri:** `GET /api/cvs/:id/soap-summary`, `GET /api/cvs/:id/soap-validation` (`server/src/modules/cv/cv.routes.js`).

### gRPC (Protocol Buffers — proto3)
- **Şema tanımı:** `server/src/grpc/cv.proto` (`CvAnalysisService.AnalyzeCv`, `TechnicalTestService.EvaluateTest`).
- **Sunucu ve istemci:** `server/src/grpc/cv-grpc-server.js` (`127.0.0.1:50051`) ve `server/src/grpc/cv-grpc-client.js`.
- **Canlı iş akışı kullanımı:** Teknik test değerlendirmesi doğrudan `evaluateTechnicalTestGrpc` ile gRPC üzerinden çalışır (`server/src/modules/tests/technical-test.service.js`).
- **REST → gRPC köprüsü:** `GET /api/cvs/:id/grpc-analysis` (`server/src/modules/cv/cv.routes.js`).

### REST API & Ön Yüz
- **Backend:** Node.js 20+ / Express REST API (`server/src/`).
- **Frontend:** Vue 3 / Vite / Pinia / Element Plus (`web/src/`).

### Hazır / Dış API Entegrasyonları (6 Adet)
1. **Jooble REST API** (`server/src/integrations/jooble`) — Canlı iş ilanları.
2. **Lever API** (`server/src/integrations/lever`) — Dış ilan kaynağı.
3. **Google Gemini API** (`server/src/integrations/gemini`) — Belge ayrıştırma, asistan ve teknik soru üretimi.
4. **Google OAuth + Calendar/Meet API** (`server/src/integrations/google`, `server/src/modules/meet`) — Oturum açma ve mülakat toplantısı oluşturma.
5. **Nature Careers RSS** (`server/scripts/import-research-rss.js`) — Akademik araştırma ilanları.
6. **Brevo SMTP** (`server/src/integrations/mail`) — E-posta doğrulama ve şifre sıfırlama kodları.
