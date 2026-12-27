# Veritabanı Şeması — DB Dersi Teslimi

MySQL 8.4.9 · `employment_oltp` · `utf8mb4_0900_ai_ci`

## 1. ER modeli

```mermaid
erDiagram
  users ||--o| candidate_profiles : has
  cities ||--o{ candidate_profiles : city
  cities ||--o{ companies : city
  users ||--o{ cvs : owns
  users ||--o{ applications : applies
  users ||--o{ job_postings : employer
  companies ||--o{ job_postings : posts
  cities ||--o{ job_postings : located
  cvs ||--o{ applications : used_in
  job_postings ||--o{ applications : receives
  job_postings ||--o{ job_requirements : requires
  skills ||--o{ job_requirements : used
  users ||--o{ candidate_skills : has
  skills ||--o{ candidate_skills : used
```

## 2. Tablolar

| Tablo | Amaç | Anahtar / ilişki |
|---|---|---|
| `users` | Aday/işveren/admin kimliği | PK `id`; UNIQUE `email`; CHECK role; `password_hash` (bcrypt, NULL Google-only); `auth_provider` (`password`/`google`); `email_verified_at` |
| `candidate_profiles` | Aday profili (1:1 users) | PK/FK `user_id`; FK `city_id`; LinkedIn/GitHub/portfolyo URL'leri; `photo_path`; `is_job_seeking` |
| `cities` | Şehir boyutu | PK `id`; UNIQUE `name` |
| `companies` | Şirket boyutu | PK `id`; UNIQUE `name`; FK `city_id`; `about`, `industry` |
| `skills` | Yetkinlik boyutu | PK `id`; UNIQUE `name` |
| `candidate_skills` | Aday ↔ skill (M:N) | PK (`candidate_id`,`skill_id`); FK'ler |
| `cvs` | CV kaydı; deneyim/eğitim/proje JSON | PK `id`; FK `candidate_id`; `template` |
| `job_postings` | İlan; Jooble/Lever/internal | PK `id`; FK `employer_id`,`company_id`,`city_id`; UNIQUE (`source`,`external_id`); `is_demo` seed filtresi; source `internal`/`jooble`/`lever` |
| `job_requirements` | İlan ↔ skill (M:N) | PK (`job_id`,`skill_id`); FK'ler |
| `applications` | Başvuru + skor snapshot | PK `id`; FK `candidate_id`,`job_id`,`cv_id`; UNIQUE (`candidate_id`,`job_id`); `employer_note`, `employer_rating`, `technical_score` |

