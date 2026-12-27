# Ders Uyum Raporu — SOA ve VTYS: Tarama, Test ve Düzenleme Kayıtları

Tarih: 27.12.2026 · Ortam: Docker (`jobridge-app`, Node 20) + MySQL 8.4.13 (`employment_oltp`) · Adres: `http://localhost:3100`

Bu belge, projenin iki dersin isterlerine göre taranmasının, uçtan uca test edilmesinin ve bu sırada yapılan düzenlemelerin kaydıdır. Sayılar çalışan veritabanından (`information_schema`) ve çalışan API'den alınmıştır.

## 1. Özet

| Ders | Sonuç | Açık nokta |
|---|---|---|
| SOA (YZM 3219) — 6 katmanlı mimari | 6 katmanın tamamı ve SOAP / gRPC / REST isterleri karşılanıyor | Google Calendar/Meet ve Brevo SMTP canlı test edilmedi; arayüz tarayıcıda test edilmedi |
| VTYS — RDBMS (MySQL) | 10 rubrik maddesinin tamamı karşılanıyor | View ve UDF'ler uygulama kodundan çağrılmıyor; benchmark seed'i bu veritabanında yüklü değil |

Test sırasında 2 hata ve 1 mantık açığı bulundu, üçü de düzeltildi (bkz. §5). Docker veritabanında hiç oluşturulmamış olan roller uygulandı (bkz. §4.3).

## 2. Yöntem ve kapsam

- **Kod taraması:** `README.md`, `docs/soa-ders-uyumu.md`, `docs/db-*.md`, `server/src/`, `db/migrations/`, `db/security/`.
- **Birim testleri:** sunucu `npm run check` (lint + 105 test), web `npm test` (5 test) — hepsi geçti.
- **Uçtan uca test:** Aday ve işveren için ayrı test hesapları açılarak, tarayıcı sayfalarının çağırdığı REST API üzerinden yürütüldü (yaklaşık 100 adım).
- **Veritabanı kontrolü:** Çalışan MySQL üzerinde `information_schema` sorguları, view/UDF çağrıları, `EXPLAIN`, rol testi.

Kapsam dışı kalanlar:

- Arayüz tarayıcıda (Edge/Chrome) tıklanarak test edilmedi; bu oturumda tarayıcı kontrol aracı yoktu. Sunucu davranışı doğrulandı, ekranların görünümü ve form davranışı doğrulanmadı.
- SOA isterlerinin asıl kaynağı olan `soa/slaytlar/SOA1.pdf` repoda yok; karşılaştırma `docs/soa-ders-uyumu.md` üzerinden yapıldı.
- Mülakat oluşturma, işverenin kendi Google hesabını bağlamasını gerektirdiği için test edilemedi.

Test için açılan tüm hesaplar, ilanlar, şirket kayıtları ve geçici veritabanı kullanıcısı test sonunda silindi.

## 3. SOA dersi — 6 katmanlı mimari

### 3.1 Katman eşlemesi

| Katman | Projede karşılığı | Doğrulama |
|---|---|---|
| 1 — Business Domain | Aday, işveren, akademik araştırma rolleri; şehir × yetkinlik talebi | `vw_city_skill_demand` 100 satır döndürüyor |
| 2 — Business Processes | Profil → eşleşme → başvuru → teknik test → mesaj → mülakat; `ai_plans` onay akışı | Uçtan uca senaryo çalıştı (mülakat hariç) |
| 3 — Business Services | `server/src/modules/` altında 17 modül | 17 modülün hepsi mevcut |
| 4 — Infrastructure & Utility | JWT/RBAC, e-posta doğrulama, SOAP, gRPC, SSE, AES-256-GCM | RBAC ve izolasyon testleri geçti; SOAP ve gRPC yanıt verdi |
| 5 — Service Realizations | `cv.parser.js`, `matching.service.js`, `profile.merge.js`, `ai/tools.js` | Eşleşme skoru, CV PDF, JoBot araçları çalıştı |
| 6 — Operational Systems | MySQL 8.4, Jooble, Lever, Google, Gemini, Nature RSS, Brevo | Aşağıdaki tabloya bakın |

