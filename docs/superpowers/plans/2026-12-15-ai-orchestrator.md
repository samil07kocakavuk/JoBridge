# AI Orkestratör Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Mesajı planlayan, çok adımlı araçları onayla çalıştıran AI asistanı.

**Architecture:** Gemini yalnızca yapılandırılmış plan üretir. Sunucudaki araç kayıt defteri rol/şema doğrular; okuma araçları otomatik, yan etkili araçlar onaylı çalışır. Vue plan kartını gösterir.

**Tech Stack:** Node.js/Express, Zod 4, Gemini `generateJson`, Vue 3, node:test.

**Spec:** `docs/superpowers/specs/2026-12-15-ai-orchestrator-design.md`

## Global Constraints

- Yan etkili araç onaysız çalışmaz.
- Bilinmeyen/rol dışı araç ve geçersiz argüman reddedilir.
- Bağlamda olmayan kimlik uydurulmaz; eksikse kullanıcıdan istenir.
- Kısmi hata açıkça raporlanır.
- Mevcut `/ai/*` salt-okunur uçları korunur.

## Review Focus

- Aynı plan iki kez onaylanınca mükerrer mülakat/mesaj: buton kilidi.
- Başka işverenin başvurusuna mülakat/mesaj: servis yetki kontrolü.
- Mesaj gönderimi mülakattan sonra başarısız: kısmi sonuç.
- Gemini geçersiz plan: 502 ve yan etki yok.
- Aday/işveren rolüne uymayan araç: 403/422.

---

### Task 1: Araç kayıt defteri ve doğrulama

**Files:** Create `server/src/modules/ai/tools.js`, `server/test/ai-tools.test.js`

**Interfaces:** `getToolCatalog(role)`, `validateToolStep(user, step)`, `runTool(user, step, context)`, `isSideEffectTool(name)`.

- [ ] Test: katalog aday/işveren filtreleri; tanınmayan araç; yanlış rol; geçersiz argüman; `send_application_message` yan etkili.
- [ ] `npm test` kırmızı.
- [ ] Tool tanımları + Zod şemaları + işleyiciler.
- [ ] Test yeşil.

### Task 2: Planlayıcı

**Files:** Create `server/src/modules/ai/planner.js`; modify `ai.schemas.js`

**Interfaces:** `planAssistant({ user, message, context, history }) -> { reply, steps }`; `assistantPlanSchema`.

- [ ] LLM’e rol kataloğu, bağlam ve son mesajlar verilir; JSON plan şeması doğrulanır.
- [ ] Geçersiz plan `AI_PLAN_INVALID` 502; yan etki yok.

### Task 3: Orkestratör

**Files:** Create `server/src/modules/ai/assistant.js`; modify `ai.routes.js`, `ai.service.js`

- [ ] `assistantReply(user, input)`: plan → okuma adımlarını çalıştır → yan etkili adımları `plan` olarak döndür.
- [ ] `executeAssistantPlan(user, steps)`: sıralı çalıştır, kısmi sonuç.
- [ ] `/ai/assistant/execute` ekle; eski regex `detectIntent`/`assistantReply` kaldır.
- [ ] Bağlam zenginleştirme: işveren ilan başvuranları, aday CV.

### Task 4: Arayüz

**Files:** Modify `web/src/api/index.js`, `web/src/components/AssistantWidget.vue`

- [ ] `aiExecutePlan` ekle.
- [ ] Plan adımlarını etiketleriyle göster; onayla → execute → sonuç.
- [ ] Eski `plan_interview` action akışını kaldır.
- [ ] Sohbet geçmişi gönder.

### Task 5: Doğrulama

- [ ] `cd server && npm run check`
- [ ] `cd web && npm run check`
- [ ] Gerçek UI’da plan kartı ve onay akışı; onay öncesi/sonrası durum.
- [ ] Commit + push.
