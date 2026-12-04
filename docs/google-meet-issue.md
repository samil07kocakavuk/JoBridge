# feat: Google Meet toplantı oluşturma (ilk aşama)

## Amaç

JoBridge içinde bir butona basıldığında **gerçek bir Google Meet toplantısı** oluşturulsun ve katılma linki dönsün.

Bu ilk aşamada kapsam bilinçli olarak dar:

- Toplantıyı oluşturan hesap **organizer/admin** olacak.
- Davet edilen e-postalar **participant** olacak.
- İş ilanı / başvuru / mülakat akışına **henüz bağlanmayacak**.
- İşveren ilan ve başvuru akışı oturduğunda `interview` durumuna geçince aynı servis çağrılacak.

Hedef: API'nin gerçekten çalıştığını kanıtlamak. Önce tek bir test butonu + link.

## Repo ve mevcut durum

- Repo: `https://github.com/samil07kocakavuk/JoBridge`
- Kurulum: `docs/SETUP.md`
- Backend: Node.js + Express (ESM), `server/src`
- Auth: JWT + bcrypt; `requireAuth`, `requireRole`
- API: `server/src/index.js`, modüller `server/src/modules/*`
- Web: Vue 3 + Vite, `web/src`
- DB: MySQL 8.4; şu an `interviews` tablosu **yok** (plan aşamasında)
- `.env.example` içinde Google alanları hazır:
  - `GOOGLE_CLIENT_ID`
  - `GOOGLE_CLIENT_SECRET`
  - `GOOGLE_REDIRECT_URI=http://localhost:3100/auth/google/callback`
- `googleapis` paketi henüz `server/package.json` içinde değil.

## Neden Calendar API + conferenceData?

İki yol var:

1. **Google Meet API `spaces.create`** → `meetingUri` döner; fakat davetli/participant ve organizer semantiği yoktur. Linke sahip olan katılır.
2. **Google Calendar API event + `conferenceData`** → etkinliği oluşturan Google hesabı organizer olur, `attendees` participant olur, `hangoutLink` / video entry point döner.

İstediğimiz “oluşturan admin, diğerleri katılımcı” davranışı için **Calendar API yolu** kullanılmalı.

## Google Cloud kurulumu (arkadaşın yapacak)

1. https://console.cloud.google.com → yeni proje: `JoBridge`.
2. **Google Calendar API**'yi etkinleştir.
3. OAuth consent screen:
   - External / Testing (kişisel Gmail) veya Internal (Workspace).
   - Test user olarak kendi Google hesabını ekle.
   - Scopes:
     - `https://www.googleapis.com/auth/calendar.events`
     - `openid`
     - `https://www.googleapis.com/auth/userinfo.email`
     - `https://www.googleapis.com/auth/userinfo.profile`
4. OAuth client → **Web application**:
   - Authorized redirect URI: `http://localhost:3100/auth/google/callback`
   - İstersen `http://127.0.0.1:3100/auth/google/callback` de ekle; `.env` ile birebir aynı olmalı.
5. Client ID/secret → `.env`:
   ```dotenv
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   GOOGLE_REDIRECT_URI=http://localhost:3100/auth/google/callback
   ```
6. `npm i googleapis` (server klasöründe).

Notlar:

- **Service account kullanma.** Kişisel Gmail’de domain-wide delegation olmadan organizer olarak etkinlik oluşturamaz. OAuth kullan.
- Testing modundaki refresh token 7 gün sonra expire edebilir; demo öncesi yeniden bağlan.
- Token'ları loglama; `.env`/token dosyasını commit etme.

## Backend tasarımı

### Önerilen dosyalar

```text
server/src/modules/meet/meet.routes.js
server/src/modules/meet/meet.service.js
server/src/integrations/google/calendar.client.js
server/src/config.js            # google env okuma
server/src/index.js             # router mount
```

### Endpoint'ler

#### `GET /api/meet/status`

JWT gerekli.

```json
{ "configured": true, "connected": false, "organizer": null }
```

- `configured`: client id/secret/redirect var mı?
- `connected`: geçerli refresh token var mı?
- `organizer`: bağlı Google hesabının e-postası (varsa).

#### `GET /api/meet/oauth-url`

JWT gerekli. Google consent URL'i döner.

Query:

```text
access_type=offline
prompt=consent
include_granted_scopes=true
scope=openid email profile https://www.googleapis.com/auth/calendar.events
state=<imzalı/rastgele state>
```

State'i session/DB’de kısa süreli sakla; callback'te doğrula.

#### `GET /auth/google/callback`

Google redirect endpoint'i (JWT yok; state ile korunur).

- `code` → token exchange.
- Refresh token'ı güvenli sakla:
  - İlk aşama için `server/.google-token.json` (gitignored) veya DB `integration_tokens`.
  - Alternatif: `.env`'e manuel `GOOGLE_REFRESH_TOKEN`; ama akışı test etmek zor.
- Başarıda basit HTML: “Google hesabı bağlandı, pencereyi kapatabilirsin.”
- Hata: 400/502, token sızdırmadan.

#### `POST /api/meet/create`

JWT gerekli. Body:

```json
{
  "title": "JoBridge görüşmesi",
  "description": "İlk Meet testi",
  "startAt": "2026-12-05T15:00:00+03:00",
  "endAt": "2026-12-05T15:30:00+03:00",
  "attendees": ["arkadas@example.com"]
}
```

Kurallar:

- `title` 1–200 karakter.
- `startAt`/`endAt` ISO datetime; `endAt > startAt`.
- `attendees` en fazla 20 e-posta; boş olabilir.
- Organizer = bağlı Google hesabı; `attendees` içine organizer'ı ekleme.
- `timeZone: "Europe/Istanbul"`.