### 3.2 Protokol isterleri

| İster | Kanıt | Sonuç |
|---|---|---|
| SOAP / WSDL | `GET /api/soap/wsdl` — `GetCvSummary`, `ValidateCv` operasyonları | Geçti |
| REST → SOAP köprüsü | `GET /api/cvs/:id/soap-summary`, `/soap-validation` (`completenessScore` 75) | Geçti |
| gRPC (proto3) | `GET /api/cvs/:id/grpc-analysis`; teknik test `EvaluateTest` ile puanlandı | Geçti |
| REST API | 17 modülün uçları; doğrulama hataları 400, yetki hataları 401/403 | Geçti |

### 3.3 Dış API'ler

| Entegrasyon | Sonuç |
|---|---|
| Jooble | Canlı arama sonuç döndürdü |
| Lever | Canlı arama sonuç döndürdü |
| Google Gemini | Teknik test için 6 soru üretti; JoBot ve ilan taslağı çalıştı |
| Nature Careers RSS | 20 akademik ilan içe aktarıldı |
| Google OAuth | Kullanıcı girişi çalışıyor (Docker için ayar gerekti, bkz. §6) |
| Google Calendar / Meet | Test edilmedi (işveren Google hesabı bağlanmalı) |
| Brevo SMTP | Test edilmedi (test sırasında e-posta konsol moduna alındı) |

### 3.4 Uçtan uca senaryo sonuçları

| Alan | Test edilenler | Sonuç |
|---|---|---|
| Hesap | Kayıt, e-posta doğrulama, giriş, zayıf şifre reddi, hatalı giriş, hesap silme | Geçti |
| Yetki ve izolasyon | Aday ilan açamaz / başvuru onaylayamaz; başkasının başvurusu, sohbeti, CV'si görünmez | Geçti |
| İşveren | İlan açma, güncelleme, kapatma, başvuranlar, CV indirme, not/puan, onay, ret | Geçti (2 hata bulundu, düzeltildi) |
| Aday | Profil, yetenek, deneyim, eğitim, CV PDF, eşleşme, başvuru, mükerrer başvuru reddi, geri çekme, bildirim | Geçti |
| Teknik test | Soru üretimi, gönderim, gRPC ile puanlama, işverenin sonucu görmesi | Geçti |
| Mesajlaşma | İki yönlü mesaj, boş mesaj reddi, üçüncü kişi erişimi engeli | Geçti |
| JoBot | Aday ve işveren soruları; rol dışı istek ve e-posta listeleme denemesi reddedildi | Geçti |
| JoBot plan akışı | Onayla ilan açma; ikinci çalıştırmada mükerrer ilan yok; başka kullanıcı çalıştıramaz; iptal | Geçti |
| Mülakat | Geçersiz tarih reddi geçti; oluşturma `GOOGLE_NOT_CONNECTED` döndü | Test edilemedi |

## 4. VTYS dersi — RDBMS rubriği

### 4.1 Rubrik karşılaştırması

| # | İster (10 puan) | Projede | Durum |
|---|---|---|---|
| 1 | En az 6 varlık | 40 tablo (10 çekirdek + 30 destek/modül) | Karşılanıyor |
| 2 | Normalizasyon içeren varlık-ilişki modeli | 3NF çekirdek; `candidate_skills`, `job_requirements` M:N köprüleri; ER diyagramı `docs/db-schema.md` | Karşılanıyor |
| 3 | Anahtar ve bütünlük stratejisi | 40 tabloda PK, 55 FK; 43 `CASCADE`, 10 `SET NULL`, 2 `RESTRICT` | Karşılanıyor |
| 4 | En az 3 türde 5 kısıt | 6 tür: PK 40, FK 55, UNIQUE 16, CHECK 21, NOT NULL 251, DEFAULT 61 | Karşılanıyor |
| 5 | Sorgu performansı stratejileri | 115 index (38 bileşik, 1 azalan, 1 FULLTEXT); `EXPLAIN ANALYZE` kanıtı | Karşılanıyor |
| 6 | En az 2 stored procedure | `sp_apply_to_job`, `sp_set_application_status` — ikisi de uygulama akışında çağrılıyor | Karşılanıyor |
| 7 | En az 5 view | `vw_job_catalog`, `vw_employer_shortlist`, `vw_candidate_gap_report`, `vw_city_skill_demand`, `vw_application_funnel` | Karşılanıyor |
| 8 | En az 2 kullanıcı tanımlı fonksiyon | `fn_mask_email`, `fn_skill_overlap_score` | Karşılanıyor |
| 9 | Yetkilendirme ve maskeleme | 3 DB rolü + maskeli view; uygulamada JWT/RBAC | Karşılanıyor (roller bu taramada uygulandı) |
| 10 | Ön yüz | Vue 3 / Vite / Pinia / Element Plus; Docker imajında derleniyor | Karşılanıyor |

