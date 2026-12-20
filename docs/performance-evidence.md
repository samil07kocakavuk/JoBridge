# Sorgu Performansı Kanıtı — DB Dersi

MySQL 8.4.9 · InnoDB · `employment_oltp` · 30.11.2026

## 1. Veri seti

`db/seed/benchmark_data.sql` ile üretilen tekrarlanabilir seed:

| Tablo | Satır |
|---|---:|
| `users` | 222 |
| `cvs` | 201 |
| `job_postings` | 551 (501 kurum içi + 50 Jooble) |
| `job_requirements` | 2.153 |
| `applications` | 5.001 |
| `candidate_skills` | 802 |

Seed idempotenttir: sabit ID + `INSERT IGNORE`. Tekrar çalıştırmak satırları çoğaltmaz.  Benchmark ilanları `is_demo=1` ile işaretlidir; kullanıcı feed'inde görünmez, performans ölçümünde tabloda kalır.

## 2. Uygulanan stratejiler

| Strateji | Nerede | Neden |
|---|---|---|
| Filtreleri SQL'e taşıma | `jobs.repository.mysql.list()` | 551 ilanı uygulamaya çekip JS'te filtrelemek yerine yalnız eşleşen satırlar döner. |
| Bileşik index | `idx_job_source_posted (source, posted_at)` | `WHERE source = ? ORDER BY posted_at DESC` için filtre + sıralamayı tek index'te çözer. |
| Azalan bileşik index | `idx_application_job_rank (job_id, match_score DESC, applied_at ASC)` | İşveren shortlist'indeki `ORDER BY match_score DESC, applied_at ASC` filesort'unu kaldırır. |
| Aday başvuru index'i | `idx_application_candidate (candidate_id, applied_at)` | Adayın başvurularını ters sırada, sort olmadan okur. |
| FK/PK index'leri | InnoDB otomatik | JOIN ve bütünlük kontrolü. |
| View'da önceden JOIN | `vw_employer_shortlist` | Uygulama tarafında N+1 join yerine tek sorgu. |
| Ölçüm | `EXPLAIN ANALYZE` | Index kullanımı, taranan satır, sort ve gerçek süre. |

## 3. Önce / sonra planları

Ölçümler tek çalıştırmadır; amaç benchmark değil, **plan şeklini** kanıtlamak. Ham çıktılar:
`docs/performance-before.txt`, `docs/performance-after.txt`.

### Q1 — İlan feed'i (`source` filtresi + `posted_at` sırası)

```sql
SELECT * FROM job_postings
WHERE source = 'jooble'
ORDER BY posted_at DESC;
```

Önce (`idx_job_source_posted` yok):

```text
-> Sort: job_postings.posted_at DESC  (actual time=0.237..0.256 rows=50)
    -> Index lookup on job_postings using uq_job_source_external (source='jooble')
```

Sonra:

```text
-> Index lookup on job_postings using idx_job_source_posted (source='jooble') (reverse)
   (actual time=0.0218..0.199 rows=50)
```

**Sonuç:** 50 satır iki planda da dönüyor; fark, `Sort` adımının kalkması. Index `(source, posted_at)` hem filtreyi hem sıralamayı karşılıyor.

### Q2 — İşveren shortlist'i (`job_id` + skor sırası)

```sql
SELECT * FROM applications
WHERE job_id = 'seed-job-0001'
ORDER BY match_score DESC, applied_at ASC;
```

Önce (`idx_application_job_score`):

```text
-> Sort: applications.match_score DESC, applications.applied_at  (actual time=0.85..0.895 rows=200)
    -> Index lookup on applications using idx_application_job_score (job_id='seed-job-0001')
```

Sonra (`idx_application_job_rank`):

```text
-> Index lookup on applications using idx_application_job_rank (job_id='seed-job-0001')
   (actual time=0.0192..0.736 rows=200)
```

**Sonuç:** 200 başvuru için `Sort` adımı kalktı. Index, `DESC`/`ASC` karışık sıralamayı doğrudan sağlıyor.

### Q3 — Adayın başvuruları

```sql
SELECT * FROM applications
WHERE candidate_id = 'seed-cand-0001'
ORDER BY applied_at DESC;
```

```text
-> Index lookup on applications using idx_application_candidate
   (candidate_id='seed-cand-0001') (reverse)  (actual time=0.0145..0.141 rows=25)
```

**Sonuç:** 25 satır, ters index okuması; ek sort yok.

### Q4 — Şehir × yetkinlik talebi view'ı

```sql
SELECT city, skill, demand
FROM vw_city_skill_demand
ORDER BY demand DESC
LIMIT 10;
```

```text
-> Limit: 10 row(s)  (actual time=8.89..8.89 rows=10)
    -> Sort: vw_city_skill_demand.demand DESC
        -> Materialize  (actual time=8.84..8.84 rows=121)
            -> Group aggregate: count(distinct job_requirements.job_id)  (actual time=7..8.78 rows=121)
                -> ... 2.153 job_requirements
```

**Sonuç:** 121 grup, ~9 ms. Bu ölçekte view yeterli. Veri büyürse özet tablo + periyodik yenileme (MySQL'de materialized view yok) planlanır; şimdi gereksiz karmaşıklık eklenmedi.

## 4. Uygulama tarafı doğrulama

`GET /api/jobs` filtreleri artık SQL'de (aşağıdaki sayılar `007_demo_jobs.sql` ile varsayılan `is_demo = 0` filtresi eklenmeden önceki benchmark ölçümüne aittir; güncel varsayılan feed'de `is_demo = 1` ilanlar gizlenir):

| İstek | Sonuç |
|---|---:|
| `/api/jobs` | 551 |
| `/api/jobs?source=internal` | 501 |
| `/api/jobs?source=jooble` | 50 |
| `/api/jobs?city=İstanbul` | 56 |
| `/api/jobs?q=Node.js` | 20 |

## 5. Yeniden üretim

```bash
cd server
node scripts/migrate.js
mysql -u app_user -p -h 127.0.0.1 --protocol=TCP employment_oltp < ../db/seed/benchmark_data.sql
mysql -u app_user -p -h 127.0.0.1 --protocol=TCP employment_oltp < ../db/seed/explain_queries.sql
```

Önce/sonra karşılaştırması için ilgili index'i düşürüp `explain_queries.sql` çalıştırılır, sonra migration ile geri eklenir. Migration'lar:
`003_performance_indexes.sql`, `004_job_feed_index.sql`, `005_application_rank_index.sql`.
