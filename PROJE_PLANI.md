# Akıllı İstihdam Platformu — Birleşik Proje Planı

Son güncelleme: 2026-11-30  
Durum: Adım 21 — Profil, CV eğitim/proje, PDF ön-doldurma, canlı önizleme ve 2 şablon tamamlandı.

Kalan işler: `docs/YAPILACAKLAR.md` (P0/P1/P2).

Kaynaklar:

- `Veritabanı/Veritabanı.txt` — DB dersi isterleri (track seçimli).
- `soa/DOC-20261012-WA0002(3)(1).pdf` — SOA proje önerisi (ekip hazırladı).
- SOA dersinin gerçek isterleri (ekip teyit etti): 6 katmanlı SOA, SOAP, gRPC, Node.js/Vue.js API, en az 1 hazır API.

## 1. Kararlar

| Konu | Karar |
|---|---|
| Proje sayısı | Tek proje, iki ders |
| DB dersi track'i | **MySQL 8.0/8.4 — RDBS track** |
| MsSQL/SSAS/SSIS | **Kapsam dışı** (veri ambarı, küp, .NET ADOMD, SSDT yok) |
| SOA | 6 katman + SOAP + gRPC + Node.js/Vue.js + Jooble |
| Ortam | Sadece localhost; canlıya alma yok |
| LLM | Kapsamda (Gemini önerilir); core sonrası |
| Google Meet | Kapsamda; core sonrası |
| Süre | 1 ay |
| Track teyidi | Gerekmiyor; `Veritabanı.txt` tek kaynak |
| Public API | Node.js; Vue sadece Node'u çağırır |
| Veritabanı | Tek MySQL: `employment_oltp` |

### Teknoloji yığını (kilit)

| Katman | Seçim |
|---|---|
| Runtime | Node.js 20+ (kurulu: v26) |
| Backend | Express 4, JavaScript (ESM) |
| DB | MySQL 8.4 LTS, `utf8mb4` |
| DB erişimi | `mysql2/promise`, SQL-first (ORM yok) |
| Auth | JWT + bcryptjs |
| Validation | zod |
| Frontend | Vue 3 + Vite + Vue Router + Pinia + Element Plus |
| SOAP | `soap` |
| gRPC | `@grpc/grpc-js` + `@grpc/proto-loader` |
| LLM | Gemini (REST) |
| Meet | `googleapis` |
| API portu | 3100 |
| Vue portu | 5173 |
| SOAP portu | 8081 |
| gRPC portu | 50051 |

## 2. Kapsam

| Alan | Kapsam |
|---|---|
| DB dersi | 6+ varlık, normalizasyon, 5 constraint/3 tür, performans, 2 SP, 5 view, 2 UDF, yetki/maskeleme, Vue front-end |
| SOA dersi | 6 katman, SOAP, gRPC, Node.js/Vue.js API, Jooble |
| Ürün | CV, ilan, skor, başvuru, teknik test, işveren shortlist, mülakat |
| Ek | LLM gap/özet, Google Meet linki |
| Çıkan | SSAS, SSIS, veri ambarı, OLAP küp, .NET ADOMD köprüsü, SSDT/Visual Studio |

Kural: **Her DB nesnesi bir ürün akışında çağrılır.** Dekoratif view/SP/UDF yok.

## 3. Mimari

```mermaid
flowchart LR
  V["Vue 3<br/>aday · işveren · analitik"] --> N["Node.js API<br/>REST + JWT"]
  N --> DB[("MySQL 8<br/>employment_oltp")]
  N --> SOAP["SOAP servisi<br/>WSDL"]
  N --> GRPC["gRPC servisi<br/>.proto"]
  N --> JOB["Jooble adaptörü"]
  N --> LLM["LLM Gateway<br/>Gemini"]
  N --> MEET["Google Calendar/Meet"]
  SOAP --> DB
  GRPC --> DB
  JOB --> DB
  LLM --> DB
  MEET --> DB
```

Localhost bileşenleri:

| Bileşen | Port | Not |
|---|---|---|
| MySQL | 3306 | Tek DB |
| Node API | 3100 | REST + JWT |
| SOAP | 8081 | WSDL |
| gRPC | 50051 | `.proto` |
| Vue (Vite) | 5173 | SPA |

