# JoBridge — Akıllı İstihdam Platformu

MySQL 8.4 + Node.js/Express + Vue 3 ile geliştirilmiş istihdam platformu. Veritabanı dersi teslimi için hazırlanan sunum ve teknik kanıtlar bu repoda tutulur.

## Teslim / sunum

| Dosya | Açıklama |
|---|---|
| `docs/DB-Sunum.pptx` | Veritabanı sunumu |
| `docs/DB-Sunum.pdf` | Sunumun PDF çıktısı |
| `docs/SOA-Sunum.pptx` | SOA dersi (YZM 3219) sunumu |
| `docs/db-schema.md` | ER modeli, tablolar, view/SP/UDF, roller |
| `docs/db-security.md` | Roller, maskeleme ve token güvenliği |
| `docs/performance-evidence.md` | Index ve `EXPLAIN ANALYZE` öncesi/sonrası |
| `docs/db-ders-uyumu.md` | Veritabanı dersi isterleri ↔ proje eşlemesi |
| `docs/soa-ders-uyumu.md` | SOA dersi (YZM 3219) 6 katmanlı mimari ↔ proje eşlemesi |
| `docs/ders-uyum-raporu.md` | SOA + VTYS tarama, test ve düzenleme kayıtları |

Yardımcı dosyalar: `docs/performance-before.txt`, `docs/performance-after.txt`, `docs/mysql-setup.md`.

## Veritabanı isterleri

- 10 çekirdek + 30 destek/modül varlığı (**40 tablo**); migration `db/migrations/001`–`046` (46 dosya)
- 3NF çekirdek + gerekçeli JSON alanları
- PK/FK/UNIQUE/CHECK/NOT NULL constraint'leri
- 5 view, 2 stored procedure, 2 kullanıcı tanımlı fonksiyon
- Composite/descending index + `EXPLAIN ANALYZE` kanıtı
- `role_candidate`, `role_employer`, `role_bi` ve maskeli view
- Akademik araştırma modülü: `research_*` tabloları; Nature Careers RSS importu
- Vue 3 ön yüz

## Kurulum

Gereksinimler: Node.js 20+, MySQL 8.0.16+, npm.

```bash
cp .env.example .env
# .env içinde DB_USER, DB_PASSWORD, DB_NAME, JWT_SECRET değerlerini düzenle
cd server && npm install && node scripts/migrate.js
npm run dev
```

Ayrı terminal:

```bash
cd web
npm install
npm run dev
```

Adresler:

- Web: `http://127.0.0.1:5173`
- API: `http://127.0.0.1:3100`
- SOAP/WSDL: `http://127.0.0.1:8081/cv?wsdl`
- gRPC: `127.0.0.1:50051`

MySQL yerel başlatma:

```powershell
.\scripts\start-mysql.bat
```

## Doğrulama

```bash
cd server && npm run check
cd web && npm run check
```

`.env`, `.mysql/`, `server/uploads/` ve yerel demo hesap dosyası repoya girmez.
