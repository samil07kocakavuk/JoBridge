# İş Kaynakları

## 1. Şu an bağlı kaynaklar

| Kaynak | Tür | Durum | Not |
|---|---|---|---|
| Jooble | Resmi REST API | Canlı | `tr.jooble.org`; 10 dk cache; günlük 100 istek |
| Lever | Public company boards | Canlı | Trendyol, Peak Games, DreamGames |
| Kurum içi | Kendi MySQL | Canlı | İşveren ilanları |
| Kariyer.net | Resmi API yok | **Bağlanmadı** | Partner/izin gerekir; scraping yapılmaz |
| LinkedIn | Resmi okuma API'si yok | **Bağlanmadı** | Jobs API yalnızca partner-gated yayınlama; scraping ToS ihlali |

## 2. Neden LinkedIn / Kariyer.net scrape edilmiyor?

- LinkedIn’in herkese açık bir iş ilanı **okuma API’si yok**; mevcut Jobs API’si partner-gated ve ilan yayınlamak için. Oturum açmış sayfaları kazımak User Agreement’a aykırı.
- Kariyer.net’in herkese açık dokümante bir okuma API’si yok. HTML kazıma; ToS, anti-bot, KVKK ve veri sahipliği riskleri taşır.
- Bu proje ders demosu olsa da production’a taşınabilir; baştan kırılgan/cezalı bir yola girmiyoruz.

Doğru yol: **partner API / resmi feed / işveren izni**. Kariyer.net ile görüşülürse aynı adapter mimarisine eklenir.

## 3. Lever adapter

Public Lever board endpoint’i:

```
GET https://api.lever.co/v0/postings/{board}?mode=json
```

Bağlı board’lar:

- `trendyol` → Trendyol
- `peakgames` → Peak Games
- `dreamgames` → DreamGames

- 75 ilan tarandı; `q=software`, `city=İstanbul` → **15 eşleşme**.
- `GET /api/jobs/lever/search?q=&city=&page=&resultOnPage=` → canlı, DB’ye yazmaz.
- `POST /api/jobs/lever/import` → eşleşenleri `job_postings`’e (`source='lever'`) upsert eder.
- 10 dk cache; board bazında hata izolasyonu var.

## 4. Adapter sözleşmesi

Yeni kaynak eklemek için:

1. `server/src/integrations/<source>/<source>.client.js` — fetch + normalize.
2. Normalize çıktı: `source`, `externalId`, `title`, `company`, `city`, `description`, `url`, `postedAt`, `skills`.
3. `jobs.service.js`’de `search<Source>Jobs` / `import<Source>Jobs`.
4. `job_postings.source` CHECK’ine kaynağı ekle.
5. UI’da `StatusPill` ve canlı arama butonu.

Aday kaynaklar: Greenhouse, Workable, Ashby, SmartRecruiters (public board API’leri); Remotive/Arbeitnow (remote). Hepsi aynı sözleşmeye bağlanabilir.

## 5. Limitler

- Jooble: 100 istek/gün/key; arama ve import ayrı istek.
- Lever: public board; nazik kullanım, 10 dk cache.
- Tüm kaynaklarda ilan linki kaynağa verilir; attribution korunur.