### SOA 6 katman eşlemesi

| Katman | Bileşen |
|---|---|
| 1 Business Domain | İstihdam ekosistemi, şehir, yetkinlik taksonomisi |
| 2 Business Processes | CV → profil, Jooble ingest, eşleştirme, başvuru, test, mülakat |
| 3 Business Services | Candidate, Job, Matching, Test, Chat, Interview |
| 4 Infrastructure & Utility | API gateway/JWT, SOAP, gRPC, logging |
| 5 Service Realizations | Node servisleri, Vue, SQL scriptleri, LLM adaptörü |
| 6 Operational Systems | MySQL, Jooble, Google Meet, dosya deposu |

## 4. MySQL veri modeli

| Modül | Tablolar | Saklanan |
|---|---|---|
| Kimlik | `users` | email, password_hash, rol |
| Aday profili | `candidate_profiles`, `cities` | ad, başlık, şehir, özet |
| CV | `cvs`, `skills`, `candidate_skills` | dosya yolu/hash, çıkarılan metin, parsed JSON, yetkinlikler |
| İşveren | `companies` | şirket, şehir, iletişim |
| İlan | `job_postings`, `job_requirements` | Jooble raw JSON + normalize alanlar + gereksinimler |
| Eşleştirme | `match_scores` | toplam skor + bileşen JSON + model versiyonu |
| Başvuru | `applications` | durum, skor snapshot |
| Test | `technical_tests`, `test_questions`, `test_answers`, `test_results` | sorular, cevaplar, puan |
| Mülakat | `interviews` | tarih, `meet_link`, `calendar_event_id` |
| Chat/LLM | `conversations`, `messages`, `llm_interactions` | mesajlar, prompt/response, token, süre, durum |
| Bildirim/Audit | `notifications`, `audit_log` | olay kaydı |

### Saklama kuralları

- PDF/CV binary → disk (`uploads/`); MySQL'de yol, hash, mime, boyut, metin, parsed JSON.
- PDF BLOB olarak DB'ye konmaz.
- API key/secret → `.env`; DB'ye konmaz.
- LLM chat → MySQL; ayrı MongoDB gerekmez. JSON kolonlar yeterli.
- Jooble ham payload → `job_postings.raw_payload` (JSON); normalize alanlar aynı tabloda; gereksinimler `job_requirements`.
- Meet kaydı yok.

## 5. DB dersi isterleri → karşılık

| İster | Karşılık | Kanıt |
|---|---|---|
| ≥6 varlık | 10 çekirdek tablo; planlanan modüllerle 15+ | ERD (`docs/db-schema.md`) |
| Normalizasyon | 3NF çekirdek; `raw_payload` ve `applications.match_components` gerekçeli türetilmiş | normalizasyon raporu |
| Anahtar/bütünlük | PK/FK, UNIQUE, ON DELETE stratejisi, SP atomikliği | şema + test |
| ≥5 constraint / 3 tür | PK, FK, UNIQUE, CHECK, NOT NULL | constraint kataloğu |
| Performans | composite/descending index, SQL-side filtre, `EXPLAIN ANALYZE` | `docs/performance-evidence.md` |
| 2 SP | `sp_apply_to_job`, `sp_set_application_status` | `CALL` + uygulama akışı |
| 5 view | `vw_job_catalog`, `vw_employer_shortlist`, `vw_candidate_gap_report`, `vw_city_skill_demand`, `vw_application_funnel` | `SELECT` + ekran |
| 2 UDF | `fn_mask_email`, `fn_skill_overlap_score` (scalar) | `SELECT` + ekran |
| Yetki/maskeleme | roller, `GRANT`, maskeli view | rol demosu |
| Front-end | Vue aday/işveren panelleri | ekran |

Notlar:

- MySQL 8.0.16+ kullan; `CHECK` ancak bu sürümden sonra uygulanır.
- MySQL'de native RLS yok; yetki/maskeleme roller + `GRANT` + `SQL SECURITY DEFINER` view + uygulama kontrolü ile yapılır.
- Stored function tablo döndüremez; gap analizi view veya SP ile yapılır.
- Materialized view yok; özet tablo + periyodik yenileme kullanılır.

