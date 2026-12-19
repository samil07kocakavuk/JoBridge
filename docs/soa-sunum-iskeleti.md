# SOA Sunum İskeleti

Ders: YZM 3219 Servis Odaklı Mimari  
Proje: Akıllı İstihdam Platformu  
Not: Proje ağırlığı **%20**; slayttaki takvimde final proje sunumları **21.12.2026 / 28.12.2026** görünüyor. Tarihi hocadan teyit et.

Amaç: 5 resmi isteri ve 6 katmanlı SOA tasarımını kanıtlarıyla göstermek. Kanıt matrisi: `docs/SOA-ISTER-KANIT.md`. DB dersi detayları (MySQL şeması, SP/view/UDF) bu deck'e girmez; ayrı DB deck'inde kalır.

## Slayt akışı

| # | Slayt | İçerik | Kanıt |
|---|---|---|---|
| 1 | Başlık | Proje adı, ekip, ders, tarih | — |
| 2 | Problem | CV'de yetkinliğin görünmemesi, manuel ön eleme, doğrulama eksikliği | 3 kısa madde |
| 3 | Özgün değer | Jooble canlı ilan, CV ↔ ilan eşleştirme, teknik doğrulama, servis kompozisyonu | Akış diyagramı |
| 4 | İster eşlemesi | 5 resmi ister → çözüm → durum | Tablo (aşağıda) |
| 5 | 6 katmanlı SOA | Slayttaki katman isimleriyle mimari diyagram | `docs/soa-mimari.md` |
| 6 | Katman 1–2 | Domain + iş süreçleri (CV, ilan, başvuru, test, mülakat) | Süreç akışı |
| 7 | Katman 3 | Servis envanteri: CV, Job, Matching, Test, Chat, Interview | Servis tablosu |
| 8 | Katman 4 | JWT, SOAP, gRPC, Jooble adapter, health/log, Vue | Bileşen tablosu |
| 9 | Katman 5–6 | Node/Vue, SQL, LLM adapter; MySQL/Jooble/Meet | Diyagram |
| 10 | SOAP | WSDL, `GetCvSummary`/`ValidateCv`, gerçek istek/yanıt | `docs/cv-protocols.png` + WSDL |
| 11 | gRPC | `.proto`, `AnalyzeCv`, çağrı sonucu | `docs/cv-protocols.png` + proto |
| 12 | Node/Vue API | REST endpoint'leri + ekranlar | `docs/cv-list.png`, `docs/jobs-list.png` |
| 13 | Hazır API | Jooble canlı arama; güncel `totalCount` ve içe aktarma sonucu | `docs/jobs-jooble-live.png`, `docs/jooble-live.json` |
| 14 | Demo | Uçtan uca akış | Canlı demo / ekran kaydı |
| 15 | Durum & yol haritası | Tamamlanan / planlanan | Tablo |
| 16 | Kapanış | Referanslar, Q&A, repo/Trello linki | Linkler |

## Slayt 4 — İster eşlemesi

| Resmi ister | Çözüm | Durum |
|---|---|---|
| 6 katmanlı SOA tasarımı | `docs/soa-mimari.md` + mimari diyagram | Doküman hazır; deck'e taşınacak |
| SOAP iletişim | `CvService` WSDL: `GetCvSummary`, `ValidateCv` | Çalışıyor |
| gRPC iletişim | `CvAnalysisService/AnalyzeCv` | Çalışıyor |
| Node.js/Vue.js API | Node/Express REST + Vue 3 | Çalışıyor |
| En az bir hazır API | Jooble REST (canlı) | Çalışıyor |

## Slayt 5 — 6 katman

Slayttaki isimlerle:

1. Business domain
2. Business process
3. Business service
4. Infrastructure services
   - Technical utility
   - Access services
   - Management & monitoring
   - Interaction services
5. Component realization
6. Operational systems

Her katmanın projedeki karşılığı `docs/soa-mimari.md` içinde.

## Slayt 10 — SOAP kanıtı

Gösterilecekler:

