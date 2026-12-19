# SOA Proje İsterleri — Kanıt Matrisi

Tarih: 2026-12-19  
Proje: JoBridge / İstihdam Masası  
Ders: YZM 3219 Servis Odaklı Mimari

Bu doküman, proje isterlerinin her birinin hangi kod, servis ve çalışan kanıtla karşılandığını gösterir.

## 1. 6 katmanlı SOA tasarımı

**Durum: Sağlandı.**

| Katman | Projedeki karşılık |
|---|---|
| 1 Business Domain | Aday, işveren, şehir, yetkinlik, istihdam ekosistemi |
| 2 Business Process | CV, ilan, eşleştirme, başvuru, teknik test, mülakat |
| 3 Business Service | CV, Job, Matching, Test, Messaging, Notification, AI, Interview |
| 4 Infrastructure Services | JWT, SOAP, gRPC, REST, Jooble/Lever adapter, SSE, health/log |
| 5 Component Realization | Node/Express, Vue 3, MySQL, Gemini, Google Calendar |
| 6 Operational Systems | MySQL 8.4, Jooble, Google Meet, dosya deposu |

Kanıt:

- `docs/soa-mimari.md` — katman diyagramı, servis envanteri, süreç akışı
- `docs/SOA-Sunum.pptx` — 6 katman sunum slaytları
- `docs/service-registry.json` — statik servis keşif kaydı
- `server/src/index.js` — REST servislerinin mount noktaları
- `server/src/soap/`, `server/src/grpc/` — protokol servisleri

## 2. SOAP iletişim protokolü

**Durum: Sağlandı ve canlı test edildi.**

- WSDL: `http://127.0.0.1:8081/cv?wsdl`
- Servis: `CvService`
- Operasyonlar: `GetCvSummary`, `ValidateCv`
- Stil: document/literal

Doğrulama komutları:

```bash
curl -s 'http://127.0.0.1:8081/cv?wsdl'

curl -s -X POST http://127.0.0.1:8081/cv \
  -H 'Content-Type: text/xml; charset=utf-8' \
  -H 'SOAPAction: GetCvSummary' \
  --data-binary @docs/soap-getcvsummary-request.xml
```

Gerçek yanıt (Demo Full Stack CV):

```text
found=true
title=Demo Full Stack CV
skills=Node.js, Vue.js, MySQL, gRPC, Docker, REST
experienceCount=1
```

Kanıt:

- `server/src/soap/cv-service.wsdl`
- `server/src/soap/cv-service.js`
- `docs/soap-getcvsummary-request.xml`
- `docs/soap-getcvsummary-response.xml`
- `docs/soap-validatecv-request.xml`
- `docs/soap-validatecv-response.xml`
- `docs/protocol-evidence.md`
- UI: CV detayında SOAP özet butonu

## 3. gRPC iletişim protokolü

**Durum: Sağlandı ve canlı test edildi.**

- Proto: `server/src/grpc/cv.proto`
- Servis: `cv.CvAnalysisService`
- Metot: `AnalyzeCv`
- Adres: `127.0.0.1:50051`

Doğrulama:

```bash
node --input-type=module -e "
import { analyzeCvGrpc } from './server/src/grpc/cv-grpc-client.js';
console.log(await analyzeCvGrpc('2e973fbf-0605-4878-9a8b-1963e68c810f'));
"
```

Gerçek yanıt:

```json
{
  "found": true,
  "skills_count": 6,
  "experience_count": 1,
  "education_count": 1,
  "project_count": 1,
  "completeness_score": 75
}
```

Kanıt:

- `server/src/grpc/cv.proto`
- `server/src/grpc/cv-grpc-server.js`
- `server/src/grpc/cv-grpc-client.js`
- `docs/grpc-analyze-cv.json`
- `docs/protocol-evidence.md`
- UI: CV detayında gRPC analiz butonu

## 4. Node.js / Vue.js API

**Durum: Sağlandı.**

- Backend: Node.js + Express REST API, `server/src/modules/*`
- Frontend: Vue 3 + Vite, `web/src`
- Kimlik doğrulama: JWT + bcrypt
- Veri: MySQL 8.4

Doğrulama:

```bash
curl http://127.0.0.1:3100/health
curl http://127.0.0.1:3100/health/db
curl -I http://127.0.0.1:5173/
```

API ve Vue aynı ürün akışında:

- Vue → `/api/auth`, `/api/cvs`, `/api/jobs`, `/api/applications`, `/api/conversations`, `/api/meet`, `/api/ai`
- OpenAPI: `docs/openapi.yaml`

## 5. En az bir hazır API kullanımı

**Durum: Sağlandı — Jooble canlı REST API kullanılıyor.**

Jooble durumu:

```bash
curl http://127.0.0.1:3100/api/jobs/jooble/status \
  -H "Authorization: Bearer <TOKEN>"
```

Sonuç:

```json
{
  "configured": true,
  "provider": "jooble",
  "baseUrl": "https://tr.jooble.org",
  "dailyLimit": 100
}
```

Canlı arama:

```bash
curl 'http://127.0.0.1:3100/api/jobs/jooble/search?q=developer&city=İstanbul&resultOnPage=3' \
  -H "Authorization: Bearer <TOKEN>"
```

Sonuç (2026-12-19):

```text
totalCount=782
matchedCount=3
first=Game Developer / Vertigo / İstanbul
```

Kanıt:

- `server/src/integrations/jooble/jooble.client.js`
- `server/src/modules/jobs/jobs.routes.js`
- `web/src/views/JobsView.vue`
- `docs/jooble-api.md`
- `docs/jooble-live.json`
- `docs/jobs-jooble-live.png`

## Rubrik kontrolü

| # | İster | Durum | Ana kanıt |
|---|---|---|---|
| 1 | 6 katmanlı SOA | ✅ | `docs/soa-mimari.md`, SOA sunumu |
| 2 | SOAP | ✅ | WSDL + canlı GetCvSummary/ValidateCv |
| 3 | gRPC | ✅ | proto + canlı AnalyzeCv |
| 4 | Node.js/Vue.js API | ✅ | REST + Vue + OpenAPI |
| 5 | Hazır API | ✅ | Jooble canlı arama |

## Otomatik doğrulama

Servisler çalışırken tek komut:

```bash
node scripts/verify-soa.mjs --token=<JWT>
```

`--token` verilmezse Jooble canlı testi atlanır; REST, MySQL, Vue, SOAP WSDL, SOAP GetCvSummary ve gRPC yine kontrol edilir.

Son çalıştırma: **8/8 kontrol geçti** (2026-12-19).

## Sunum önerisi

Her ister için bir slayt/kanıt:

1. 6 katman diyagramı
2. SOAP istek/yanıt ekranı
3. gRPC proto + çağrı sonucu
4. Node/Vue mimari + REST endpoint listesi
5. Jooble canlı arama sonucu

Canlı demo sırası: Vue → Node API → SOAP → gRPC → Jooble.
