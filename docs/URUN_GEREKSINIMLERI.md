# JoBridge — Ürün İsterleri vs Mevcut Durum

Kaynaklar yeniden okundu:

- `Veritabanı/Veritabanı.txt` — DB dersi RDBS track isterleri
- `soa/DOC-20261012-WA0002(3)(1).pdf` — SOA proje önerisi ve vaat edilen ürün
- `PROJE_PLANI.md` — ekip kapsam kararları
- Mevcut kod (`server/src`, `web/src`, `db/migrations`)

## 1. Kısa hüküm

- **DB dersi isterleri:** çekirdek olarak tamam. 10 tablo, 5 view, 2 SP, 2 UDF, constraint'ler, performans, roller/maskeleme, front-end var.
- **SOA dersi asgari isterleri:** tamam. 6 katman dokümanı, SOAP, gRPC, Node/Vue API, Jooble/Lever hazır API.
- **SOA önerisinde vaat edilen ürün:** **tamam değil.** Şu an çalışan şey bir MVP: hesap, CV (temel), ilan, kural tabanlı skor, başvuru, işveren başvuran listesi.
- Eksik olan ana parçalar: **LLM CV parse/adaptasyon, semantik skor, teknik test, chatbot/mesajlaşma, Meet entegrasyonu, bildirim, aday profil ekranı, CV eğitim/proje düzenleme, yüksek skor filtreleme.**

## 2. Vaat edilen ürün → mevcut durum

