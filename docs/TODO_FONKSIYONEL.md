# JoBridge — Fonksiyonel TODO (LLM ve Meet Hariç)

Amaç: Gemini/LLM ve Google Meet işleri hariç, siteyi vaat edilen ürüne yaklaştıracak **tüm fonksiyonel işler**.

## Kapsam dışı (şimdilik)

Bunlar ayrıca ele alınacak; bu listede yok:

- Gemini API / LLM Gateway
- LLM ile CV parse, CV adaptasyonu, semantik/embedding skor
- Aday/işveren LLM chatbotu ve LLM mesaj şablonları
- LLM ile teknik soru üretimi/değerlendirmesi
- Google Meet / Calendar OAuth, otomatik Meet linki

Not: Bu yeteneklerin **LLM'siz çalışan versiyonları** kapsam içinde. Örneğin PDF ön-doldurma kural tabanlı, teknik test soru bankası + deterministik puanlama olacak. LLM sonradan bu parçaları güçlendirecek.

## Mevcut durum

- [x] Auth: bcrypt + JWT, kayıt/giriş/me
- [x] CV CRUD + PDF metin çıkarma + aktif CV
- [x] İlan: kurum içi + Jooble + Lever; canlı arama/filtre
- [x] Kural tabanlı match skoru + başvuru + işveren başvuran listesi
- [x] Veri katmanı: 10 tablo, 5 view, 2 SP, 2 UDF, roller/maskeleme, performans
- [x] SOA asgari: 6 katman, SOAP, gRPC, Node/Vue
- [x] Demo aday/işveren, CV, ilan, başvuru
- [x] UI/UX + mobil

---

## P0 — Ürünü “gerçek uygulama” yapan çekirdek

### 1. Aday profili ve hesap

- [x] **Aday profil ekranı** (tamamlandı: `/profile`, `GET/PATCH /api/profile`)
  - `candidate_profiles`: headline, summary, city_id
  - İletişim/bağlantı: GitHub, LinkedIn, portfolio URL
  - `PATCH /api/profile` + `GET /api/profile`
  - UI: `/profile`
  - Kabul: aday profilini kaydediyor; CV/ilan başvurusunda kullanılıyor.
  - Boyut: M

- [ ] **İşveren şirket profili**
  - `companies`: name, city, website, about
  - İşveren hesabına `company_id` bağlama
  - UI: `/company`
  - Kabul: işveren ilan açarken şirket bilgisi otomatik geliyor.
  - Boyut: M

- [ ] **Hesap ayarları**
  - Ad/e-posta güncelleme
  - Şifre değiştirme (mevcut şifre doğrulamalı)
  - Kabul: kullanıcı kendi hesabını yönetiyor.
  - Boyut: S

### 2. CV modülünü tamamla

- [x] **Eğitim düzenleme** (tamamlandı)
  - Okul, derece, bölüm, başlangıç/bitiş, açıklama
  - `cv.education` JSON'una yaz; formda ekle/kaldır
  - Kabul: CV formunda eğitim eklenip detayda görünüyor.
  - Boyut: S

- [x] **Proje düzenleme** (tamamlandı)
  - Proje adı, açıklama, teknolojiler, URL
  - `cv.projects` JSON'una yaz
  - Kabul: proje ekle/kaldır + detayda görünüm.
  - Boyut: S

- [ ] **CV klonlama / yeniden adlandırma**
  - Aynı CV'den kopya; aktif CV seçimi korunur
  - Kabul: kopya başvuruda seçilebiliyor.
  - Boyut: S

- [x] **CV şablonları (en az 2)** (editoryal/klasik, önizleme)
  - Klasik + modern; PDF/print görünümü
  - Kabul: aynı veri iki şablonda görüntüleniyor.
  - Boyut: M

- [x] **Canlı CV önizleme** (form yanında)
  - Form sağ tarafında/altında anlık önizleme
  - Kabul: alan değişince önizleme güncelleniyor.
  - Boyut: M

- [x] **PDF ön-doldurma (kural tabanlı)** (`/api/cvs/import/preview`)
  - PDF metninden e-posta, telefon, beceri, başlık çıkar
  - Form alanlarını öneri olarak doldur; kullanıcı onaylasın
  - Kabul: yüklenen PDF'den en az e-posta + beceri listesi geliyor.
  - Boyut: M

- [x] **LinkedIn PDF export yükleme** (aynı PDF parser; scraping yok)
  - LinkedIn “Save to PDF” dosyasını yükle
  - Kural tabanlı parse; scraping yok
  - Kabul: LinkedIn PDF'i CV alanlarına ön-dolgu sağlıyor.
  - Boyut: M

- [ ] **CV dosya yönetimi**
  - PDF kaldırma/değiştirme; eski dosya temizliği
  - Kabul: dosya silinince DB referansı ve disk temizleniyor.
  - Boyut: S

- [ ] **CV tamamlanma puanı**
  - Başlık/özet/skill/deneyim/PDF/eğitim ağırlıkları
  - Kabul: CV listesinde % tamamlanma gösteriliyor.
  - Boyut: S

