# Kimlik Doğrulama

Gerçek hesap sistemi: e-posta + şifre, bcrypt hash, JWT bearer.

## 1. Akış

| Adım | Endpoint | Sonuç |
|---|---|---|
| Hesap oluştur | `POST /api/auth/register` | 201 · token + user |
| Giriş | `POST /api/auth/login` | 200 · token + user |
| Oturum | `GET /api/auth/me` | 200 · kullanıcı (DB'den) |
| Çıkış | istemci token'ı siler | JWT stateless |

Kayıt alanları: `name`, `email`, `password`, `role` (`candidate` / `employer`).
Aday kaydı `candidate_profiles` satırını da açar. İşveren kaydı yalnızca `users` satırı oluşturur.

## 2. Şifre

- `bcryptjs`, cost **12**.
- Ham şifre hiçbir yerde saklanmaz; DB'de yalnızca `users.password_hash` (`$2a$12$…`, 60 karakter).
- Kural: en az 8 karakter, en az bir harf, en az bir rakam; bcrypt sınırı için en fazla 72 bayt.
- Giriş hatası her zaman aynı mesaj: **“E-posta veya şifre hatalı”** (e-posta keşfi engeli).
- Bilinmeyen e-postada da dummy bcrypt hash ile karşılaştırma yapılır; yanıt süresi eşitlenir.
- `password_hash` NULL olan eski/dev kullanıcılar parola ile giriş yapamaz.

## 3. Token

- JWT `HS256`, `expiresIn: 7d`.
- Payload: `sub` (user id), `email`, `role`, `name`.
- İstemci token'ı `localStorage`'da tutar; her istekte `Authorization: Bearer <token>` gönderir.
- `requireAuth` imzayı doğrular; `requireRole` rol kontrolü yapar.
- `/api/auth/me` kullanıcıyı JWT'ye güvenmeden DB'den okur.
- 401 alındığında istemci token'ı temizler ve login'e yönlenir. Eski bir isteğin 401'i yeni oturumu silmesin diye istemci, isteği gönderdiği token ile güncel token'ı karşılaştırır.

## 4. Şema

`db/migrations/006_auth_password.sql`:

```sql
ALTER TABLE users
  ADD COLUMN password_hash VARCHAR(255) NULL AFTER name;
```

`users.email` UNIQUE + `utf8mb4_0900_ai_ci` olduğu için e-posta tekrarı büyük/küçük harf duyarsız engellenir.

## 5. Örnek

```bash
# kayıt
curl -s -X POST http://127.0.0.1:3100/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Ada Lovelace","email":"ada@example.com","password":"AdaPass123","role":"candidate"}'

# giriş
curl -s -X POST http://127.0.0.1:3100/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"ada@example.com","password":"AdaPass123"}'

# oturum
curl -s http://127.0.0.1:3100/api/auth/me \
  -H "Authorization: Bearer <TOKEN>"
```

## 6. Google ile giriş

Google OAuth ile oluşturulan hesaplarda `users.auth_provider = 'google'` ve `password_hash = NULL` olur. Daha önce oluşturulmuş Google hesapları bir sonraki Google girişinde `google` olarak işaretlenir.

Bu hesaplarda şifre bulunmadığı için hesap silme akışı şifre yerine **e-posta adresini yazarak doğrulama** ister:

- Şifreli hesap: `DELETE /api/auth/account` + `{ "password": "..." }`
- Google hesabı: `DELETE /api/auth/account` + `{ "confirmEmail": "kullanici@example.com" }`

Migration: `db/migrations/021_auth_provider.sql`.

## 7. Sınırlar

- E-posta doğrulama **vardır**: 6 haneli kod, `email_verification_codes`, 10 dakika TTL, 5 hatalı deneme sınırı; `POST /api/auth/verify-email/confirm` ve `/verify-email/resend`.
- Parola sıfırlama yok.
- Rate limiting / hesap kilidi yok.
- Refresh token yok; 7 günlük access token.
- Üretimde HTTPS, güçlü `JWT_SECRET`, rate limiting gerekir.