1. WSDL endpoint: `http://127.0.0.1:8081/cv?wsdl`
2. `GetCvSummary` isteği/yanıtı (SOAP envelope).
3. `ValidateCv` sonucu: `completenessScore`.
4. UI'da "SOAP özet" butonu ve JSON sonucu.

Konuşma notu: "SOAP doküman/literal kullandık; WSDL servis sözleşmesini tanımlıyor. Node client WSDL'i okuyup çağırıyor; XML envelope gerçek ağ üzerinden gidiyor."

## Slayt 11 — gRPC kanıtı

Gösterilecekler:

1. `server/src/grpc/cv.proto`
2. `cv.CvAnalysisService/AnalyzeCv`
3. Çağrı sonucu: `skills_count`, `experience_count`, `has_pdf`, `completeness_score`.
4. UI'da "gRPC analiz" butonu.

Konuşma notu: "gRPC binary protokol; proto sözleşmesi var. Aynı CV analizini REST/SOAP/gRPC üzerinden sunabildiğimizi gösteriyoruz."

## Slayt 12 — Node/Vue API

Gösterilecekler:

- `/api/auth/register` · `/api/auth/login` (bcrypt + JWT)
- `/api/cvs` CRUD + PDF upload
- `/api/jobs` + `/api/jobs/jooble/import`
- Vue ekranları: login, CV listesi/formu/detayı, ilan listesi/formu/detayı.

## Slayt 13 — Hazır API

- Jooble REST; key `.env`'de (repoda yok).
- Canlı arama sırasında güncel `totalCount` ve ilk sonuçlar gösterilir; import sayısı o günkü sonuçtan okunur.
- Ekran: `docs/jobs-jooble-live.png` (tarihsel kanıt; sunum öncesi taze ekran alın).
- Kaynak linki gösterilir; scraping yok.

## Demo senaryosu (7 adım)

1. Demo aday hesabıyla giriş (`docs/DEMO.local.md`, repoda değil).
2. CV oluştur / PDF yükle.
3. CV detayda SOAP özet + gRPC analiz.
4. İlanlar sayfası; Jooble'dan ilan çek.
5. İşveren girişi; yeni ilan oluştur.
6. İlan detayı; Jooble ilanı düzenlenemez notu.
7. Kapanış: 5 ister + 6 katman + kanıtlar.

## Sunum öncesi checklist

- [x] Deck PPT'e dönüştürüldü; 16 slayt (`docs/SOA-Sunum.pptx`).
- [x] 6 katman diyagramı tek slaytta okunuyor.
- [x] SOAP WSDL + gerçek envelope (`docs/protocol-evidence.md`).
- [x] gRPC proto + çağrı sonucu (`docs/protocol-evidence.md`).
- [x] REST OpenAPI (`docs/openapi.yaml`).
- [x] Jooble canlı ekran görüntüsü.
- [ ] Repo + Trello linki slaytta görünür (placeholder doldurulacak).
- [x] MySQL adapter + şema çalışıyor (`docs/mysql-setup.md`).
- [ ] Demo öncesi API/web/SOAP/gRPC ayakta; MySQL başlatıldı.
- [ ] Yedek: ekran kaydı + `docs/` görselleri.
- [ ] Sunum tarihi teyit edildi (21/28.12).

## Riskler / açık sorular

1. **UDDI/BPEL:** Slaytlar anlatıyor; proje isterlerinde açıkça yok. Registry JSON + "orkestrasyon Node'da" açıklaması yeterli mi? Hocaya sor.
2. **Fiziksel servis ayrımı:** SOAP/gRPC aynı Node process, ayrı portlar. Katmanlar mantıksal; hoca fiziksel ayrım beklerse ayrı süreçlere çıkarılacak.
3. **MySQL adapter:** Çalışıyor; demo öncesi `scripts\start-mysql.bat` ile başlatılmalı.
4. **Sunum placeholder'ları:** Ekip isimleri, GitHub/Trello linkleri doldurulmalı.
5. **Süre:** Sunum tarihlerini hocadan teyit et; deck son haftaya bırakılmamalı.
