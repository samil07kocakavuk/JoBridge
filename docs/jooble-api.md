# Jooble REST API — Notlar

Son güncelleme: 2026-11-29

## Resmi kaynaklar

- REST API dokümantasyonu: https://help.jooble.org/en/support/solutions/articles/60001448238-rest-api-documentation
- Bağlantı rehberi: https://help.jooble.org/en/support/solutions/articles/60000922689-how-to-connect-to-the-jooble-rest-api-after-receiving-the-key
- Türkiye key kaydı: https://tr.jooble.org/api/about
- ABD key kaydı: https://jooble.org/api/about

Not: `dev.jooble.com` altındaki **Candidate Search** API'si farklı bir üründür (işveren ATS, ücretli abonelik). Bize gereken, yukarıdaki **REST API** (ilan arama) API'sidir.

## Key nasıl alınır?

1. Hedef ülkenin API sayfasına gir. Türkiye için: `https://tr.jooble.org/api/about`.
2. Formu doldur (e-posta vb.). Key başvurusu **e-posta ile** gelir; spam klasörünü de kontrol et.
3. Key'i `.env` içine yaz:

```
JOOBLE_BASE_URL=https://tr.jooble.org
JOOBLE_API_KEY=...
JOOBLE_DAILY_LIMIT=100
```

4. API'yi yeniden başlat. `JOOBLE_API_KEY` doluysa adapter otomatik olarak gerçek Jooble API'sine geçer; boşsa fixture kullanılır.

## Kritik kurallar

- **Key ülke bazlıdır.** `jooble.org` key'i sadece ABD ilanlarını verir. Türkiye için `tr.jooble.org` üzerinden ayrı key gerekir. Her ülke için ayrı kayıt.
- **Ücretsiz plan: günde 100 istek / key / ülke.** Limit gece UTC 00:00'da sıfırlanır.
- Daha yüksek limit için Jooble support üzerinden talep açılabilir.
- Resmi API kullan; scraping yapma. İlanlarda kaynak linkini göster (attribution).
- Key'i repoya koyma; `.env` gitignored.

## Endpoint

```
POST https://tr.jooble.org/api/{api_Key}
Content-Type: application/json
```

### Zorunlu alanlar

| Alan | Tip | Açıklama |
|---|---|---|
| `keywords` | string | Aranan kelime/başlık |
| `location` | string | Şehir, bölge veya ülke |

### Opsiyonel alanlar

| Alan | Tip | Açıklama |
|---|---|---|
| `radius` | string | 0, 4, 8, 16, 26, 40, 80 km |
| `salary` | integer | Minimum maaş |
| `page` | integer | Sayfa (default 1) |
| `ResultOnPage` | integer | Sayfa başına sonuç |
| `SearchMode` | integer | Arama modu (default 0) |
| `companysearch` | boolean | Sadece şirket adında ara |

### Örnek istek

```json
{
  "keywords": "Yazılım",
  "location": "İstanbul",
  "page": 1,
  "ResultOnPage": 20
}
```

### Başarılı yanıt (200)

```json
{
  "totalCount": 1,
  "jobs": [
    {
      "id": 1234567890,
      "title": "Senior Backend Developer",
      "location": "İstanbul",
      "snippet": "Node.js ve MySQL ...",
      "salary": "90.000 - 130.000 TRY",
      "source": "jooble",
      "type": "Tam zamanlı",
      "link": "https://tr.jooble.org/jdp/12345",
      "company": "Acme Yazılım",
      "updated": "2026-11-24T09:30:00"
    }
  ]
}
```

## Hata kodları

| HTTP | Anlam |
|---|---|
| 200 | Başarılı |
| 403 | Key geçersiz/eksik |
| 404 | Endpoint bulunamadı |
| 429 | Günlük 100 istek limiti aşıldı |

## Alternatif kaynak: Lever

LinkedIn/Kariyer.net scraping yerine public Lever board’ları bağlandı: Trendyol, Peak Games, DreamGames. `GET /api/jobs/lever/search`, `POST /api/jobs/lever/import`. Detay: `docs/sources.md`.

## Bu projedeki uygulama

