# MySQL Local Setup

## Mevcut kurulum

- Sürüm: **MySQL 8.4.9** (winget `Oracle.MySQL`)
- Bin: `C:\Program Files\MySQL\MySQL Server 8.4\bin`
- Data dir: `.mysql/data` (gitignored)
- Port: `3306`, bind: `127.0.0.1`, MySQL X protocol kapalı
- Log: `.mysql/error.log`

## Başlat / durdur

```bat
scripts\start-mysql.bat
scripts\stop-mysql.bat
```

Alternatif (doğrudan — `<proje-koku>` yerine yerel klasör yolunu yaz):

```bat
"C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqld.exe" ^
  --basedir="C:\Program Files\MySQL\MySQL Server 8.4" ^
  --datadir="<proje-koku>\.mysql\data" ^
  --port=3306 --bind-address=127.0.0.1 --mysqlx=0
```

## Veritabanı ve kullanıcı

İlk kurulumda root ile:

```sql
CREATE DATABASE IF NOT EXISTS employment_oltp
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

CREATE USER IF NOT EXISTS 'app_user'@'localhost' IDENTIFIED BY 'change_me';
CREATE USER IF NOT EXISTS 'app_user'@'127.0.0.1' IDENTIFIED BY 'change_me';
GRANT ALL PRIVILEGES ON employment_oltp.* TO 'app_user'@'localhost';
GRANT ALL PRIVILEGES ON employment_oltp.* TO 'app_user'@'127.0.0.1';
FLUSH PRIVILEGES;
```

> Local dev: root şifresiz. Makine dışına açılacaksa root şifresi ve `app_user` şifresi değiştirilmeli.

## Şema

```bash
cd server
node scripts/migrate.js
```

Migration dosyaları: `db/migrations/*.sql` (`001_init.sql` … `045_interview_candidate_joined_at.sql`, toplam 45 dosya).

> Not: Tarihsel olarak `033_` atlanmış ve iki dosya `040_` önekini paylaşmaktadır (`040_academic_applications.sql`, `040_experience_seasonal_and_company_columns.sql`). `migrate.js` tam dosya adıyla takip ettiği ve iki dosya da idempotent olduğu için mevcut `schema_migrations` kayıtlarını bozmamak adına dosya adları korunur.

Roller/maskeleme:

```bash
mysql -u root -h 127.0.0.1 --protocol=TCP < db/security/roles.sql
```

Fonksiyon/SP oluşturmak için MySQL'de `log_bin_trust_function_creators=1` gerekir. `scripts/start-mysql.bat` bu bayrağı içerir; mevcut sunucuda:

```sql
SET GLOBAL log_bin_trust_function_creators = 1;
```

## Uygulama bağlantısı

`.env`:

```
DB_DRIVER=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=app_user
DB_PASSWORD=change_me
DB_NAME=employment_oltp
```

- `DB_DRIVER=mysql` → MySQL repository'leri.
- `DB_DRIVER=memory` → eski memory repository'ler (fallback/test).

Doğrulama:

```bash
curl http://127.0.0.1:3100/health/db
```

## Test edilenler

- API restart sonrası CV, ilan, başvuru kalıcı.
- CV PDF upload → `raw_text` + dosya metadata MySQL'de.
- Başvuru durumu güncelleme (shortlisted) MySQL'de.
- Jooble import: 20 kayıt insert; ikinci import 20 update (unique `source + external_id`).
- SOAP ve gRPC servisleri MySQL'deki CV'yi okur.
