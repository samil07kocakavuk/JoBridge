# Veritabanı güvenliği ve yetkilendirme

## Uygulama rolleri

`users.role` alanı `candidate`, `employer`, `admin` dışında değer kabul etmez
(`chk_users_role`). Her istek JWT ile doğrulanır; endpoint'ler
`requireRole('candidate'|'employer'|'admin')` ile korunur. Admin moderasyon
işlemleri `audit_log` tablosuna yazılır.

Bu nedenle uygulamadaki tüm kullanıcıların rolü ve aktiflik durumu vardır:

```sql
SELECT role, is_active, COUNT(*)
FROM users
GROUP BY role, is_active;
```

## Veritabanı rolleri ve maskeleme

`db/security/roles.sql` üç okuma rolü tanımlar:

- `role_candidate`: ilan kataloğu + aday gap view
- `role_employer`: işveren kısa liste view + funnel
- `role_bi`: analitik view'lar

`vw_employer_shortlist`, e-postayı `fn_mask_email` ile maskeler. Uygulama
JWT rolünü kullanır; DB rolleri raporlama/BI ve view erişimi içindir. Üretimde
uygulama için ayrı, en az yetkili DB kullanıcıları kullanılmalıdır.

Yerelde rolleri uygulamak ve `SHOW GRANTS` çıktısını doğrulamak için:

```bash
cd server
npm run apply-roles
```

Docker/Coolify dağıtımında `db/security/roles.sql` container açılışında
`apply-roles.js --optional` ile otomatik uygulanır.

## Google OAuth token şifreleme

`user_google_tokens.refresh_token` ve `access_token` AES-256-GCM ile
şifrelenir. Anahtar `.env` içindeki `TOKEN_ENCRYPTION_KEY` alanındadır
(64 hex karakter / 32 byte). Anahtar repoya girmez.

- Format: `enc:v1:<iv_b64>:<tag_b64>:<ciphertext_b64>`
- Eski düz metin token'lar okunabilir; bir defalık migration script'i ile
  şifrelenir:

```bash
cd server
node scripts/encrypt-tokens.js
```

Token değerleri loglanmaz.

## Job postings normalizasyon notu

`job_postings` çekirdekte `company_id` ve `city_id` FK'leriyle normalize edilir.
`company` ve `city` metin alanları, özellikle Jooble/Lever gibi dış
kaynaklardan gelen ilanların **değişmez kaynak snapshot'ı** olarak tutulur.
Böylece dış kaynak adı değişse bile ilanın yayınlandığı andaki etiket korunur.
İç ilanlarda canonical kayıt `company_id`/`city_id` üzerinden yönetilir.