## 6. SOA isterleri → karşılık

| İster | Karşılık | Kanıt |
|---|---|---|
| 6 katmanlı SOA | Bölüm 3'teki eşleme | mimari diyagram + deck |
| SOAP | `MatchScoreService` (WSDL): `GetMatchScore`, `GetGapAnalysis` | WSDL + istek/yanıt |
| gRPC | `TestEvaluationService` (`.proto`): `Evaluate` | `.proto` + çağrı logu |
| Node.js/Vue.js API | Node REST API + Vue 3 SPA | repo + canlı demo |
| ≥1 hazır API | Jooble REST | API key + canlı çekim |

## 7. 4 haftalık plan

| Hafta | Hedef | Çıkış |
|---|---|---|
| 1 | MySQL kurulumu, şema v1, Node/Vue iskelet, key başvuruları, SOAP/gRPC echo | Stack kanıtlı; şema + seed |
| 2 | Ürün akışı + 5 view/2 SP/2 UDF + LLM gap + Meet link | Uçtan uca ürün |
| 3 | Performans/güvenlik kanıtı + Vue panelleri + analitik view'lar | DB rubriği kanıtlı |
| 4 | Sertleştirme + demo + iki deck + kuru prova | Teslim |

### İlk 5 gün

1. MySQL 8.4 LTS kur; `utf8mb4`; `employment_oltp` DB; app user.
2. Node `mysql2` bağlantı testi; `.env`.
3. ERD v1: 15 tablo + ilişkiler.
4. Constraint + 5 view + 2 SP + 2 UDF listesi.
5. Node/Vue iskelet + JWT + tek CRUD.
6. SOAP + gRPC echo.
7. Jooble key + Gemini key + Google Cloud projesi (bekleme olabilir).

### Hafta 1 çıkış kriteri

- Vue → Node → MySQL tek akış çalışıyor.
- Şema v1 + seed hazır.
- SOAP ve gRPC echo çağrıları kanıtlı.
- Jooble/LLM/Google başvuruları yapılmış.

## 8. Teslim

| | DB dersi | SOA dersi |
|---|---|---|
| Deck | ERD, 3NF, constraint, SP/view/UDF, `EXPLAIN`, roller/maskeleme, Vue ekranı | 6 katman, WSDL/SOAP, `.proto`/gRPC, Node/Vue, Jooble |
| Kanıt | SQL scriptleri, `EXPLAIN` çıktısı, rol demosu | WSDL, `.proto`, API çağrısı, canlı demo |
| Ortak | Aynı repo, aynı MySQL, aynı demo | Aynı |

- Tek GitHub repo; iki deck aynı diyagram kaynağından üretilir.
- Repo ve Trello linkleri iki sunumda da görünür.
- Demo sırası: CV → ilan → skor → başvuru → test → shortlist → mülakat → panel.

## 9. Riskler

| Risk | Önlem |
|---|---|
| 1 ay süre | LLM/Meet core sonrası; PDF import/chatbot kapsam dışı |
| Jooble key gecikmesi | Fixture + adapter; key gelince canlıya dön |
| Google OAuth kurulumu | Kullanıcı OAuth akışı; service account değil; localhost redirect |
| MySQL gotcha'ları | 8.0.16+; function izinleri; RLS yok; materialized view yok |
| Tek makine demo | 16 GB+ RAM; önceden seed; demo öncesi servisleri hazırla; ekran kaydı yedeği |
| İki deck kayması | Tek diyagram kaynağı; iki deck |
| Kapsam kayması | Core: DB 10 + SOA 5; LLM/Meet sonra |

## 10. Kaldığımız yer / sıradaki adım

Tamamlanan:

