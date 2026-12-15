# AI Orkestratör Tasarımı

## Amaç

Masa asistanını regex tabanlı tek niyet yönlendiricisinden, kullanıcı mesajını önce planlayan ve birden fazla sunucu aracını sırayla çalıştırabilen bir orkestratöre dönüştürmek. Örnek: “Yarın 14:00 için mülakat planla ve katılımın zorunlu olduğunu mesajla gönder” tek onayla mülakatı kurmalı, konuşmayı açmalı ve mesajı göndermelidir.

## Kapsam

- Mesaj → LLM planlayıcı → doğrulama → okuma araçları / onaylı yan etkili araçlar → sonuç.
- Araç kayıt defteri: ad, açıklama, rol, parametre özeti, yan etki, şema ve sunucu işleyicisi.
- Çok adımlı plan ve tek onay.
- Bağlam: sayfa rotası, ilan, CV, başvuru, konuşma ve son sohbet geçmişi.
- Sohbet arayüzünde plan kartı, adım listesi, onayla/düzenle/iptal ve sonuç gösterimi.

## Kapsam Dışı

- Serbest SQL/HTTP aracı.
- Kullanıcı onayı olmadan mesaj, mülakat, ilan yayınlama veya başvuru durumu değiştirme.
- Çoklu sunucu ölçeğinde dağıtık plan saklama. Plan istemciye döner; her adım sunucuda yeniden doğrulanır.
- AI’ın kendi kendine sınırsız araç döngüsü çalıştırması.

## Kararlar

### 1. Planlayıcı ve araçlar ayrı

`planner.js` yalnızca Gemini’den yapılandırılmış plan ister. `tools.js` araç kataloğunu, rol/şema doğrulamasını ve işleyicileri tutar. `assistant.js` planı çalıştırır ve UI verisine çevirir. `ai.service.js` mevcut iş fonksiyonlarını korur.

### 2. Okuma ve yan etki ayrımı

- Okuma araçları ilk istekte otomatik çalışır: aday sıralama, ilan önerisi, CV önerisi, ilan taslağı, mesaj yeniden yazma.
- Yan etkili araçlar plan olarak döner ve kullanıcı onayından sonra `/ai/assistant/execute` ile çalışır: mülakat planlama, mesaj gönderme, ilan oluşturma, başvuru durumu değiştirme, işe başvurma.
- Onay öncesi plan sunucuda yeniden doğrulanır; istemciden gelen adımlar güvenilmez kabul edilir.

### 3. Araç sözleşmesi

Her araç:

```text
name, description, roles[], sideEffect, parameters, schema, run({ user, args, context })
```

`run` sonucu düz JSON olur. Hata `AppError` ile döner. Araç işleyicileri kendi yetki kontrolünü mevcut servisler üzerinden yapar.

### 4. Plan biçimi

```json
{
  "reply": "Mülakatı planlayıp katılım mesajını hazırladım.",
  "steps": [
    { "tool": "schedule_interview", "args": { "applicationId": "...", "startAt": "...", "endAt": "..." }, "label": "Mülakatı planla" },
    { "tool": "send_application_message", "args": { "applicationId": "...", "body": "..." }, "label": "Katılım zorunluluğu mesajını gönder" }
  ]
}
```

Sunucu bilinmeyen aracı, rol dışı aracı, eksik/geçersiz argümanı ve UUID olmayan kimlikleri reddeder.

### 5. Bağlam zenginleştirme

`assistantReply` istek bağlamına göre:

- İşveren + `jobId`: ilan ve başvuranların kimlik/ad/e-posta/uyum skoru özeti.
- Aday + `cvId`: CV kimliği; planlayıcı CV aracını seçebilir.
- Konuşma: son 10 mesajın rol/metin özeti.

Planlayıcıya yalnızca rolüne uygun araçlar verilir. Bağlamda olmayan kimlik uydurmaması, eksikse kullanıcıdan istemesi söylenir.

### 6. Yürütme ve kısmi hata

Adımlar sırayla çalışır. Bir adım hata verirse sonraki adımlar durur; önceki adımların sonuçları ve hata döndürülür. Örneğin mülakat kuruldu, mesaj gönderilemedi: arayüz “Mülakat kuruldu; mesaj gönderilemedi” gösterir. Tüm plan başarılıymış gibi gösterilmez.

### 7. Arayüz

- Asistan yanıtı `plan` içeriyorsa adımları etiketleriyle gösterir.
- “Onayla ve uygula” tek çağrıyla tüm planı çalıştırır.
- Sonuç kartında mülakat Meet bağlantısı, mesaj durumu ve hata varsa hangi adımda olduğu görünür.
- Eski tek `action` akışı kaldırılır; plan akışı tek yol olur.

## Riskler

- LLM yanlış aday/tarih seçebilir. Plan önizlemesi ve onay zorunlu; tarih/ad kimlikleri sunucuda doğrulanır.
- Planlar `ai_plans` tablosunda saklanır. Onay `/api/ai/assistant/execute` üzerinden plan ID’siyle yapılır; atomik `pending → executing` geçişi ve tamamlanmış planın tekrar döndürülmesi mükerrer yan etkiyi engeller.
- Google Meet bağlı değilse mülakat durumu kaydedilir, Meet linki oluşturulmaz; sonuç `oauthUrl` ile bağlanma bağlantısı ve uyarı döndürür.
- Gemini yoksa asistan çalışmaz; mevcut `/ai/*` uçları da aynı bağımlılığa sahiptir.
- Okuma araçları otomatik çalıştığı için sıralama gibi işlemlerde ek onay yok; yan etki yoktur.

## Başarı Ölçütleri

- “Mülakat planla ve katılım zorunlu mesajı gönder” tek planda iki araç üretir.
- Onay öncesi hiçbir yan etki oluşmaz.
- Onay sonrası mülakat + konuşma + mesaj oluşur.
- Rol dışı araç ve geçersiz argüman reddedilir.
- Mevcut aday/işveren salt-okuma asistan işlevleri çalışmaya devam eder.