- `server/src/integrations/jooble/jooble.client.js` — gerçek API + 10 dk cache + fixture fallback.
- `server/src/integrations/jooble/jooble.normalizer.js` — Jooble ilanını iç modele çevirir, HTML temizler.
- `server/src/integrations/jooble/jooble.fixtures.js` — key yokken kullanılan 8 örnek ilan.
- `server/src/modules/jobs/*` — ilan listesi, detay, kurum içi ilan CRUD, Jooble import.
- UI: `/jobs` sayfasında **Jooble'da ara** canlı arama paneli; sonuçlar DB'ye yazılmadan gösterilir, `20 sonucu aktar` ile upsert edilir.

### Key gelmeden yapılanlar

- Fixture ile uçtan uca akış test edildi: 8 ilan içe aktarıldı, tekrar import'ta 8 güncellendi (duplicate yok).
- Kurum içi ilan oluşturma/güncelleme/silme yetkisi sadece `employer` rolünde.
- `GET /api/jobs/jooble/status` key durumunu ve limiti döner.

### Key geldikten sonra

1. `.env` → `JOOBLE_API_KEY=...`
2. API restart.
3. `/jobs` → "Jooble'da ara" → canlı `totalCount` ve ilk 20 sonuç; istenirse "20 sonucu aktar".
4. İlk isteği kanıt olarak sakla (ekran görüntüsü / JSON).
5. 100 istek limiti için cache'e güven; gereksiz tekrar import yapma.

### İki filtre kuralı

Jooble küçük şehirlerde yalnızca `location` ağırlıklı sonuç döndürebiliyor. Bu projede API yanıtı normalize edildikten sonra **keyword + city birlikte** uygulanır:

- `title + company + snippet + description + skills` içinde anahtar kelime aranır.
- `city` alanı verilen şehri içermelidir.
- `rawCount` Jooble’dan gelen sayfa, `matchedCount` iki filtreye uyan sonuç sayısıdır.
- Import da yalnızca `matchedCount` kadar ilanı DB’ye yazar.

Örnek: `q=yazılım, city=Manisa` → Jooble’ın Türkçe araması 7 alakasız Manisa ilanı döndürür; 0 tanesi “yazılım” içerir. Sunucu bu durumda `software` eş anlamlısıyla ikinci bir arama yapar ve **4 yazılım ilanı** bulur. UI Fransızca öğretmeni göstermez; 4 sonucu gösterir.

### Canlı test sonucu (2026-11-30)

- `GET /api/jobs/jooble/search?q=yazılım&city=İstanbul` → `totalCount: 394`, ilk 20 sonuç; 6 tanesi iki filtreye uydu.
- `GET /api/jobs/jooble/search?q=yazılım&city=Manisa` → Türkçe 7 sonuç/0 uygun; `software` fallback → **4 uygun**, 4 import edildi.
- UI: `docs/ui-jooble-live.png`; canlı panelde 394 sonuç, 20 gösterim, “20 sonucu aktar”.

### Önceki canlı test (2026-11-29)

- `GET /api/jobs/jooble/status` → `configured: true`, `provider: jooble`.
- `POST /api/jobs/jooble/import` → `{keywords:"Node.js", location:"İstanbul"}` → `totalCount: 53`, `created: 20`.
- İlk ilan: "Frontend Developer (React.js)" — Hubtic.
- UI'da key uyarısı kalktı; Jooble detayında "düzenlenemez" + kaynak linki görünüyor.
- Kanıt: `docs/jooble-live.json`, `docs/jobs-jooble-live.png`, `docs/job-detail-jooble.png`.
- Key `.env` içinde (gitignored); repoda/`.env.example`'da yok. Canlı test için hazır.

### Key gelmezse / reddedilirse

- SOA'nın "en az bir hazır API" isteri için LLM (Gemini) veya Google Calendar/Meet API'si de kullanılabilir.
- İlan akışı fixture ile demo edilebilir; gerçek API çağrısı kanıtı ayrıca gösterilir.
- Alternatif ilan API'leri (Adzuna, Arbeitnow, RemoteOK) aynı adapter arkasına eklenebilir; Jooble'a özel kod tek dosyada.