### 3. İlan ve eşleştirme

- [x] **“Bana en uygun ilanlar”** (aktif CV + skor sıralaması)
  - Adayın aktif CV'siyle her ilan için skor hesapla
  - Skora göre sırala/filtrele (`minScore`)
  - Kabul: aday en yüksek skorlu ilanları tek tıkla görüyor.
  - Boyut: M

- [x] **Gap raporu ekranı** (`/jobs/:id/gap`)
  - İlan bazında eksik yetkinlikler + mevcut yetkinlikler
  - Mevcut `missingSkills`/`vw_candidate_gap_report` kullan
  - Kabul: `/jobs/:id/gap` veya detayda ayrı rapor.
  - Boyut: S

- [ ] **İlan filtreleri**
  - Kaynak (internal/Jooble/Lever), şehir, çalışma tipi
  - Server-side filtre; source chip'leri
  - Kabul: filtreler API'de uygulanıyor.
  - Boyut: M

- [ ] **Kaydedilen ilanlar**
  - `saved_jobs` tablosu + bookmark butonu
  - UI: aday panelinde “Kaydedilenler”
  - Kabul: ilan kaydet/kaldır; kullanıcıya özel.
  - Boyut: M

- [ ] **Sunucu tarafı ilan sayfalama**
  - `GET /api/jobs?page=&limit=&q=&city=&source=`
  - Kabul: 40+ ilanda tek sayfa yerine sayfalama.
  - Boyut: S

- [ ] **İlan kapatma/açma akışı**
  - Kapalı ilana başvuru engeli (var), UI'da net durum
  - Kabul: kapalı ilan başvuruya kapalı; işveren yeniden açabiliyor.
  - Boyut: S

### 4. İşveren / başvuru yönetimi

- [x] **Aday özet karnesi** (`/jobs/:jobId/applicants/:applicationId`)
  - CV başlığı, skill eşleşmesi, match bileşenleri, başvuru durumu
  - Tek ekranda güçlü/zayıf yönler
  - Kabul: işveren aday detayında özet görüyor.
  - Boyut: M

- [x] **İşveren notu / puanı** (`employer_note`, `employer_rating`)
  - `application_notes` veya `applications.employer_note`, `employer_rating`
  - Kabul: işveren adaya özel not ve 1–5 puan bırakıyor.
  - Boyut: S

- [x] **Başvuru durum geçmişi** (`application_status_history`)
  - `application_status_history` (from, to, changed_by, changed_at)
  - Kabul: durum değişiklikleri zaman çizelgesinde.
  - Boyut: S

- [ ] **Shortlist filtreleri**
  - Durum, skor aralığı, yetkinlik
  - Kabul: işveren aday havuzunu daraltıyor.
  - Boyut: S

- [ ] **Aday karşılaştırma (opsiyonel)**
  - 2–4 adayı yan yana skor/skill/test ile karşılaştır
  - Kabul: seçili adaylar tek tabloda.
  - Boyut: M

### 5. Teknik test — LLM'siz sürüm

- [x] **Test tabloları** (`question_bank`, `technical_tests`, `test_answers`)
  - `technical_tests`, `test_questions`, `test_answers`, `test_results`
  - Migration + FK
  - Boyut: M

- [x] **Soru bankası** (21 soru)
  - Skill bazlı sorular (Node.js, Vue, MySQL, Docker, gRPC...)
  - En az 5 skill × 5 soru; çoktan seçmeli + kısa cevap
  - Seed script
  - Boyut: M

- [x] **Test üretimi** (ilan yetkinliklerine göre deterministik)
  - İlanın `job_requirements` skill'lerine göre deterministik soru seç
  - 10 soru, süre 20 dk
  - Kabul: her ilan için test oturumu açılıyor.
  - Boyut: M

- [x] **Aday test ekranı** (süreli)
  - Başlat, soru gez, cevap kaydet, süre bitince gönder
  - Kabul: cevaplar DB'de; tekrar gönderim engeli.
  - Boyut: L

- [x] **Puanlama** (deterministik)
  - Çoktan seçmeli tam puan; kısa cevap anahtar kelime/ normalize eşleşme
  - `test_results.score`, `passed`
  - Kabul: sonuç otomatik hesaplanıyor.
  - Boyut: M

- [x] **İşveren doğrulanmış skor**
  - Başvuran listesinde `technical_score` ve “doğrulandı” etiketi
  - Kabul: sıralama match + test puanına göre.
  - Boyut: M

- [x] **Tekrar deneme politikası** (2 deneme)
  - İlan başına max 2 deneme; en iyi skor
  - Kabul: limit UI/DB'de uygulanıyor.
  - Boyut: S

### 6. Mesajlaşma — LLM'siz sürüm

- [x] **`conversations` / `messages` tabloları**
  - Başvuru bazlı conversation; aday + işveren
  - Boyut: M