- Proje iskeleti + `/health` + `/health/db`.
- bcrypt kayıt/giriş (`POST /api/auth/register`, `/login`) + JWT `requireAuth`/`requireRole`.
- CV modülü (memory repo): CRUD + aktive + PDF upload; `server/uploads/cv/`.
- Vue 3 CV ekranları: login, liste, form, detay, PDF upload; `web/`.
- PDF metin çıkarımı: `pdf-parse` → `rawText`; detay ekranında ilk 2000 karakter.
- SOAP: `GetCvSummary`, `ValidateCv` (8081, WSDL).
- gRPC: `CvAnalysisService.AnalyzeCv` (50051, `.proto`).
- UI: SOAP/gRPC sonuçları detay ekranında.
- Jooble adapter: gerçek API + 10 dk cache + fixture fallback.
- İlan/işveren modülü: liste, detay, kurum içi CRUD, Jooble import; Vue ekranları.
- Jooble canlı test: `Node.js` / `İstanbul` → 53 sonuç, 20 içe aktarıldı; key `.env`'de (gitignored), repoda yok.
- SOA mimari iskeleti: `docs/soa-mimari.md` (6 katman), `docs/service-registry.json`, `docs/soa-sunum-iskeleti.md`.
- SOA sunum deck'i: `docs/SOA-Sunum.pptx` (16 slayt).
- Ham protokol kanıtı: `docs/protocol-evidence.md`, SOAP request/response XML, gRPC JSON.
- REST OpenAPI: `docs/openapi.yaml` (19 path, 24 schema).
- Eşleştirme: skill %60 + metin %25 + deneyim %15; `modelVersion v1`.
- Başvuru: skor snapshot, duplicate 409, işveren shortlist/mülakat/red, aday geri çekme.
- UI: uyum skoru, başvurular, başvuranlar; ekran görüntüleri `docs/`.
- MySQL 8.4.9: local data dir `.mysql/data`, port 3306; `scripts/start-mysql.bat` / `stop-mysql.bat`.
- Şema: `db/migrations/001_init.sql` (cvs, job_postings, applications).
- Repository factory: `DB_DRIVER=mysql` → MySQL; `DB_DRIVER=memory` → fallback.
- Kalıcılık testi: API restart sonrası CV/ilan/başvuru duruyor; Jooble import 20 insert + 20 update.
- DB şeması: 10 tablo, FK/CHECK/UNIQUE, 5 view, 2 SP, 2 UDF, roller/maskeleme.
- Kanıt: `docs/db-schema.md`; `db/migrations/002_core_schema.sql`; `db/security/roles.sql`.
- Seed: 551 ilan, 5.001 başvuru, 2.153 gereksinim (`db/seed/benchmark_data.sql`).
- Performans: `idx_job_source_posted`, `idx_application_job_rank`; Q1/Q2 sort kaldırıldı; `EXPLAIN ANALYZE` önce/sonra (`docs/performance-evidence.md`).
- Filtreler SQL'e taşındı (`jobs.repository.mysql.list`).
- Slayt uyumu: `docs/db-ders-uyumu.md` (RDBS track, MySQL↔MsSQL karşılıkları).
- DB sunumu: `docs/DB-Sunum.pptx` + `docs/DB-Sunum.pdf` (10 slayt).
- UI/UX: tüm ekranlar "İstihdam Masası" editorial sistemiyle yenilendi; mobil menü, formlar, aday/işveren panelleri.
- Auth düzeltmesi: `/api/auth/me` `sub` → `id` normalize edildi; işveren sahipliği reload sonrası korunuyor.
- Gerçek auth: bcrypt cost 12, şifre politikası, JWT 7 gün, kayıt/giriş/me; `docs/auth.md`.
- Jooble canlı arama: `GET /api/jobs/jooble/search` + `/jobs` paneli; totalCount gösterilir, 20 sonuç DB'ye aktarılabilir.
- Lever kaynağı: Trendyol, Peak Games, DreamGames public board'ları; `/api/jobs/lever/search` + import. 75 ilan tarandı, 15 software/İstanbul eşleşmesi aktarıldı.
- Benchmark seed: `is_demo=1`; kullanıcı feed'inde görünmez. Feed 21 gerçek/ kurum içi ilan + canlı Jooble araması.

Sıradaki:

- Demo provası + ekran kaydı yedeği.
- LLM parse (Gemini key).
- Teknik test + Chat/LLM + Meet servisleri.

Açık işler:

- Gemini API key.
- Google Cloud/OAuth.
- Ekip mevcudu ve rol dağılımı.