| # | Önerideki vaat | Mevcut | Eksik / yapılacak |
|---|---|---|---|
| 1 | Manuel CV formu | Var | Deneyim düzenleniyor; **eğitim ve projeler formda düzenlenemiyor**, sadece yükleniyor |
| 2 | PDF CV içe aktarma | Var (metin çıkarma) | Metin `rawText`'e yazılıyor; deneyim/eğitim/skill'e **yapılandırılmış parse yok** |
| 3 | LinkedIn export içe aktarma | **Yok** | LinkedIn PDF export'u yükleyip parse etme (scraping değil) |
| 4 | LLM ile CV biçimlendirme | **Yok** | Gemini ile standart şemaya çevirme + guardrail |
| 5 | Canlı CV önizleme | Kısmi (detay ekranı) | Form yanında canlı önizleme yok |
| 6 | Birden fazla CV şablonu | **Yok** | En az 2 şablon + seçim |
| 7 | CV'yi ilana adapte etme | **Yok** | “CV'mi bu ilana uyarla”, yalnızca gerçek deneyimden üretim, guardrail |
| 8 | Eksik yetkinlik raporu | Kısmi | Job detail'de matched/missing skill var; **ayrı gap raporu + öneri** yok |
| 9 | Jooble canlı ilanlar | Var | Jooble + Lever; canlı arama, keyword/city filtre |
| 10 | Dinamik uyum skoru | Var ama **kural tabanlı** | Skill %60 + metin Jaccard %25 + deneyim %15; **semantik/embedding değil** |
| 11 | En yüksek skorlu ilanlar filtresi | **Yok** | Adayın başvurabileceği ilanları skora göre sıralama/filtre |
| 12 | İşveren ilan açma | Var | Kurum içi ilan CRUD |
| 13 | Başvuranları skora göre sıralama | Var | Sadece matchScore; **teknik test puanı yok** |
| 14 | Aday özet karnesi | Kısmi | Skill/components var; **teknik test cevapları, güçlü/zayıf yön özeti** yok |
| 15 | Aday kariyer chatbotu | **Yok** | CV + hedef ilan bağlamlı sohbet |
| 16 | İşveren/İK analiz chatbotu | **Yok** | “gRPC bilen ilk 3 aday” gibi doğal dil sorgusu |
| 17 | Otonom teknik test | **Yok** | Test tabloları, soru üretimi, cevap ekranı, puanlama |
| 18 | Doğrulanmış teknik skor | **Yok** | Test sonucu başvuru/işveren ekranına işlenecek |
| 19 | LLM destekli mesajlaşma | **Yok** | conversations/messages + UI |
| 20 | Otomatik Google Meet | **Yok** (issue #1) | Toplantı oluşturma + mülakat akışına bağlama |
| 21 | Bildirimler | **Yok** | Başvuru/durum/mülakat bildirimleri |
| 22 | Şehir yetkinlik analitiği | View var | `vw_city_skill_demand` DB'de; **UI analitik ekranı yok** |
| 23 | Admin/yönetim | **Yok** | Admin rolü DB'de var; kayıt/UI/panel yok |
| 24 | Aday profil ekranı | **Yok** | `candidate_profiles` var; kullanıcı düzenleyemiyor |
| 25 | İşveren şirket profili | **Yok** | `companies` var; UI yok |
| 26 | Semantik eşleştirme | **Yok** | LLM/embedding tabanlı skor veya hibrit skor |
| 27 | LinkedIn/Kariyer.net verisi | Yok | Resmî API/partner gerekir; scraping yapılmayacak |
| 28 | PostgreSQL (öneride) | MySQL | DB dersi RDBS track'i için bilinçli sapma; dokümante |

## 3. Veri modeli eksikleri

Mevcut 10 tablo: `users`, `candidate_profiles`, `cities`, `companies`, `skills`, `candidate_skills`, `cvs`, `job_postings`, `job_requirements`, `applications`.

Önerideki ürün için gereken ama **henüz migration'ı olmayan** tablolar:

- `technical_tests`, `test_questions`, `test_answers`, `test_results`
- `interviews` (`meet_link`, `calendar_event_id`, `start_at`, `end_at`, `status`)
- `conversations`, `messages`
- `llm_interactions` (prompt/response, token, latency, model, hata)
- `notifications`
- `audit_log`
- `match_scores` (opsiyonel; şu an `applications` içinde snapshot var)
- `job_alerts` (opsiyonel)

Ek alan ihtiyaçları:

- `cvs.parsed_json` doldurulacak (şu an boş kalıyor).
- `cvs.template` / `cv_templates`.
- `applications.technical_score`, `verified_at`.
- `job_postings.requirements` sosyal/teknik ayrımı (şu an yalnız skill + weight).
- `candidate_profiles.linkedin_url`, `github_url`, `portfolio_url`.

## 4. API/servis eksikleri

Mevcut: auth, CV CRUD + PDF metni, jobs (internal/Jooble/Lever), match, applications, SOAP CV summary/validate, gRPC CV analysis.

Eksik servisler:

- `POST /api/cvs/:id/parse` — PDF/LinkedIn metni → yapılandırılmış CV
- `POST /api/cvs/:id/adapt` — ilana özel CV revizyonu + guardrail
- `GET /api/cvs/:id/gap?jobId=` — detaylı gap raporu
- `GET /api/jobs/recommended` — skora göre sıralı ilanlar
- `POST /api/jobs/:id/technical-test` — test oturumu başlat
- `POST /api/tests/:id/answers`, `POST /api/tests/:id/evaluate`
- `GET /api/employer/candidates?q=` — doğal dil/DSL aday arama
- `POST /api/conversations`, `GET/POST /api/conversations/:id/messages`
- `POST /api/meet/create` + OAuth (issue #1)
- `GET /api/notifications`, `POST /api/notifications/:id/read`
- `GET /api/analytics/city-skills` (view'ı UI'a bağla)
- Admin: kullanıcı/ilan moderasyonu

## 5. UI eksikleri

- Aday profil/ayarlar ekranı.
- CV formunda eğitim/projeler; canlı önizleme; şablon seçimi.
- CV parse sonrası “alanları kontrol et” ekranı.
- “CV'yi ilana uyarla” ve gap raporu ekranı.
- “Bana en uygun ilanlar” skor sıralı liste/filtre.
- Teknik test ekranı (aday) + sonuç ekranı (işveren).
- Aday özet karnesi (test cevapları, güçlü/zayıf).
- Chat/mesajlaşma ekranı (aday + işveren).
- Meet bağlantısı ve mülakat kartı.
- Bildirim merkezi.
- Analitik (şehir × yetkinlik) ekranı.
- Admin paneli (opsiyonel).
- Kaynak/limit hata durumları, iskelet yükleme.

## 6. AI/LLM gereksinimleri

Şu an `.env` içinde `GEMINI_API_KEY` boş. Bu nedenle aşağıdakiler **kodlanabilir ama uçtan uca test edilemez**:

- CV parse (PDF/LinkedIn export)
- CV adaptasyonu + guardrail
- Semantik skor/embedding
- Chatbot (aday/işveren)
- Teknik soru üretimi ve cevap değerlendirme
- Mesaj şablonu üretimi

Öneri:

1. LLM Gateway modülü: `generateJson`, `embed`, `evaluate`, timeout/retry, `llm_interactions` log.
2. Guardrail: yalnızca CV'deki gerçek deneyimler; uydurma şirket/tarih/teknoloji yok; JSON schema validation.
3. Kural tabanlı skor korunur; LLM skoru ayrı `modelVersion` ile hibrit.
4. Anahtar yokken özellik “yapılandırılmadı” döner; mevcut akış bozulmaz.

## 7. Öncelik sırası (fonksiyonel)

### M1 — CV ve profil bütünlüğü (LLM'siz yapılabilir)

1. CV formuna eğitim/projeler ekle; şu an yalnız deneyim düzenleniyor.
2. Aday profil ekranı (`candidate_profiles`: headline, summary, city, linkler).
3. PDF yükleme sonrası basit kural tabanlı ön-doldurma (başlık, e-posta, telefon, beceriler).
4. CV canlı önizleme + en az 2 şablon.
5. LinkedIn PDF export yükleme (scraping yok; PDF parse).
6. “En yüksek skorlu ilanlar” filtresi.
7. Gap raporu ekranı (mevcut matched/missing verisinden).

### M2 — LLM CV ve eşleştirme

8. Gemini gateway + `llm_interactions`.
9. PDF/LinkedIn metni → yapılandırılmış `parsed_json`.
10. Semantik/embedding skor; mevcut kural skoruyla hibrit.
11. CV adaptasyonu + guardrail + kullanıcı onayı.
12. Aday kariyer chatbotu (CV + ilan bağlamı).

### M3 — Teknik doğrulama

13. Test tabloları + migration.
14. LLM soru üretimi (CV + ilan kesişimi).
15. Aday test ekranı + süre/cevap kaydı.
16. LLM değerlendirme + doğrulanmış skor.
17. İşveren aday karnesi/test sonucu.
18. Başvuran sıralamasına test puanı ekleme.

### M4 — İletişim ve Meet

19. `conversations/messages` + aday/işveren chat UI.
20. LLM mesaj şablonu.
21. Google Meet issue #1 (başka arkadaş).
22. `interviews` tablosu; mülakat durumunda Meet linki.
23. Bildirimler (uygulama içi; e-posta opsiyonel).

### M5 — Analitik / yönetim

24. Şehir × yetkinlik analitik UI.
25. Admin paneli (kullanıcı/ilan moderasyonu).
26. Audit log.

### M6 — Sertleştirme

27. Auth: rate limit, e-posta doğrulama, parola sıfırlama.
28. Test/CI + smoke; yedekleme.
29. Kaynak hata/limit UI.

## 8. Şu an ne yapılmalı?

Sıradaki **kod** işi M1.1–M1.2:

1. CV formuna eğitim/projeler ekle.
2. Aday profil ekranı + API.
3. PDF sonrası ön-doldurma.
4. “En yüksek skorlu ilanlar” filtresi.
5. Gap raporu ekranı.

Bunlar LLM anahtarı gerektirmez ve siteyi gerçekten “CV yönetimi olan ürün” seviyesine çıkarır. LLM/teknik test/Meet sonraki faz.

## 9. Teslim için ayrı kalanlar

Fonksiyonel işlerden bağımsız, en sonda:

- Trello + repo linkleri
- Demo provası / yedek video
- Sunum eklenti isimleri/tarih
- Rubrik kanıt eşlemesi

Bu liste `docs/YAPILACAKLAR.md` içinde ayrıca duruyor.