### 4.2 Canlı doğrulama

- **View'lar:** Beşi de sorgulanabiliyor (`vw_job_catalog` 27, `vw_employer_shortlist` 81, `vw_candidate_gap_report` 321, `vw_city_skill_demand` 100, `vw_application_funnel` 27 satır).
- **Fonksiyonlar:** `fn_mask_email('ornek.kisi@example.com')` → `o***@example.com`. `fn_skill_overlap_score` view içinde 38,46–66,67 arası değerler üretiyor.
- **Prosedürler:** Başvuru oluşturma ve durum değiştirme uçtan uca testte prosedürler üzerinden çalıştı; mükerrer başvuru ve geçersiz durum reddedildi.
- **Index kullanımı:** Dokümandaki üç sorgu çalışan veritabanında beklenen index'i kullanıyor ve sıralama adımı yok:
  - `job_postings` kaynak + tarih → `idx_job_source_posted` (ters okuma)
  - `applications` ilan + skor → `idx_application_job_rank`
  - `applications` aday + tarih → `idx_application_candidate` (ters okuma)

### 4.3 Yetkilendirme ve maskeleme testi

Docker veritabanında `role_candidate`, `role_employer`, `role_bi` rolleri yoktu: açılıştaki `apply-roles` adımı root şifresi uyuşmadığı için atlanıyordu. `db/security/roles.sql` elle uygulandı; roller artık veritabanında kalıcı.

`role_employer` atanmış geçici bir kullanıcıyla yapılan test:

| Deneme | Sonuç |
|---|---|
| `SELECT ... FROM vw_employer_shortlist` | İzin verildi; e-posta maskeli (ilk harf + `***@alan-adı`) |
| `SELECT email FROM users` | Reddedildi (`SELECT command denied`) |
| `SELECT * FROM applications` | Reddedildi |
| `SELECT * FROM vw_city_skill_demand` (yalnızca `role_bi`) | Reddedildi |
| `UPDATE vw_employer_shortlist` | Reddedildi |

Geçici kullanıcı test sonunda silindi.

### 4.4 Sunumda dikkat edilecek noktalar

- **View ve fonksiyonlar uygulama kodundan çağrılmıyor.** `server/src/` içinde yalnızca iki prosedür kullanılıyor; view'lar ve UDF'ler veritabanı düzeyinde (raporlama ve rol erişimi için) duruyor. `docs/performance-evidence.md` içindeki "view ile uygulama tarafında tek sorgu" ifadesi kodla örtüşmüyor. Soru gelirse view'ları `mysql` istemcisinden gösterin.
- **Benchmark seed'i yüklü değil.** `docs/performance-evidence.md` ölçümleri 551 ilan ve 5.001 başvuruluk seed ile alınmış; bu veritabanında 27 ilan ve 81 başvuru var. Canlı `EXPLAIN ANALYZE` gösterecekseniz önce `db/seed/benchmark_data.sql` yüklenmeli.
- **Roller satır düzeyinde kısıtlamıyor.** `role_employer`, `vw_employer_shortlist` üzerinden tüm işverenlerin başvuranlarını görür. MySQL'de yerleşik satır düzeyi güvenlik yok; ayrım uygulamada JWT ile yapılıyor.
- **`app_user` şemada tam yetkili.** Uygulama kullanıcısı `ALL PRIVILEGES` ile çalışıyor; en az yetki ilkesi sorulursa bu bilinçli bir sadeleştirme olarak anlatılmalı.
- **Rollere bağlı hazır kullanıcı yok.** `roles.sql` yalnızca rolleri oluşturuyor; canlı demo için role atanmış bir kullanıcı açılması gerekir.
- **Trigger yok.** Rubrikte istenmiyor; bütünlük kısıt ve prosedürlerle sağlanıyor.

