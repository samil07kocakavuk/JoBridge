# JoBridge — Akıllı İstihdam Platformu

**GitHub:** https://github.com/samil07kocakavuk/JoBridge  
UI markası: **İstihdam Masası**.

JoBridge; aday CV'si, canlı ilanlar, eşleştirme, başvuru ve işveren başvuru havuzunu tek akışta birleştirir. MySQL + Node.js/Express + Vue 3; SOAP ve gRPC servisleri aynı ürünün parçası.

Detaylı plan: `PROJE_PLANI.md`. Kalan işler: `docs/YAPILACAKLAR.md`. Kurulum: `docs/SETUP.md`. Fonksiyonel eksik analizi: `docs/URUN_GEREKSINIMLERI.md`. LLM/Meet hariç TODO: `docs/TODO_FONKSIYONEL.md`. Google Meet ilk aşama issue: [#1](https://github.com/samil07kocakavuk/JoBridge/issues/1).

## Durum

Adım 1: proje iskeleti + API sağlık kontrolü.  
Adım 2: JWT tabanlı oturum + CV modülü (memory repo). MySQL ertelendi; veri restart'ta silinir.  
Adım 3: Vue 3 CV ekranları (login, liste, form, detay, PDF upload) çalışıyor.  
Adım 4: PDF metin çıkarımı (`pdf-parse`) + detay ekranında gösterim.  
Adım 5: SOAP (`GetCvSummary`, `ValidateCv`) + gRPC (`AnalyzeCv`) servisleri ve UI entegrasyonu.  
Adım 6: Jooble adapter (fixture fallback) + ilan/işveren modülü + Vue ilan ekranları.  
Adım 7: Jooble canlı key + gerçek API testi (`Node.js` / `İstanbul` → 53 sonuç, 20 içe aktarıldı).  
Adım 8: SOA 6 katman mimari dokümanı + servis registry + sunum iskeleti.  
Adım 9: SOA sunum deck'i (`docs/SOA-Sunum.pptx`) + ham SOAP/gRPC kanıtları (`docs/protocol-evidence.md`).  
Adım 10: REST OpenAPI kontratı (`docs/openapi.yaml`).  
Adım 11: Eşleştirme + başvuru modülü (CV ↔ ilan skoru, başvuru, işveren shortlist).  
Adım 12: MySQL 8.4.9 kurulumu + şema + MySQL repository'leri (kalıcı CV/ilan/başvuru).  
Adım 13: DB çekirdek şeması + 5 view + 2 SP + 2 UDF + roller/maskeleme.  
Adım 14: Seed + `EXPLAIN ANALYZE` performans kanıtı; SQL-side ilan filtreleri; DB slayt uyumu.  
Adım 15: Tüm UI/UX yenilendi (İstihdam Masası); DB sunumu üretildi.  
Adım 16: Gerçek hesap sistemi: bcrypt kayıt/giriş, JWT oturum, şifre politikası.  
Adım 17: Jooble canlı arama paneli; benchmark seed ilanları kullanıcı feed'inden ayrıldı (`is_demo`).  
Adım 18: Lever kaynağı (Trendyol / Peak Games / DreamGames) + çok kaynaklı canlı arama.  
Adım 19: JoBridge GitHub reposu + kurulum/issue dokümanları.  
Adım 20: Aday profil ekranı/API + CV eğitim/proje düzenleme.  
Adım 21: PDF/LinkedIn ön-doldurma, canlı CV önizleme ve 2 şablon.  
Adım 22: “Bana en uygun ilanlar” skor sıralaması + gap raporu ekranı.  
Adım 23: İşveren aday karnesi, not/puan ve durum geçmişi.  
Adım 24: LLM’siz teknik test: soru bankası, süreli oturum, deterministik puanlama ve doğrulanmış skor.

## Teknoloji

| Katman | Seçim |
|---|---|
| Runtime | Node.js 20+ (kurulu: v26) |
| Backend | Express 4, JavaScript (ESM) |
| Veritabanı | MySQL 8.4.9 (local) |
| DB erişimi | `mysql2/promise`, `DB_DRIVER=mysql` |
| Auth | JWT + bcryptjs |
| Validation | zod |
| PDF metin | `pdf-parse` |
| Frontend | Vue 3 + Vite + Vue Router + Pinia + Element Plus |
| SOAP | `soap` |
| gRPC | `@grpc/grpc-js` + `@grpc/proto-loader` |
| İlan API | Jooble REST + Lever public boards + fixture fallback |
| LLM | Gemini (REST) |
| Meet | `googleapis` |
| API portu | 3100 |
| Vue portu | 5173 |
| SOAP portu | 8081 |
| gRPC portu | 50051 |
| DB adı | `employment_oltp` |

## Klasör yapısı

```
server/   Node.js API (Express)
web/      Vue 3 uygulaması
db/       SQL migration ve seed
docs/     şema, raporlar, kararlar
```

## Hızlı başlangıç

Tam kurulum: `docs/SETUP.md`.

```bash
# 1) MySQL çalışıyor olmalı (3306)
cd server && npm install && node scripts/migrate.js
npm start

# 2) ayrı terminal
cd web && npm install && npm run dev -- --host 127.0.0.1
```

- UI: http://127.0.0.1:5173
- API: http://127.0.0.1:3100
- İlk girişte **Hesap oluştur**.

## Kurulum

### 1. MySQL 8.4

Bu makinede **MySQL 8.4.9** kurulu:

- Bin: `C:\Program Files\MySQL\MySQL Server 8.4\bin`
- Data: `.mysql/data` (gitignored)
- Port: `3306`, bind `127.0.0.1`
- Başlat: `scripts\start-mysql.bat`
- Durdur: `scripts\stop-mysql.bat`

Detaylı not: `docs/mysql-setup.md`.

### 2. Veritabanı ve kullanıcı

İlk kurulumda root ile:

```sql
CREATE DATABASE employment_oltp
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

CREATE USER 'app_user'@'localhost' IDENTIFIED BY 'change_me';
CREATE USER 'app_user'@'127.0.0.1' IDENTIFIED BY 'change_me';
GRANT ALL PRIVILEGES ON employment_oltp.* TO 'app_user'@'localhost';
GRANT ALL PRIVILEGES ON employment_oltp.* TO 'app_user'@'127.0.0.1';
FLUSH PRIVILEGES;
```

`change_me` yerine güçlü bir şifre koy; `.env` içinde aynısını kullan.

### 3. Şema

```bash
cd server
node scripts/migrate.js
```

Migration: `db/migrations/001`–`019` (CV/ilan/başvuru, performans, auth, demo filtresi, Lever, profil, CV şablonu, işveren notu, teknik test, mesajlaşma/bildirim, admin/audit, Meet, profil fotoğrafı, e-posta doğrulama, AI planları).

### 4. Ortam değişkenleri

```bash
cp .env.example .env
```

`.env` içinde en az `DB_PASSWORD` ve `JWT_SECRET` değerlerini değiştir. MySQL için `DB_DRIVER=mysql`; memory fallback için `DB_DRIVER=memory`.

### 5. API + Web

```bash
cd server
npm install
npm run dev
```

Ayrı terminal:

```bash
cd web
npm install
npm run dev -- --host 127.0.0.1
```

### 6. Sağlık kontrolü

```bash
curl http://localhost:3100/health
curl http://localhost:3100/health/db
```

- `/health` → `{"status":"ok",...}`
- `/health/db` → MySQL bağlıysa sürüm bilgisi; değilse `503`.
- `/health/db` 503 dönerse: MySQL servisi çalışıyor mu, `.env` doğru mu, `app_user` yetkili mi kontrol et.

## Auth API

Gerçek hesap sistemi. Şifreler **bcrypt cost 12** ile hashlenir; ham şifre saklanmaz. Detay: `docs/auth.md`.

| Method | Path | Açıklama |
|---|---|---|
| POST | `/api/auth/register` | Hesap oluştur (`name`, `email`, `password`, `role`) |
| POST | `/api/auth/login` | E-posta + şifre ile giriş |
| GET | `/api/auth/me` | Oturum kullanıcısı (DB'den) |
| POST | `/api/auth/verify-email/confirm` | 6 haneli e-posta doğrulama kodu |
| POST | `/api/auth/verify-email/resend` | Yeni doğrulama kodu gönder |
| DELETE | `/api/auth/account` | Hesabı ve bağlı kayıtları sil (şifre onaylı) |
| GET | `/api/profile` | Aday profili |
| PATCH | `/api/profile` | Aday profili güncelle |
| POST | `/api/profile/photo` | Profil fotoğrafı yükle (multipart `photo`, JPG/PNG/WEBP, max 3 MB) |

Şifre kuralı: en az 8 karakter, bir harf ve bir rakam. Giriş hatası e-posta/şifre ayrımı sızdırmaz.  
Eski `dev-*` hesapları parolasız kaldığı için giriş yapamaz; yeni hesap oluşturun.

Admin hesabı CLI ile oluşturulur:

```bash
cd server
npm run create-admin -- --email admin@example.com --password "Admin123!" --name "Masa Admin"
```

E-posta doğrulama: yeni kayıtlarda 6 haneli kod gönderilir. Doğrulanmamış kullanıcı sisteme girebilir; aday profili veya işveren Hesap ekranından kodu girerek doğrular. Varsayılan `MAIL_MODE=console` kodun sunucu terminalinde görünmesini sağlar; gerçek mail için `MAIL_MODE=smtp` + SMTP ayarları gerekir.

Admin paneli `/admin`, analitik ekranı `/analytics`. Admin kullanıcı kapatma, ilan kapatma/silme ve başvuru silme işlemleri `audit_log` tablosuna yazılır. Kapatılan hesap giriş yapamaz; `/api/auth/me` de 403 döner.

## CV API

Tüm CV endpoint'leri `candidate` rolü ve Bearer token ister.

| Method | Path | Açıklama |
|---|---|---|
| POST | `/api/cvs` | CV oluştur |
| GET | `/api/cvs` | Kendi CV'lerini listele |
| GET | `/api/cvs/:id` | Tek CV |
| PATCH | `/api/cvs/:id` | CV güncelle |
| DELETE | `/api/cvs/:id` | CV sil |
| POST | `/api/cvs/:id/activate` | Aktif CV yap |
| POST | `/api/cvs/import/preview` | PDF/LinkedIn export’undan kural tabanlı CV önerileri (DB’ye yazmaz) |
| POST | `/api/cvs/import/ai` | PDF/DOCX/TXT → Gemini ile yapılandırılmış CV JSON (DB’ye yazmaz) |
| POST | `/api/cvs/:id/file` | PDF yükle (multipart, `file` alanı, max 5 MB); metin çıkarılır |
| GET | `/api/cvs/:id/soap-summary` | SOAP `GetCvSummary` çağrısı |
| GET | `/api/cvs/:id/soap-validation` | SOAP `ValidateCv` çağrısı |
| GET | `/api/cvs/:id/grpc-analysis` | gRPC `AnalyzeCv` çağrısı |

Örnek:

```bash
# hesap oluştur (veya /api/auth/login)
REGISTER=$(curl -s -X POST http://localhost:3100/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Aday","email":"aday@example.com","password":"AdayPass123","role":"candidate"}')
TOKEN=$(echo "$REGISTER" | jq -r '.data.token')

# CV oluştur
curl -s -X POST http://localhost:3100/api/cvs \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"title":"Backend CV","headline":"Node.js Developer","skills":["Node.js","MySQL"]}'

# PDF yükle
curl -s -X POST http://localhost:3100/api/cvs/<CV_ID>/file \
  -H "Authorization: Bearer <TOKEN>" \
  -F "file=@../soa/DOC-20261012-WA0002(3)(1).pdf;type=application/pdf"
```

Notlar:

- CV verisi `DB_DRIVER=mysql` iken MySQL'de kalıcıdır; `memory` yalnızca fallback'tir.
- PDF dosyaları `server/uploads/cv/` altında; DB'de sadece metadata/hash tutulacak.
- PDF yüklenince metin `pdf-parse` ile çıkarılır ve `rawText` olarak saklanır; detay ekranında ilk 2000 karakter gösterilir.
- Liste endpoint'i `rawText` döndürmez; payload şişmesin.
- Gemini ile PDF/DOCX/TXT parse çalışıyor: `POST /api/cvs/import/ai`; model varsayılanı `gemini-3.5-flash-lite`. Anahtar `.env` içinde tutulur, repoya girmez. Sonuç forma uygulanır; kullanıcı kaydetmeden önce kontrol edebilir.

Ekran görüntüleri: `docs/cv-list.png`, `docs/cv-detail.png`, `docs/cv-pdf-text.png`, `docs/cv-protocols.png`, `docs/jobs-list.png`, `docs/job-employer.png`.

## Jobs API

| Method | Path | Yetki | Açıklama |
|---|---|---|---|
| GET | `/api/jobs` | auth | İlanları listele (`q`, `city`, `source`) |
| GET | `/api/jobs/recommended` | candidate | Aktif CV’ye göre skor sıralı ilanlar |
| GET | `/api/jobs/:id` | auth | İlan detayı |
| POST | `/api/jobs` | employer | Kurum içi ilan oluştur |
| PATCH | `/api/jobs/:id` | employer | Kendi ilanını güncelle |
| DELETE | `/api/jobs/:id` | employer | Kendi ilanını sil |
| GET | `/api/jobs/jooble/status` | auth | Key/fixture durumu |
| GET | `/api/jobs/jooble/search` | auth | Jooble'da canlı ara (`q`, `city`, `page`); keyword + city birlikte filtrelenir, DB'ye yazmaz |
| GET | `/api/jobs/lever/search` | auth | Lever şirket kariyerlerinde ara (Trendyol, Peak Games, DreamGames) |
| POST | `/api/jobs/lever/import` | auth | Lever sonuçlarını masaya aktar |
| POST | `/api/jobs/jooble/import` | auth | Jooble sonuçlarını masaya aktar (key yoksa fixture) |

- Jooble/Lever ilanları `source` + `externalId` ile upsert edilir; tekrar import duplicate yaratmaz.
- Kaynaklar: Jooble REST + Lever public company boards (Trendyol, Peak Games, DreamGames). LinkedIn/Kariyer.net scraping kapsam dışı; resmi API/partner gerekir. Detay: `docs/sources.md`.
- Kurum içi ilanlar `source: 'internal'` + `employerId` sahipliğiyle korunur; Jooble ilanları düzenlenemez.
- `DB_DRIVER=mysql` iken ilanlar MySQL'de kalıcıdır; `memory` yalnızca fallback'tir.

## Jooble key

Detaylı not: `docs/jooble-api.md`.

- Türkiye key'i: `https://tr.jooble.org/api/about` → form → key **e-posta ile** gelir.
- Ücretsiz plan: **günde 100 istek / key / ülke**; UTC 00:00'da sıfırlanır.
- Key **ülke bazlı**; `jooble.org` key'i ABD içindir. Türkiye için `tr.jooble.org` key'i şart.
- `.env`: `JOOBLE_BASE_URL=https://tr.jooble.org`, `JOOBLE_API_KEY=...`.
- Key yokken adapter **fixture** kullanır; UI'da uyarı görünür. Key gelince sadece API restart.
- Resmi API kullan; scraping yok; ilan linkini göster.

Canlı test:

- Key `.env` içinde (gitignored); repoda/`.env.example`'da yok. Canlı test için hazır.
- `Node.js` / `İstanbul` sorgusu → `totalCount: 53`, 20 ilan içe aktarıldı.
- UI'da uyarı kalktı; detayda "Jooble'dan içe aktarıldı; düzenlenemez" ve kaynak linki görünüyor.
- Kanıt: `docs/jooble-live.json`, `docs/jobs-jooble-live.png`, `docs/job-detail-jooble.png`.
- Test sırasında 3 canlı istek harcandı; günlük limit 100, cache 10 dk.

## Matching ve Başvuru

Uyum skoru (`modelVersion: v1`):

- Skill eşleşmesi: %60
- CV/ilan metin benzerliği: %25
- Deneyim sayısı: %15

Skill extraction: Node.js, JavaScript, TypeScript, Vue.js, React, MySQL, PostgreSQL, Docker, gRPC, SOAP, REST, Python, Java, AWS vb. (Jooble ilanlarında başlık + açıklamadan çıkarılır.)

| Method | Path | Yetki | Açıklama |
|---|---|---|---|
| GET | `/api/jobs/:id/match` | candidate | Aktif CV ile uyum skoru |
| POST | `/api/jobs/:id/apply` | candidate | Başvuru (skor snapshot) |
| GET | `/api/jobs/:id/applicants` | employer | Başvuranlar (skora göre sıralı) |
| GET | `/api/applications` | candidate | Başvurularım |
| GET | `/api/applications/employer` | employer | Tüm ilanlarımdaki başvurular |
| GET | `/api/applications/:id` | candidate | Başvuru detayı |
| GET | `/api/applications/:id/detail` | employer | Aday karnesi + CV + not + geçmiş |
| GET | `/api/applications/:id/test` | candidate | Test durumu / sorular |
| POST | `/api/applications/:id/test/start` | candidate | Test başlat |
| POST | `/api/applications/:id/test/submit` | candidate | Cevapları gönder |
| GET | `/api/applications/:id/test-result` | employer | Teknik test sonucu |
| PATCH | `/api/applications/:id/meta` | employer | Aday notu + 1–5 puan |
| GET | `/api/applications/:id/history` | auth | Durum geçmişi |
| PATCH | `/api/applications/:id/status` | employer | Shortlist / mülakat / red |
| DELETE | `/api/applications/:id` | candidate | Başvuruyu geri çek |
| GET | `/api/conversations` | auth | Kendi konuşmalarım + unread |
| POST | `/api/conversations` | auth | Başvuru için konuşma aç (`applicationId`) |
| GET | `/api/conversations/:id/messages` | auth | Konuşma mesajları |
| POST | `/api/conversations/:id/messages` | auth | Mesaj gönder (`body`) |
| POST | `/api/conversations/:id/read` | auth | Karşı tarafın mesajlarını okundu yap |
| GET | `/api/notifications` | auth | Bildirimler (`?unread=true`) |
| GET | `/api/notifications/unread-count` | auth | Okunmamış sayısı |
| PATCH | `/api/notifications/:id/read` | auth | Bildirimi okundu yap |
| POST | `/api/notifications/read-all` | auth | Tümünü okundu yap |
| GET | `/api/events/stream` | auth | SSE canlı olay akışı (`Authorization: Bearer …`) |
| POST | `/api/ai/assistant` | auth | Planlayıcı: rol + bağlama göre araç planı üretir; salt-okunur adımları çalıştırır |
| POST | `/api/ai/assistant/execute` | auth | Onaylanan yan etkili plan adımlarını sırayla çalıştırır |
| POST | `/api/ai/jobs/draft` | employer | Doğal dilden ilan taslağı üretir (yayınlamaz) |
| POST | `/api/ai/jobs` | employer | Doğal dilden ilan oluştur (guardrail + taslak) |
| POST | `/api/ai/applicants/rank` | employer | Başvurulardan en uygun adayları seç |
| POST | `/api/ai/jobs/recommend` | candidate | Doğal dil + CV ile iş öner |
| POST | `/api/ai/cv/assist` | candidate | CV başlık/özet/yetkinlik önerisi |
| POST | `/api/ai/message/rewrite` | auth | Mesajı profesyonelce yeniden yaz |
| GET | `/api/analytics/overview` | employer/admin | Şehir × yetkinlik, huni, top yetkinlik |
| GET | `/api/admin/overview` | admin | Moderasyon sayaçları + son audit |
| GET | `/api/admin/users` | admin | Kullanıcı listesi (`q`, `role`) |
| PATCH | `/api/admin/users/:id` | admin | Rol / aktiflik değiştir |
| GET | `/api/admin/jobs` | admin | İlan listesi (`q`, `source`, `status`) |
| PATCH | `/api/admin/jobs/:id` | admin | İlan aç/kapat |
| DELETE | `/api/admin/jobs/:id` | admin | İlan sil |
| GET | `/api/admin/applications` | admin | Başvuru listesi (`q`, `status`) |
| DELETE | `/api/admin/applications/:id` | admin | Başvuru sil |
| GET | `/api/admin/audit` | admin | Audit log (son 100) |

Mesajlaşma başvuruya bağlıdır; yalnızca aday ve ilan sahibi işveren erişir. Yeni başvuru, durum değişikliği, teknik test sonucu ve yeni mesaj `notifications` üretir. UI: `/messages`, `/notifications`, header zil sayacı.

### AI asistanı

- Sağ alttaki **Masa Asistanı** mesajı önce planlayıcıya gönderir; model rolüne uygun araçlardan çok adımlı plan üretir.
- Salt-okunur araçlar (aday sıralama, ilan önerisi, CV önerisi, ilan taslağı, mesaj yeniden yazma) hemen çalışır.
- Yan etkili araçlar (mülakat planlama, mesaj gönderme, ilan oluşturma, başvuru durumu, işe başvurma) onay kartından sonra `/api/ai/assistant/execute` ile çalışır.
- Planlar `ai_plans` tablosunda 15 dakika saklanır. Onay isteği plan ID’siyle yapılır; aynı plan ikinci kez çalıştırılırsa önceki sonuç döner, mükerrer mülakat/mesaj oluşmaz.
- Plan kartındaki adımlar tek tek seçilebilir; yalnızca seçilen adımlar uygulanır.
- Onaydan önce mesaj metni ve mülakat başlangıç/bitiş zamanı düzenlenebilir; plan “Vazgeç” ile iptal edilir.
- Örnek: “Yarın 14:00 için mülakat planla ve katılımın zorunlu olduğunu mesajla gönder” → mülakat + konuşma + mesaj tek plan.
- Araçlar `server/src/modules/ai/tools.js` içinde rol, şema ve yan etki bilgisiyle tanımlıdır; yeni araç eklemek için kayıt defterine bir tanım ve işleyici eklenir.
- Google Meet bağlı değilse mülakat durumu kaydedilir, Meet bağlantısı oluşturulmaz; plan sonucu bunu açıkça uyarı olarak gösterir.
- Tümü Gemini JSON + şema doğrulaması kullanır; anahtar `.env` içinde tutulur.
- İlan guardrail'i 18 yaş altı, günlük 11 saat / haftalık 45 saat üstü, tatil/izin hakkını kaldıran ve kölelik/angarya içeren metinleri reddeder.

### Canlı olaylar (SSE)

- `GET /api/events/stream` kullanıcıya özel `text/event-stream` açar; tarayıcı `fetch` ile `Authorization` başlığı gönderir.
- Olaylar: `ready`, `message.created`, `notification.created`; 25 sn heartbeat.
- Mesajlar ve bildirimler sayfa yenilemeden düşer; 15 sn polling yalnızca yedek.
- Tek API instance'ında iki farklı PC aynı sunucuya bağlanınca çalışır. Birden fazla API replica'sı kullanılacaksa event bus için Redis Pub/Sub gerekir; aksi halde SSE bağlantısı hangi instance'a düştüyse olay yalnızca oraya gider.

Ekran görüntüleri: `docs/match-score.png`, `docs/application-shortlisted.png`, `docs/applicants-shortlisted.png`.

## Sağlık kontrolleri

```bash
cd server && npm run check   # eslint + node:test
cd web && npm run check      # eslint + vite build
cd server && npm audit --omit=dev
cd web && npm audit --omit=dev
```

Zod >=4.6.7 kullanılır; CV ay alanları 01–12 aralığında doğrulanır. Vue rotaları lazy-load edilir; Element Plus bileşenleri `unplugin-vue-components` ile otomatik içe aktarılır. Klavye odağı görünür, `prefers-reduced-motion` desteklenir.

## Veritabanı güvenliği

Ayrıntılar: `docs/db-security.md` (JWT/rol ayrımı, view maskeleme, AES-256-GCM token şifreleme, normalizasyon notu).

## SOAP ve gRPC

Aynı Node process içinde, ayrı portlarda çalışır; ana API gerçek ağ çağrısıyla tüketir.

### SOAP

- WSDL: `http://127.0.0.1:8081/cv?wsdl`
- Dosya: `server/src/soap/cv-service.wsdl`
- Operasyonlar:
  - `GetCvSummary(cvId)` → başlık, skill listesi, deneyim sayısı, PDF metin uzunluğu
  - `ValidateCv(cvId)` → tamamlanma puanı (başlık 10, özet 15, skill 25, deneyim 25, PDF 25)
- Ana API: `GET /api/cvs/:id/soap-summary`

### gRPC

- Adres: `127.0.0.1:50051`
- Proto: `server/src/grpc/cv.proto`
- Servis: `cv.CvAnalysisService/AnalyzeCv`
- Dönen: skill/deneyim/eğitim/proje sayıları, PDF var mı, metin uzunluğu, tamamlanma puanı
- Ana API: `GET /api/cvs/:id/grpc-analysis`

Not: Şimdilik SOAP/gRPC sunucuları API process'i içinde; MySQL gelince ayrı süreçlere/DB pool'una ayrılabilir. Portlar doluysa API başlamaz (fail-fast).

## Web arayüzü (Vue 3)

```bash
cd web
npm install
npm run dev
```

- Arayüz: `http://localhost:5173`
- Vite, `/api` isteklerini `http://127.0.0.1:3100`'a proxy'ler.
- Login ekranında hesap oluşturulur veya e-posta + şifre ile giriş yapılır; rol neyse o panele yönlenir.
- Sayfalar: `/login`, `/cvs`, `/cvs/new`, `/cvs/:id`, `/cvs/:id/edit`.

## SOA mimari iskeleti

- `docs/soa-mimari.md` — 6 katman (slayt terminolojisiyle), servis envanteri, süreç akışı, ilkeler, kanıtlar, eksikler.
- `docs/soa-sunum-iskeleti.md` — 16 slaytlık sunum akışı, demo senaryosu, sunum öncesi checklist, riskler.
- `docs/service-registry.json` — UDDI benzeri statik servis kaydı (REST/SOAP/gRPC/Jooble).
- `docs/SOA-Sunum.pptx` — 16 slaytlık deck (ekran görüntüleriyle).
- `docs/protocol-evidence.md` — ham SOAP istek/yanıt ve gRPC çıktısı.
- `docs/openapi.yaml` — REST API kontratı (OpenAPI 3.0.3).


## DB şeması

Detay: `docs/db-schema.md`.

- 10 tablo: `users`, `candidate_profiles`, `cities`, `companies`, `skills`, `candidate_skills`, `cvs`, `job_postings`, `job_requirements`, `applications`.
- 5 view: `vw_job_catalog`, `vw_employer_shortlist`, `vw_candidate_gap_report`, `vw_city_skill_demand`, `vw_application_funnel`.
- 2 SP: `sp_apply_to_job`, `sp_set_application_status`.
- 2 UDF: `fn_mask_email`, `fn_skill_overlap_score`.
- Roller: `role_candidate`, `role_employer`, `role_bi`; maskeleme `vw_employer_shortlist`.
- Migration: `db/migrations/001_init.sql` … `019_ai_plans.sql`; roller: `db/security/roles.sql`.
- Seed: `db/seed/benchmark_data.sql` (551 benchmark ilanı; `is_demo=1` olduğu için kullanıcı akışında görünmez); plan: `db/seed/explain_queries.sql`.
- Performans: `docs/performance-evidence.md` (Q1/Q2 sort kaldırıldı, Q3 index, Q4 view).
- Auth güvenliği: `docs/auth.md` (bcrypt, JWT, şifre politikası).
- Kaynak stratejisi: `docs/sources.md` (Jooble + Lever; LinkedIn/Kariyer.net partner gereksinimi).
- Slayt uyumu: `docs/db-ders-uyumu.md`.
- DB sunumu: `docs/DB-Sunum.pptx` / `docs/DB-Sunum.pdf` (10 slayt).
- Yeni UI ekranları: `docs/ui-login.png`, `docs/ui-jobs.png`, `docs/ui-job-detail.png`, `docs/ui-applicants.png`, `docs/ui-jooble-live.png`, `docs/ui-lever.png`.

## Sıradaki adımlar

1. Demo provası + ekran kaydı yedeği.
2. LLM parse (Gemini): `rawText` → yapılandırılmış CV + gap analizi.
3. Teknik test + Chat/LLM + Google Meet servisleri.
