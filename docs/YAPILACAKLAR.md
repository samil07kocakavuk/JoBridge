# Yapılacaklar — Proje Kalanı

> Fonksiyonel ürün eksikleri: `docs/URUN_GEREKSINIMLERI.md`. LLM/Meet hariç uygulama TODO: `docs/TODO_FONKSIYONEL.md`.

Son güncelleme: 2026-11-30  
Durum: DB çekirdeği + SOA isterleri + auth + UI + Jooble/Lever tamam. Aşağıdaki liste teslim ve ürünü bitirme sırasına göre.

## Şu an hazır

- [x] MySQL şeması: 10 tablo, PK/FK/UNIQUE/CHECK/NOT NULL/DEFAULT, cascade stratejileri
- [x] 3NF çekirdek + gerekçeli JSON alanları
- [x] 5 view, 2 stored procedure, 2 UDF
- [x] Roller + view maskeleme (`role_candidate`, `role_employer`, `role_bi`)
- [x] Seed + `EXPLAIN ANALYZE` önce/sonra performans kanıtı
- [x] 550 benchmark ilanı `is_demo=1`; kullanıcı feed'inde görünmüyor
- [x] Gerçek hesaplar: bcrypt cost 12, JWT 7 gün, kayıt/giriş/me
- [x] Vue UI/UX yenilendi; aday/işveren ekranları, mobil menü
- [x] Jooble canlı arama + keyword/city birlikte filtre + `software` fallback
- [x] Lever kaynağı: Trendyol, Peak Games, DreamGames (75 tarandı / 15 software-İstanbul aktarıldı)
- [x] Görünür feed: 40 gerçek ilan (20 Jooble + 4 Manisa + 15 Lever + 1 kurum içi)
- [x] SOAP `GetCvSummary`/`ValidateCv`, gRPC `AnalyzeCv`, WSDL/proto, REST OpenAPI
- [x] DB sunumu `docs/DB-Sunum.pptx` + PDF
- [x] SOA sunumu `docs/SOA-Sunum.pptx`
- [x] Auth/Jooble/kaynak dokümanları: `docs/auth.md`, `docs/jooble-api.md`, `docs/sources.md`

## P0 — Teslim/demo için zorunlu

### 1. Git + GitHub + Trello
- [x] `git init` + GitHub repo: https://github.com/samil07kocakavuk/JoBridge
- [x] `.env`, `.mysql/`, `uploads/`, `dist/`, `node_modules/`, ders PDF'leri dışarıda.
- [x] Collaborator davetleri: @AhmetCanYildiz, @emirersoyy, @EnginKilic16, @yaniych (kabul bekliyor).
- [ ] Trello/board oluştur; kolonlar: Yapılacak / Devam / Bitti / Sunum.
- [ ] İki sunuma da **görünür repo + Trello linki** koy.
- Kabul: Temiz clone'da `npm install`, migration, seed ve uygulama ayağa kalkıyor; linkler sunumlarda var.

### 2. Demo hesapları ve senaryo
- [x] Aday demo hesabı + CV + başvuru (`docs/DEMO.local.md`, git dışı).
- [x] İşveren demo hesabı + kendi ilanı + başvuran.
- [x] Şifreler repoya yazılmadı; `docs/DEMO.local.md` ignored.
- [ ] Demo öncesi temiz kurulum/seed adımlarını bir kez daha prova et.
- Kabul: Sıfır tarayıcı oturumundan aday girişi → CV → ilan → başvuru; işveren girişi → başvuran → kısa liste.

### 3. Uçtan uca prova + yedek
- [ ] Aday: kayıt → CV → PDF → Jooble/Lever araması → başvuru.
- [ ] İşveren: ilan → başvuranlar → durum değiştir.
- [ ] SOAP ve gRPC butonlarını çalıştır; sonuçları göster.
- [ ] Ekran kaydı al; internet/Jooble limiti için yedek video.
- Kabul: 7 adımlı demo kesintisiz; her adımın yedek ekran görüntüsü var.

### 4. Sunumları finalle
- [ ] `docs/DB-Sunum.pptx`: ekip adları, danışman, tarih; varsa ders şablonu zorunluluğunu kontrol et.
- [ ] `docs/SOA-Sunum.pptx`: `Ekip: [İsimler]` placeholder'ını kaldır; repo/Trello linki; güncel ekran görüntüleri.
- [ ] İki deck'te aynı repo/demo linkleri.
- [ ] PDF çıktılarını yenile.
- Kabul: Sunumlarda placeholder yok; tarihler teyitli; linkler tıklanabilir.

### 5. Teslim rubriği kontrolü
- [ ] DB: 6+ varlık, normalizasyon, 5 constraint/3 tür, 5 view, 2 SP, 2 UDF, yetki/maskeleme, performans, front-end.
- [ ] SOA: 6 katman, SOAP, gRPC, Node/Vue API, en az 1 hazır API.
- [ ] Ders tarihlerini teyit et (SOA 21/28.12.2026, DB 30.12.2026 görünüyor).
- Kabul: Her rubrik maddesi için dosya/ekran/SQL kanıtı eşlendi.

## P1 — Ürünü tamamlama