## 5. Bulunan hatalar ve yapılan düzeltmeler

| # | Sorun | Neden | Düzeltme |
|---|---|---|---|
| 1 | İşveren başvuruyu "İnceleniyor" yapınca HTTP 500 | API ve arayüz `reviewing` gönderiyor; CHECK kısıtı ve `sp_set_application_status` bu değeri tanımıyordu | `db/migrations/046_application_status_reviewing.sql` — değer kısıta ve prosedüre eklendi |
| 2 | İlan güncellenince kontenjan 1'e dönüyor | Güncelleme şeması, oluşturma şemasındaki varsayılan `openings = 1` değerini taşıyordu | `server/src/modules/jobs/jobs.schemas.js` — güncellemede varsayılan kaldırıldı |
| 3 | Reddedilen başvuru doğrudan kısa listeye/mülakata alınabiliyor, ret gerekçesi siliniyor | Durum geçişinde kural yoktu | `applications.service.js` — reddedilen başvuru yalnızca "Reddi geri al" ile açılır, aksi 409; `ApplicantDetailView.vue` — ilgili butonlar pasif |

Düzeltme sonrası canlı doğrulama:

- Durum akışı: başvuruldu → inceleniyor → reddedildi → (kısa liste ve mülakat 409) → reddi geri al → kısa liste.
- 3 kontenjanlı ilan, maaş güncellemesi ve kapatma sonrasında kontenjanını korudu.

Eklenen regresyon testleri: `server/test/applications-lifecycle.test.js` (ret sonrası doğrudan kısa liste engeli), `server/test/schemas.test.js` (güncelleme şeması kontenjana dokunmaz).

Belge güncellemeleri: migration sayısı 45 → 46 (`README.md`, `docs/db-schema.md`, `docs/mysql-setup.md`); `docs/db-schema.md` §4 kısıt sayıları güncel şemaya göre yenilendi (eski tablo 23 tabloluk ilk şemaya aitti).

## 6. Docker ortamı notları

| Konu | Durum |
|---|---|
| `docker compose up` başarısız | Mevcut `jobridge-mysql` konteyneri compose'daki `db` servisiyle aynı volume'u kullanıyor. Uygulama, mevcut veritabanına bağlanan bir override ile çalıştırıldı. |
| Google girişi "localhost bağlanmayı reddetti" | `.env` içindeki `CORS_ORIGIN` yalnızca `http://localhost:5173` içeriyordu; Docker'da arayüz 3100'de. Konteynere `http://localhost:3100` eklendi. Kalıcı çözüm için `.env` güncellenmeli. |
| DB rolleri açılışta uygulanmıyor | `.env` içinde `MYSQL_ROOT_PASSWORD` tanımlı değil; `apply-roles` atlanıyor. Roller bu taramada elle uygulandı. |
| SOAP (8081) ve gRPC (50051) dışarıdan erişilemiyor | Konteyner içinde `127.0.0.1`'e bağlılar ve compose'da yayınlanmıyorlar. Docker ile sunumda `/api/soap/wsdl` ve REST köprüleri kullanılmalı. |

## 7. Açık kalan işler

1. `EmployerJobDetailView.vue` durum listesindeki "Başvuruldu" ve "Teklif" seçenekleri API tarafından kabul edilmiyor (400 döner).
2. Mülakat akışı (oluşturma, adayın katılması, katılım onayı) Google hesabı bağlı bir işverenle test edilmeli.
3. Arayüz tarayıcıda gözle kontrol edilmeli; özellikle reddedilmiş başvuruda pasif butonlar.
4. VTYS sunumu öncesi benchmark seed'i yüklenmeli ve role atanmış bir demo kullanıcısı açılmalı.
5. Bu taramadaki kod değişiklikleri henüz commit edilmedi.