- [x] **Mesaj API'leri**
  - Listele, gönder, okundu işaretle
  - Kabul: sadece ilgili taraflar erişir.
  - Boyut: M

- [x] **Chat UI**
  - Aday ve işveren panelinde thread; unread badge
  - Kabul: iki tarafta polling ile yenileme.
  - Boyut: L

- [x] **Mesaj bildirimi**
  - Yeni mesaj → notifications
  - (LLM şablonu yok; düz metin)
  - Boyut: S

### 7. Bildirimler

- [x] **`notifications` tablosu**
  - user_id, type, title, body, link, read_at
  - Boyut: S

- [x] **Bildirim üretimi**
  - Başvuru alındı, durum değişti, mesaj, test sonucu
  - Kabul: ilgili kullanıcıya kayıt.
  - Boyut: M

- [x] **Bildirim merkezi**
  - Header'da zil; okundu işaretle; tümünü okundu
  - Kabul: okunmamış sayısı görünüyor.
  - Boyut: M

- [ ] **E-posta bildirimi (opsiyonel)**
  - SMTP/env; başvuru durumu/mülakat
  - Boyut: M

### 8. Analitik

- [x] **Şehir × yetkinlik paneli**
  - `vw_city_skill_demand` görselleştir
  - Kabul: şehir/skill talebi tablo/grafik.
  - Boyut: M

- [x] **Dönüşüm hunisi**
  - `vw_application_funnel`: başvuru → shortlist → mülakat
  - Kabul: işveren panelinde.
  - Boyut: S

- [x] **En çok aranan yetkinlikler**
  - İlan gereksinimlerinden top N
  - Boyut: S

### 9. Admin / moderasyon

- [x] **Admin rolü akışı**
  - Admin kullanıcı oluşturma (`npm run create-admin`)
  - `requireRole('admin')`
  - Boyut: S

- [x] **Admin paneli**
  - Kullanıcı/ilan/başvuru listesi; kapatma/silme
  - Kabul: admin moderasyon yapıyor.
  - Boyut: L

- [x] **Audit log**
  - `audit_log`: actor, action, entity, before/after
  - Kabul: kritik işlemler kayıtlı.
  - Boyut: M

---

## P1 — Kalite, güvenlik, operasyon

- [ ] **API doğrulama/servis hataları**
  - Tüm endpoint'lerde zod; kullanıcıya anlaşılır hata
  - Boyut: S

- [ ] **Auth sertleştirme**
  - Login rate limit
  - E-posta doğrulama
  - Parola sıfırlama
  - Refresh token/oturum yönetimi
  - Boyut: L

- [ ] **Testler**
  - Auth, CV, jobs filtreleri, match, apply, test puanlama
  - `npm test` + smoke script
  - Boyut: L

- [ ] **CI**
  - GitHub Actions: install, build, test
  - Boyut: M

- [ ] **Yedekleme**
  - `mysqldump` + restore script
  - Demo seed/restore
  - Boyut: S

- [ ] **Tek komut demo**
  - MySQL + API + Vite başlatma scripti
  - Boyut: S

- [ ] **Kaynak limit/hata UI**
  - Jooble 429, Lever board hatası, cache durumu
  - Boyut: S

- [ ] **Erişilebilirlik**
  - Klavye, `aria-current`, form hata özetleri, kontrast
  - Boyut: M

---

## P2 — Ürün genişletme

- [ ] **Kaynak adapter'ları**
  - Greenhouse / Workable / Ashby
  - Kariyer.net/LinkedIn sadece partner API
  - Boyut: M/L

- [ ] **İş ilanı taslak/arşiv**
  - Taslak, arşiv, kopyalama
  - Boyut: S

- [ ] **Aday ilan alarmı**
  - Kayıtlı arama + bildirim
  - Boyut: M

- [ ] **CV PDF dışa aktarma**
  - Şablonlu PDF indirme
  - Boyut: M

- [ ] **Şirket sayfası**
  - İşverenin açık ilanları + şirket bilgisi
  - Boyut: M

---

## Önerilen uygulama sırası

1. **CV eğitim/proje + profil ekranı** (en görünür eksik)
2. **PDF/LinkedIn kural tabanlı ön-doldurma + şablon/önizleme**
3. **En yüksek skorlu ilanlar + gap raporu**
4. **İşveren aday karnesi + not/geçmiş**
5. **Teknik test (soru bankası + deterministik puanlama)**
6. **Mesajlaşma + bildirimler**
7. **Analitik + admin**
8. **Test/CI/yedekleme**
9. **Sunum/Trello/demo provası** (fonksiyonlar bitince)

## Bağımlılıklar

- LLM/LLM test üretimi/chatbot/CV adaptasyonu: **Gemini key** sonrası.
- Google Meet: **arkadaşın issue #1** kapsamı.
- Kariyer.net/LinkedIn: resmî partner API olmadan yok; scraping yok.
- Teknik test LLM'siz başlar; LLM gelince soru üretimi/değerlendirme güçlenir.