### 6. LLM CV parse + gap analizi
- [ ] `GEMINI_API_KEY` al; `.env`'e koy.
- [ ] `rawText` → yapılandırılmış `parsed_json` (deneyim/eğitim/skill).
- [ ] CV ↔ ilan gap raporunu LLM ile zenginleştir; kural tabanlı skor korunur.
- [ ] API key yokken mevcut kural tabanlı akış çalışmaya devam etmeli.
- Kabul: PDF yüklenen CV'de parse edilmiş alanlar ve gap metni görünüyor; anahtar yokken fallback.

### 7. LLM kariyer asistanı
- [ ] Sohbet endpoint'i + `conversations/messages` tabloları veya JSON log.
- [ ] CV/ilan bağlamı; prompt/response, token, süre kaydı.
- [ ] UI'da aday asistanı.
- Kabul: Aday CV'si hakkında soru sorup yanıt alıyor; kayıt DB'de.

### 8. Teknik test / doğrulama
- [ ] `technical_tests`, `test_questions`, `test_answers`, `test_results` migration.
- [ ] LLM ile ilan+CV'ye özel soru üret; aday cevaplasın.
- [ ] Otomatik puan; işveren “doğrulanmış yetenek” görsün.
- Kabul: Başvuru sonrası test oturumu; skor başvuru detayında.

### 9. Google Calendar/Meet
- İlk aşama issue: https://github.com/samil07kocakavuk/JoBridge/issues/1
- [ ] Google Cloud OAuth client; `GOOGLE_CLIENT_ID/SECRET`. İlk aşama issue: #1
- [ ] Mülakat durumuna geçince etkinlik + Meet linki oluştur.
- [ ] `interviews.meet_link`, `calendar_event_id` sakla; UI'da göster.
- Kabul: İşveren “Mülakat” yapınca gerçek Meet linki; adayda görünür.

### 10. Bildirim / audit (opsiyonel)
- [ ] Başvuru, durum değişikliği, mülakat için `notifications`.
- [ ] Kritik işlemler için `audit_log`.
- Kabul: En az 2 olay kaydı; kullanıcıya görünür bildirim.

### 11. Hesap ayarları
- [ ] Profil adı/e-posta güncelleme.
- [ ] Şifre değiştirme (mevcut şifre doğrulamalı).
- [ ] İşveren şirket bilgisi.
- Kabul: Kullanıcı kendi hesabını yönetiyor.

## P2 — Sertleştirme / iyileştirme

### 12. Auth sertleştirme
- [ ] Login rate limiting / hesap kilidi.
- [ ] E-posta doğrulama.
- [ ] Parola sıfırlama.
- [ ] Refresh token veya kısa access + yenileme.
- Not: Şu an bcrypt + JWT var; bunlar `docs/auth.md` sınırlarında yazılı.

### 13. Test + CI
- [ ] `scripts/smoke.mjs`: health, auth, CV, jobs, apply, applicant, SOAP/gRPC.
- [ ] Auth ve Jooble/Lever filtreleri için birim testi.
- [ ] GitHub Actions: `npm ci`, build, smoke (MySQL service).
- Kabul: Tek komutla smoke; PR'da yeşil.

### 14. Kaynak genişletme
- [ ] Greenhouse/Workable/Ashby public board adapter'ları.
- [ ] Kariyer.net/LinkedIn: **scraping yok**; partner API/izin gelirse adapter.
- [ ] Kaynak bazlı hata gösterimi ve limit sayacı.
- Kabul: Yeni kaynak `source` CHECK + UI badge + `docs/sources.md` ile ekleniyor.

### 15. API / ölçek
- [ ] `/api/jobs` için server-side pagination (`page`, `limit`) ve toplam sayı.
- [ ] Arama için FULLTEXT index veya ayrı arama katmanı.
- [ ] `is_demo` / kaynak filtreleri.
- Not: Şu an 40 gerçek ilan dönüyor; seed gizli.

### 16. Yedekleme / operasyon
- [ ] `mysqldump` + restore script (`scripts/backup-db.*`).
- [ ] Demo başlatma scripti: MySQL + API + Vite tek komut.
- [ ] `.env` örneği ve eksik anahtar kontrolü.
- Kabul: Yeni makinede 10 dakikada kurulum; yedekten dönüş testi.

### 17. UI/erişilebilirlik
- [ ] Kaynak filtreleri (Jooble/Lever/kurum içi) ve boş/limit durumları.
- [ ] Klavye erişimi, `aria-current`, form hata özetleri.
- [ ] Yükleniyor/hata durumlarında tutarlı skeleton ve retry.
- Not: Temel responsive ve odak durumları var.

## Yapılmayacaklar (bilinçli)

- LinkedIn/Kariyer.net HTML scraping.
- Ham şifre saklama; bcrypt dışına çıkmama.
- `.env`, API key, `.mysql/` verisini repoya koyma.
- Benchmark seed ilanlarını kullanıcı feed'ine geri açma.
- LLM/Meet/test tamamlanmadan “tamamlandı” demek.

## Önerilen sıra

1. **Git + GitHub + Trello** (P0.1)
2. **Demo hesapları + prova + yedek video** (P0.2–3)
3. **Sunum/rubrik finali** (P0.4–5)
4. LLM parse/gap (P1.6)
5. Teknik test (P1.8)
6. Meet (P1.9)
7. Test/CI + auth sertleştirme (P2.12–13)
