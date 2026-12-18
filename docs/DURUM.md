# JoBridge — Güncel Durum

Son güncelleme: 2026-12-15

Bu doküman tek güncel durum özetidir. Güncel kodla çelişen eski plan/TODO dosyaları kaldırıldı.

## Kaynaklar

- `Veritabanı/Veritabanı.txt` — veri katmanı isterleri
- `soa/DOC-20261012-WA0002(3)(1).pdf` — SOA proje önerisi
- `PROJE_PLANI.md` — birleşik proje kararları
- `README.md` — kurulum, API ve özellik özeti

## Tamamlananlar

| Alan | Durum |
|---|---|
| MySQL şeması | 23 migration; tablo, FK/UNIQUE/CHECK, index |
| DB ders isterleri | 5 view, 2 stored procedure, 2 UDF, roller + maskeleme |
| Performans | SQL-side filtre, composite/descending index, `EXPLAIN ANALYZE` kanıtı |
| Auth | bcrypt cost 12, JWT, e-posta doğrulama, hesap kapatma |
| CV | CRUD, PDF/DOCX/TXT parse, canlı önizleme, 2 şablon, ilana özel AI adaptasyon |
| İlan | Kurum içi CRUD, Jooble REST, Lever public board |
| Eşleştirme | Kural tabanlı skor, gap raporu, önerilen ilanlar |
| Başvuru | Skor snapshot, durum geçmişi, işveren notu/puanı, shortlist |
| Teknik test | Deterministik + LLM soru üretimi, cevap kaydı, işveren karne/denemeler |
| Mesajlaşma | Başvuruya bağlı konuşma, okundu, SSE bildirim |
| Bildirim | Uygulama içi bildirim merkezi |
| Google Meet | İşveren bazlı OAuth, Calendar etkinliği + Meet linki; aday katılımı işveren onayına bağlı |
| AI asistan | Çok adımlı plan, tool registry, onay, kalıcı plan, idempotent çalıştırma |
| Analitik | Şehir × yetkinlik, dönüşüm hunisi |
| Admin | Kullanıcı/ilan/başvuru moderasyonu, audit log |
| Şirket profili | İşveren işyeri açıklaması/sektör/web sitesi; adaylar için işyeri sayfası |
| Frontend | Vue 3, responsive, klavye odağı, Element Plus component auto-import |
| Test/lint | `server npm run check` (14 test), `web npm run check` |

## AI asistan davranışı

- Mesaj önce LLM planlayıcıya gider; regex niyet yönlendirici yoktur.
- Salt-okunur araçlar hemen çalışır.
- Mülakat, mesaj, ilan oluşturma, başvuru durumu gibi yan etkili araçlar onaydan sonra çalışır.
- Plan `ai_plans` tablosunda 15 dakika tutulur; aynı plan tekrar çalıştırılırsa önceki sonuç döner.
- Plan adımları seçilebilir; mesaj metni ve mülakat zamanı onaydan önce düzenlenebilir.
- Google Meet bağlı değilse mülakat durumu kaydedilir, Meet linki oluşturulmaz ve bağlanma linki gösterilir.

## Bilinçli kapsam dışı

- LinkedIn/Kariyer.net HTML scraping (partner API/izin gerekir)
- MsSQL/SSAS/SSIS/OLAP track'i (RDBS MySQL track'i seçildi)
- Tam UDDI/BPEL sunucusu (statik registry + Node orkestrasyonu)
- Semantik/embedding eşleştirme (kural tabanlı skor kullanılıyor)
- Mülakatı Google Calendar üzerinden yeniden planlama/iptal (mevcut entegrasyon oluşturma odaklı)
- Takvim uygun saat önerisi (freebusy kapsamı)

## Kalan işler

1. Demo öncesi Google hesabı OAuth bağlantısını işverenle bir kez yapmak.
2. Sunumlarda repo/Trello linklerini ve ekip bilgilerini güncellemek.
3. Sunum tarihlerini hocadan teyit etmek.
4. İstenirse ekran kaydı/yedek demo videosu almak.

Bunlar dışında hoca isterlerinde açık kalan bir geliştirme yoktur.

## Doğrulama komutları

```bash
cd server && npm run check
cd web && npm run check
```

Detaylı API: `docs/openapi.yaml`. Kurulum: `docs/SETUP.md`. DB şeması: `docs/db-schema.md`.
