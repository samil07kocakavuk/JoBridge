# DB Dersi Slaytları ↔ Proje Uyumu

Kaynak: `Veritabanı/slaytlar/` (Hafta 1–7, 11, 12, 14, 15) ve `Veritabanı/Veritabanı.txt`.
Proje track'i: **MySQL 8.4 — RDBS (MySQL/PostgreSQL/Oracle) track'i**.

## 1. Kısa hüküm

Proje, DB dersinin **RDBS track'i** ile uyumlu ve isterleri karşılıyor. Slaytlar ağırlıklı olarak MsSQL/SSAS/SSIS anlatıyor; bunlar zorunlu track değil. `Veritabanı.txt` "kullanacağınız teknolojilere göre isterlerin uygun bir bileşimini karşılamanız yeterlidir" diyor. MySQL track'i tamamlanıyor; MsSQL'e özgü konular bilinçli olarak kapsam dışı.

Slaytlardaki NoSQL/çizge/bulut haftaları ayrı track'ler (MongoDB, OrientDB/Neo4j, Firebase). Tek projede hepsini yapmak 1 ayda yüzeysel teslim üretir; onun yerine RDBS track'i tam + ürün akışına bağlı.

## 2. Hafta → proje eşlemesi

| Hafta | Slayt konusu | Projede karşılığı | Durum |
|---|---|---|---|
| 1 | Ders tanıtımı, proje %20 | Tek proje, iki ders; DB deck + demo | Var |
| 2 | VTYS'ye giriş, ilişkisel model, OLTP/OLAP | 40 tablo (10 çekirdek + 30 destek/modül), PK/FK, 3NF çekirdek; OLTP | Var |
| 3 | VIEW, SP, UDF, transaction, trigger, constraint, cascade, index | 5 view, 2 SP, 2 UDF, PK/FK/UNIQUE/CHECK/NOT NULL, ON DELETE stratejileri, index'ler | Var |
| 4 | MsSQL ileri: sistem DB'leri, SQL Agent, mirroring, DDM, import/export, execution plan, index türleri | MySQL karşılıkları: `EXPLAIN ANALYZE`, composite/descending index, view+UDF maskeleme, `mysqldump`/migration | Var |
| 5 | MySQL/PostgreSQL/Oracle/SQLite alternatifleri | MySQL 8.4.9 seçimi; Node/Vue ekosistemiyle uyum | Var |
| 6 | Veri ambarı, SSIS, SSAS, OLAP, MDX | RDBS track'te zorunlu değil; kapsam dışı | Bilinçli çıktı |
| 7 | Bellek, RAID, yedekleme | Local MySQL data dir; migration + seed ile yeniden üretim; RAID donanım konusu değil | Açık |
| 11 | NoSQL, CAP, key-value, DynamoDB | RDBS track'i; JSON kolonlar yarı yapılı CV/Jooble payload için | Bilinçli çıktı |
| 12 | MongoDB, doküman modeli, SQL vs NoSQL | Ayrı track; MySQL JSON kolonlar aynı ihtiyacı karşılıyor | Bilinçli çıktı |
| 14 | Çizge, Neo4j/OrientDB, Cypher | Ayrı track; skill graph ileride Neo4j'ye taşınabilir | Bilinçli çıktı |
| 15 | Bulut, DBaaS, Firebase | Localhost teslim; DBaaS'a taşıma kapsam dışı | Bilinçli çıktı |

## 3. MySQL ↔ MsSQL karşılıkları (sunum soruları için)

| Slayttaki MsSQL kavramı | Bu projede MySQL karşılığı | Not |
|---|---|---|
| Dynamic Data Masking (`MASKED WITH`) | `fn_mask_email` + `vw_employer_shortlist` + `GRANT` | MySQL'de native DDM yok; maskeleme view/UDF ile. |
| `EXECUTE AS USER` ile yetki testi | `CREATE ROLE`, `GRANT`, role ile view erişimi | Rol demosu `db/security/roles.sql`. |
| SQL Server Agent job | MySQL Event Scheduler | Kullanılmadı; periyodik iş ihtiyacı yok. |
| Clustered index | InnoDB'de PK clustered | Ayrı clustered index seçimi yok. |
| Filtered index | MySQL'de doğrudan yok | Composite/prefix index ile. |
| Execution plan | `EXPLAIN ANALYZE` | `docs/performance-evidence.md`. |
| SSIS / SSAS / OLAP / MDX | Kapsam dışı | RDBS track'te zorunlu değil. |
| Materialized view | Yok | Özet tablo + yenileme; şimdilik view yeterli. |
| Trigger | Var ama kullanılmadı | Bütünlük constraint + SP ile; dekoratif trigger yok. |
| RLS | Native yok | Rol + view + uygulama kontrolü. |

## 4. Track seçimi gerekçesi

- Ders isterleri track seçimli; RDBS track'i tek başına tamamlanabiliyor.
- Ürün stack'i Node.js + Vue + MySQL; SOA projesi de MySQL diyor. Tek DB, tek şema.
- NoSQL/çizge track'lerini yarım yapmak, tamamlanmış RDBS track'inden daha riskli.
- MsSQL/SSAS/SSIS'e geçmek .NET/ADOMD/SSDT ve ayrı lisans/araç zinciri gerektirir; 1 ayda ürün akışını riske atar.
- JSON kolonlar (`cvs.experiences`, `job_postings.raw_payload`) yarı yapılı veriyi ilişkisel model içinde tutuyor; ayrı MongoDB zorunlu değil.

## 5. Kapanan ve kalan işler

Kapanan:

- Seed + `EXPLAIN ANALYZE` önce/sonra kanıtı (`docs/performance-evidence.md`).
- Filtrelerin SQL'e taşınması; `idx_job_source_posted`, `idx_application_job_rank`.
- 5 view, 2 SP, 2 UDF, roller/maskeleme, 40 tablo (10 çekirdek + 30 destek/modül), constraint'ler.
- Vue front-end ve uçtan uca akış.

Kalan:

- DB sunumu hazır: `docs/DB-Sunum.pptx` / `docs/DB-Sunum.pdf`.
- İstersen rol/maskeleme için canlı `SHOW GRANTS` + maskeli view demo ekranı.
- Yedekleme slaytı için kısa `mysqldump` kanıtı (opsiyonel; rubric'te yok).
