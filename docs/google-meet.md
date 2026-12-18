# Google Meet Entegrasyonu

Durum: **Çalışıyor.** Her işveren kendi Google hesabını bağlar; Calendar etkinliği ve Meet linki oluşturulur. Bu dosya eski “ilk aşama issue” taslağının güncel halidir.

## Akış

1. İşveren `/meet` ekranından **Google hesabımı bağla** der.
2. `GET /api/meet/oauth-url` imzalı OAuth URL’si üretir.
3. Google `GET /auth/google/callback` adresine döner.
4. Refresh/access token `user_google_tokens` tablosuna **AES-256-GCM** ile şifrelenerek yazılır.
5. Başvuru “mülakat” durumuna alınınca Calendar etkinliği + Meet linki oluşturulur.
6. Link `interviews` tablosunda saklanır; aday ancak işveren katılımı onayladıktan sonra linki görür.

## Katılım onayı

Yeni mülakatlar `join_status = pending` ile oluşur. İşveren Başvuranlar ekranından **Katılımı onayla / reddet** seçer. Adayın Meet linki yalnızca `approved` durumunda gösterilir.

`PATCH /api/meet/interviews/:id/join-status` — `{ "joinStatus": "approved" | "rejected" }`.

## Endpoint’ler

| Method | Path | Yetki | Açıklama |
|---|---|---|---|
| GET | `/api/meet/status` | employer | Yapılandırma + bağlantı durumu |
| GET | `/api/meet/oauth-url` | employer | Google consent URL’si |
| POST | `/api/meet/disconnect` | employer | Google bağlantısını kaldır |
| GET | `/api/meet/interviews` | employer | İşverenin mülakatları |
| POST | `/api/meet/create` | employer | Doğrudan Meet etkinliği oluştur |
| GET | `/auth/google/callback` | OAuth state | Callback/token exchange |

Mülakat akışı ayrıca `POST /api/applications/:id/interview` ve `PATCH /api/applications/:id/status` üzerinden çalışır.

## Ortam değişkenleri

```dotenv
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=http://localhost:3100/auth/google/callback
TOKEN_ENCRYPTION_KEY=<64 hex karakter>
```

`TOKEN_ENCRYPTION_KEY` üretimi:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Secret/token’lar repoya girmez. Token’lar loglanmaz.

## Google Cloud kurulumu

1. Google Calendar API’yi etkinleştir.
2. OAuth consent screen → scopes: `openid`, `userinfo.email`, `userinfo.profile`, `https://www.googleapis.com/auth/calendar.events`.
3. Web application OAuth client → redirect URI: `http://localhost:3100/auth/google/callback`.
4. Test kullanıcısı olarak bağlanacak Google hesabını ekle.
5. `.env` değerlerini doldur, API’yi yeniden başlat.

Testing modundaki refresh token süresi dolabilir; demo öncesi yeniden bağlan.

## Hata durumları

- `GOOGLE_NOT_CONFIGURED`: env eksik.
- `GOOGLE_NOT_CONNECTED`: işveren Google hesabını bağlamamış; OAuth URL döner.
- Google 401/403: token/scope/API izni sorunu.
- Google 429: kota.

AI asistanında Meet bağlı değilse mülakat durumu kaydedilir, Meet linki oluşturulmaz; sonuç kartında **Google Meet’i bağla** linki ve uyarı gösterilir.

## Kapsam dışı

- Mülakatı Calendar üzerinden yeniden planlama/iptal (mevcut kod oluşturma odaklı).
- Freebusy ile uygun saat önerisi.
- Kayıt/transcript.
- Workspace domain-wide delegation.

## Kanıt

- `server/src/modules/meet/`
- `server/src/integrations/google/calendar.client.js`
- `db/migrations/015_google_meet_interviews.sql`
- `docs/SETUP.md` Google Meet bölümü
