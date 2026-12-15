# JoBridge — Kurulum ve Çalıştırma

Bu doküman projeyi sıfırdan ayağa kaldırmak için. Windows + PowerShell örnekleri; Linux/macOS karşılıkları aynıdır.

## 1. Gereksinimler

- Node.js 20+ (bu makinede v26)
- MySQL 8.0.16+ (bu projede 8.4.9)
- npm
- Git

## 2. Klonla

```bash
git clone https://github.com/samil07kocakavuk/JoBridge.git
cd JoBridge
```

## 3. Ortam değişkenleri

```powershell
copy .env.example .env
```

`.env` içinde en az:

```dotenv
JWT_SECRET=<uzun-rastgele-değer>
DB_USER=app_user
DB_PASSWORD=<mysql-şifresi>
DB_NAME=employment_oltp
```

JWT secret üretmek için:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`.env` **git'e girmez**. Jooble/Gemini/Google anahtarlarını da repoya koyma.

## 4. MySQL

### Seçenek A — Bu makinedeki yerel veri dizini

`.mysql/data` repoda yok; sadece bu makinede mevcut. MySQL servisi kuruluysa:

```powershell
.\scripts\start-mysql.bat
```

Stale pid hatası alırsan:

```powershell
Remove-Item .mysql\data\*.pid -Force -ErrorAction SilentlyContinue
.\scripts\start-mysql.bat
```

### Seçenek B — Kendi MySQL sunucun

Root ile:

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

`.env` içindeki `DB_PASSWORD` ile aynı şifreyi kullan.

## 5. Bağımlılıklar + migration

```bash
cd server
npm install
node scripts/migrate.js
```

Migration'lar `db/migrations/` altında sırayla uygulanır (`001`–`019`; AI planları dahil).

## 6. Opsiyonel benchmark seed

Normal demo için gerekli değil. DB performans kanıtını yeniden üretmek için:

```powershell
& "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" `
  -u app_user -p -h 127.0.0.1 --protocol=TCP employment_oltp `
  < db/seed/benchmark_data.sql
```

Seed ilanları `is_demo=1` olur; kullanıcı feed'inde **görünmez**. Performans ölçümü için tabloda kalır.

## 7. API + SOAP + gRPC

```bash
cd server
npm run dev
```

veya production benzeri:

```bash
npm start
```

Açılan portlar:

- REST API: `http://127.0.0.1:3100`
- SOAP/WSDL: `http://127.0.0.1:8081/cv?wsdl`
- gRPC: `127.0.0.1:50051`

Sağlık:

```bash
curl http://127.0.0.1:3100/health
curl http://127.0.0.1:3100/health/db
```

## 8. Web

Ayrı terminal:

```bash
cd web
npm install
npm run dev -- --host 127.0.0.1
```

- UI: `http://127.0.0.1:5173`
- İlk girişte **Hesap oluştur** ile aday/işveren hesabı aç.
- Şifre kuralı: en az 8 karakter, bir harf ve bir rakam.

## 9. Kaynaklar

- **Jooble:** `.env` içinde `JOOBLE_API_KEY` varsa canlı; yoksa fixture. Günlük 100 istek, 10 dk cache.
- **Lever:** anahtarsız public board'lar: Trendyol, Peak Games, DreamGames.
- **Kariyer.net / LinkedIn:** resmi okuma API'si/partner izni olmadan bağlanmaz; scraping yok. Detay: `docs/sources.md`.

## 10. Google Meet (İşveren OAuth + Mülakat Entegrasyonu)

Google Calendar API + OAuth 2.0 üzerinden her işverenin kendi Google hesabını bağlayıp gerçek Google Meet mülakatı oluşturması ve adayların işverenin Meet odasına katılması hazırdır (`015_google_meet_interviews.sql`):

1. Google Cloud Console → **Google Calendar API** etkinleştir.
2. OAuth Consent Screen (`Google Auth Platform`) → Scopes: `openid`, `userinfo.email`, `userinfo.profile`, `https://www.googleapis.com/auth/calendar.events`.
3. OAuth Client (**Web application**) → Authorized redirect URI: `http://localhost:3100/auth/google/callback`.
4. `.env` içinde `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI=http://localhost:3100/auth/google/callback` alanlarını doldur (gizli anahtarlar `.env` içinde kalır, repoya girmez).
5. Token şifreleme için 64 hex karakterlik `TOKEN_ENCRYPTION_KEY` üret:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
   Bu değeri `.env` içine `TOKEN_ENCRYPTION_KEY=...` olarak ekle. Repoya girme.
6. İşveren kendi oturumunda `/meet` veya `/jobs/:id/applicants` üzerinden **Kendi Google hesabımı bağla** diyerek hesabını bağlar (token `user_google_tokens` tablosunda kullanıcıya özel tutulur) ve mülakat planlar (`interviews` tablosu); başvuran adaylar **Başvurular** ekranından işverenin Google Meet odasına katılır.

## 11. Test / doğrulama

- UI: kayıt → CV → ilan → başvuru → işveren başvuran.
- Sağlık: `/health`, `/health/db`.
- SOAP: `GET /api/cvs/:id/soap-summary`.
- gRPC: `GET /api/cvs/:id/grpc-analysis`.
- Jooble canlı: `GET /api/jobs/jooble/search?q=yazılım&city=İstanbul`.
- Lever canlı: `GET /api/jobs/lever/search?q=software&city=İstanbul`.

## 12. Sık karşılaşılanlar

- **MySQL 3306 kapalı:** MySQL servisini başlat; `.mysql/data/*.pid` stale olabilir.
- **`/health/db` 503:** `.env` DB kullanıcı/şifre ve `employment_oltp` kontrol.
- **Jooble 502/limit:** günlük 100 istek; cache 10 dk. Fixture fallback anahtarsız çalışır.
- **Port dolu:** API 3100, SOAP 8081, gRPC 50051, Vite 5173.
- **E-posta zaten kayıtlı:** giriş yap veya farklı e-posta kullan; eski `dev-*` hesapları parolasız olduğu için giriş yapamaz.

## 13. E-posta doğrulama

Yeni kayıtlarda 6 haneli kod üretilir ve `email_verification_codes` tablosunda HMAC-SHA256 ile saklanır. Varsayılan `MAIL_MODE=console` geliştirme içindir; kod sunucu terminalinde görünür. Gerçek gönderim için **Brevo SMTP** önerilir (Gmail SMTP kullanmak zorunda değiliz):

1. https://www.brevo.com üzerinden ücretsiz hesap aç (300 mail/gün).
2. **Senders & IPs → Senders** bölümünde gönderen adresini doğrula.
3. **SMTP & API → SMTP Keys** bölümünden yeni bir SMTP anahtarı oluştur.
4. `.env`:

```dotenv
MAIL_MODE=smtp
MAIL_FROM="JoBridge <dogrulanmis-gonderen@example.com>"
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_USER=brevo-hesap-emailin
SMTP_PASS=brevo-smtp-key
```

5. API’yi yeniden başlat ve test et:

```bash
cd server
npm run test-mail -- kendi-mailin@example.com
```

Kod 10 dakika geçerlidir; 5 hatalı denemeden sonra yeni kod istenir. Doğrulanmamış kullanıcı sisteme girebilir. Aday `Profil`, işveren `Hesap` ekranından kodu girebilir.