Calendar çağrısı:

```js
const response = await calendar.events.insert({
  calendarId: 'primary',
  conferenceDataVersion: 1,
  sendUpdates: 'all',
  requestBody: {
    summary: title,
    description,
    start: { dateTime: startAt, timeZone: 'Europe/Istanbul' },
    end: { dateTime: endAt, timeZone: 'Europe/Istanbul' },
    attendees: attendees.map((email) => ({ email })),
    conferenceData: {
      createRequest: {
        requestId: crypto.randomUUID(),
        conferenceSolutionKey: { type: 'hangoutsMeet' }
      }
    }
  }
});
```

Dönüş:

```json
{
  "eventId": "...",
  "meetLink": "https://meet.google.com/xxx-xxxx-xxx",
  "htmlLink": "https://calendar.google.com/event?eid=...",
  "organizer": "owner@gmail.com",
  "attendees": ["arkadas@example.com"],
  "startAt": "...",
  "endAt": "..."
}
```

`meetLink`:

```js
const meetLink = response.data.hangoutLink
  || response.data.conferenceData?.entryPoints
       ?.find((entry) => entry.entryPointType === 'video')?.uri;
```

### Hata durumları

- Env yok → `503 GOOGLE_NOT_CONFIGURED`
- Refresh token yok → `409 GOOGLE_NOT_CONNECTED` + oauth-url
- Google 401 → token yenile / yeniden bağlan
- Google 403 → scope/consent veya API enable hatası
- Google 429 → kota
- Geçersiz body → zod 400

## Frontend (ilk aşama)

Basit bir test ekranı yeterli; iş akışına bağlama.

Öneri: `/meet` route'u veya işveren ana sayfasında “Google Meet testi” kartı.

Bileşen:

- “Google hesabını bağla” butonu → `GET /api/meet/oauth-url` → `window.location = url`.
- Bağlıysa: “Bağlı: owner@gmail.com”.
- Form:
  - Başlık (default: `JoBridge görüşmesi`)
  - Başlangıç / bitiş (`datetime-local`)
  - Katılımcı e-postaları (virgülle)
  - `Toplantı oluştur`
- Sonuç:
  - `Toplantıya katıl` → `meetLink` (`target="_blank"`)
  - `Takvimi aç` → `htmlLink`
  - organizer ve attendee listesi.
- `api/index.js`'e `getMeetStatus`, `getMeetOauthUrl`, `createMeet` ekle.
- Router'a `/meet` ekle; sidebar'da “Meet testi” (employer/admin).

“Admin” notu:

- Uygulamada şu an kayıt rolleri `candidate` / `employer`; `admin` rolü DB CHECK'te var ama kayıt akışında yok.
- İlk aşamada endpoint'i **employer** ile sınırlamak yeterli; Google hesabı zaten organizer/admin.
- İleride gerçek admin rolü eklenirse `requireRole('admin')` yapılır.

## Güvenlik

- Client secret / refresh token / access token loglanmayacak.
- `.env`, `server/.google-token.json` gitignored.
- OAuth `state` doğrulanacak.
- Sadece `calendar.events` scope'u.
- `sendUpdates:'all'` ile davetiyeler gider; testte spam yapma.

## Kabul kriterleri

- [ ] `GET /api/meet/status` env yokken `configured:false` döner; uygulama çökmez.
- [ ] OAuth bağlantısı yapılabiliyor; refresh token git dışında saklanıyor.
- [ ] Butonla toplantı oluşturuluyor; `meetLink` `https://meet.google.com/...` ile dönüyor.
- [ ] Organizer, bağlı Google hesabı; attendee'ler davet ediliyor.
- [ ] Meet linki tarayıcıda açılıyor.
- [ ] Aynı endpoint iş akışına bağlanmaya hazır (servis ayrı).
- [ ] `docs/SETUP.md` + `docs/openapi.yaml` güncellendi.
- [ ] Token/secret commit edilmedi.

## Test adımları

```bash
cd server
npm install
npm i googleapis
npm run dev
```

1. `.env` Google alanlarını doldur.
2. `GET /api/meet/status` → `configured:true`, `connected:false`.
3. OAuth URL'i tarayıcıda aç, izin ver.
4. Callback sonrası status → `connected:true`, organizer email.
5. `POST /api/meet/create`:

```json
{
  "title": "JoBridge Meet testi",
  "startAt": "2026-12-05T15:00:00+03:00",
  "endAt": "2026-12-05T15:30:00+03:00",
  "attendees": ["test-participant@example.com"]
}
```

6. Dönen `meetLink`'i aç.
7. Organizer takviminde event + attendee daveti olduğunu doğrula.

## Kapsam dışı (şimdilik)

- İş ilanı / başvuru / `interview` akışına otomatik bağlama
- Tekrarlayan toplantı
- Kayıt/transcript
- Workspace domain-wide delegation
- Çok kullanıcılı Google hesap yönetimi
- `interviews` tablosu (sonraki adım)

## Sonraki adım (iş akışı oturunca)

İşveren başvuruyu `interview` durumuna aldığında:

1. `POST /api/meet/create` servisini çağır.
2. `meetLink`, `eventId`, organizer/attendees bilgisini `interviews` tablosuna yaz.
3. Aday ve işveren ekranında “Mülakat linki” olarak göster.
4. E-posta bildirimi opsiyonel.

## Referanslar

- Google Calendar API events.insert: https://developers.google.com/calendar/api/v3/reference/events/insert
- Conference data / Meet: https://developers.google.com/calendar/api/conference-data
- Google Meet REST API: https://developers.google.com/meet/api
- OAuth 2.0 web server flow: https://developers.google.com/identity/protocols/oauth2/web-server