Ek destek ve modül tabloları (30 — toplam **40 tablo**): `schema_migrations` (migration takibi), `application_status_history` (durum geçmişi), `question_bank` (soru bankası), `technical_tests` (oturum/sonuç), `test_answers` (cevaplar), `conversations`/`messages` (başvuru ve ilan bazlı mesajlaşma), `notifications` (uygulama içi bildirim), `interviews` (mülakat kayıtları ve Meet linki/katılım onayı), `user_google_tokens` (AES-256-GCM şifreli Google OAuth token'ları), `email_verification_codes` (e-posta doğrulama kodları), `password_reset_codes` (şifre sıfırlama kodları), `ai_plans` (onay bekleyen AI planları ve idempotent sonuçları), `audit_log` (admin moderasyon kaydı); profil detay ve aktivite tabloları: `candidate_experiences`, `candidate_educations`, `candidate_projects`, `candidate_certificates`, `candidate_languages`, `candidate_job_activities`; şirket çalışma alanı: `company_members`, `company_invites`; akademik araştırma modülü: `research_institutions`, `research_labs`, `research_opportunities`, `saved_research_opportunities`, `research_applications`, `student_research_profiles`, `academic_identities`, `academic_works`. Ek kolonlar: `users.is_active`, `users.is_academic`, `users.legal_accepted_at`, `applications.deleted_at` vb.

## 3. Normalizasyon

- Çekirdek ilişkiler 3NF: `users`, `cities`, `companies`, `skills`, `job_postings`, `applications`.
- `candidate_skills` ve `job_requirements` M:N köprüleri; tekrar eden skill metni yok.
- CV'nin deneyim/eğitim/proje detayları **yarı yapılı** veri olarak JSON'da tutulur; yetkinlikler normalize edilir. Bu, CV içeriğinin değişken şeması için bilinçli tercih.
- `job_postings.company` / `city` alanları Jooble'dan gelen ham metin snapshot'ıdır; `company_id` / `city_id` normalize referanslardır. İkisi birlikte kullanılır.
- `applications.match_components` / `matched_skills` / `missing_skills` skor snapshot'ıdır; skor sonradan değişse de başvuru anı korunur. Türetilmiş veri olduğu için normalizasyon raporunda gerekçelendirilir.

## 4. Constraint'ler (001–046 güncel şema; `information_schema` ölçümü, 27.12.2026)

| Tür | Adet | Örnek |
|---|---:|---|
| PK | 40 | `users.id`, `cvs.id`, `applications.id` (her tabloda PK var) |
| FK | 55 | `cvs.candidate_id → users.id`, `applications.job_id → job_postings.id`, `applications.cv_id → cvs.id` |
| UNIQUE | 16 | `users.email`, `job_postings(source, external_id)`, `applications(candidate_id, job_id)`, `skills.name` |
| CHECK | 21 | role/status/source, `match_score BETWEEN 0 AND 100`, `weight > 0`, `mandatory IN (0,1)` |
| NOT NULL | 251 | `cvs.title`, `applications.match_score`, `job_postings.title` |
| DEFAULT | 61 | `job_postings.openings`, `users.is_active` |

FK silme stratejisi: 43 `ON DELETE CASCADE`, 10 `SET NULL`, 2 `RESTRICT`.
`chk_application_status` değerleri: `applied`, `reviewing`, `shortlisted`, `rejected`, `interview`, `withdrawn` (`reviewing` 046 ile eklendi).

## 5. View'lar (5)

| View | Amaç |
|---|---|
| `vw_job_catalog` | İlan + şirket + şehir + gereksinim sayısı |
| `vw_employer_shortlist` | İşveren başvuran listesi; e-posta maskeli; skill overlap |
| `vw_candidate_gap_report` | Başvurulan ilanda eksik yetkinlikler |
| `vw_city_skill_demand` | Şehir × yetkinlik talebi (smart city KPI) |
| `vw_application_funnel` | İlan başına başvuru/ shortlist/ mülakat/ red dönüşümü |

## 6. Stored procedure (2)

| SP | Görev | Kullanım |
|---|---|---|
| `sp_apply_to_job` | Başvuru ekle; duplicate kontrolü | `applications.repository.mysql.create` |
| `sp_set_application_status` | Durum güncelle; geçersiz durumu reddet | `applications.repository.mysql.update` |

## 7. UDF (2)

| Fonksiyon | Görev | Kullanım |
|---|---|---|
| `fn_mask_email` | `c***@example.com` | `vw_employer_shortlist` |
| `fn_skill_overlap_score` | CV skill / ilan gereksinim yüzdesi | `vw_employer_shortlist` |

Örnek:

```sql
SELECT fn_mask_email('candidate@example.com'); -- c***@example.com
SELECT fn_skill_overlap_score('<cv_id>', '<job_id>'); -- 66.67
```

## 8. Roller ve maskeleme

```bash
mysql -u root -h 127.0.0.1 --protocol=TCP < db/security/roles.sql
```

- `role_candidate`: `vw_job_catalog`, `vw_candidate_gap_report` SELECT.
- `role_employer`: `vw_employer_shortlist` (maskeli e-posta), `vw_application_funnel` SELECT.
- `role_bi`: `vw_city_skill_demand`, `vw_application_funnel`, `vw_job_catalog` SELECT.
- MySQL'de native RLS yok; maskeleme view + grant ile yapılır.
- `app_user` uygulama servisidir; tablolara tam erişimi vardır. Roller raporlama/örnek kullanıcılar içindir.

## 9. Performans stratejisi

- PK/FK index'leri otomatik.
- `uq_application_candidate_job` — duplicate başvuru engeli.
- `idx_application_job_rank (job_id, match_score DESC, applied_at ASC)` — işveren shortlist'ini sort etmeden okur.
- `idx_application_candidate (candidate_id, applied_at)` — aday başvurularını ters sırada okur.
- `idx_job_source_posted (source, posted_at)` — `WHERE source = ? ORDER BY posted_at DESC` filtresi + sırası.
- `idx_job_source_status (source, status)`, `idx_job_posted (posted_at)` — ek feed/filtre yolları.
- `candidate_skills` / `job_requirements` PK'leri M:N sorguları için.
- Filtreler SQL'de: `/api/jobs?source=&city=&q=` tüm tabloyu çekip JS'te filtrelemez.
- Seed: 551 ilan, 5.001 başvuru, 2.153 ilan gereksinimi.
- `EXPLAIN ANALYZE` önce/sonra: `docs/performance-evidence.md`; ham çıktı `docs/performance-before.txt`, `docs/performance-after.txt`.
- Q1 ve Q2'de `Sort` adımı index ile kalktı; Q3 ters index okuması; Q4 view 121 grubu ~9 ms'de üretiyor.
- Materialized view yok; ölçek büyürse özet tablo + periyodik yenileme.

## 10. Kanıtlar

- Migration: `db/migrations/001_init.sql` … `046_application_status_reviewing.sql` (46 dosya)
- Seed: `db/seed/benchmark_data.sql` (idempotent), `db/seed/explain_queries.sql`
- Roller: `db/security/roles.sql`
- Seed testi: 222 user, 201 CV, 551 benchmark ilanı, 2.153 gereksinim, 5.001 başvuru. Benchmark ilanları `is_demo=1`; kullanıcı feed'inde görünmez.
- `vw_employer_shortlist`: `c***@example.com`, `skill_overlap_score 66.67`.
- `vw_candidate_gap_report`: eksik `gRPC`.
- `vw_city_skill_demand`: İstanbul × Node.js/MySQL/gRPC.
- `sp_apply_to_job` + `sp_set_application_status` uygulama akışında çalıştı.
- API restart sonrası veri kalıcı.
- Auth: bcrypt cost 12; `password_hash` 60 karakter; kayıt/giriş `/api/auth/*`.
- Performans: `docs/performance-evidence.md` (Q1/Q2 sort kaldırıldı, Q3 index, Q4 view).

## 11. Güncel durum

DB sunumu hazır (`docs/DB-Sunum.pptx` / `.pdf`). Rol/maskeleme canlı demo ekranı opsiyoneldir. LLM, teknik test ve Meet servisleri tamamlandı; veri katmanı bu modüllerle birlikte çalışıyor.
