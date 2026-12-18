# SOA Mimarisi — 6 Katman

Proje: Akıllı İstihdam Platformu  
Ders: YZM 3219 Servis Odaklı Mimari  
Kaynak: SOA1–SOA4, SOA6-7, SOA7, SOA11, SOA12 slaytları; Papazoglou 6 katman modeli.

## 1. Katman özeti

```mermaid
flowchart TB
  L1["1 · Business Domain<br/>istihdam ekosistemi · aday · işveren · şehir · yetkinlik"]
  L2["2 · Business Process<br/>CV · ilan · eşleştirme · başvuru · test · mülakat"]
  L3["3 · Business Service<br/>CV · Job · Matching · Test · Chat · Interview"]
  L4["4 · Infrastructure Services<br/>JWT · SOAP · gRPC · Jooble adapter · health/log · Vue"]
  L5["5 · Component Realization<br/>Node/Express · Vue · SQL · LLM adapter"]
  L6["6 · Operational Systems<br/>MySQL · Jooble · Google Meet · dosya deposu"]

  L1 --> L2 --> L3 --> L4 --> L5 --> L6
```

## 2. Katmanlar ve proje karşılıkları

### Katman 1 — Business Domain

Akıllı şehir istihdam ekosistemi:

- Aday, işveren, şehir, yetkinlik taksonomisi.
- Ürün kapsamı: CV, ilan, eşleştirme, başvuru, teknik test, mülakat.

Durum: Ürün akışı CV, ilan, başvuru, test, mesajlaşma ve mülakat dahil çalışıyor.

### Katman 2 — Business Process

| Süreç | Adımlar | Durum |
|---|---|---|
| CV intake | Profil/CV oluştur → PDF/DOCX/TXT yükle → metin → Gemini JSON | Çalışıyor |
| İlan ingest | Jooble REST → normalize → upsert → ilan havuzu | Çalışıyor (canlı) |
| Eşleştirme | CV ↔ ilan skoru → eksik skiller | Çalışıyor |
| Başvuru | Başvuru → skor snapshot → işveren shortlist | Çalışıyor |
| Teknik test | Soru seç → uygula → puanla | Çalışıyor (deterministik soru bankası) |
| Mülakat | Meet linki → takvim → bildirim | Çalışıyor |

### Katman 3 — Business Services

| Servis | Protokol | Kontrat / endpoint | Durum |
|---|---|---|---|
| CV Service | REST | `/api/cvs` | Çalışıyor |
| CvService | SOAP 1.1 | `http://127.0.0.1:8081/cv?wsdl` — `GetCvSummary`, `ValidateCv` | Çalışıyor |
| CvAnalysisService | gRPC | `127.0.0.1:50051` — `cv.CvAnalysisService/AnalyzeCv` | Çalışıyor |
| Job Service | REST | `/api/jobs` | Çalışıyor |
| Jooble adapter | REST (dış) | `https://tr.jooble.org/api/{key}` | Çalışıyor (canlı) |
| Matching Service | REST | `/api/jobs/:id/match` | Çalışıyor |
| Application Service | REST | `/api/jobs/:id/apply`, `/api/applications` | Çalışıyor |
| Test Service | REST | `/api/applications/:id/test*` | Çalışıyor |
| Messaging Service | REST | `/api/conversations` | Çalışıyor |
| Notification Service | REST | `/api/notifications` | Çalışıyor |
| Realtime Events | SSE | `/api/events/stream` | Çalışıyor |
| AI Assistant / LLM | REST | `/api/ai/assistant`, `/api/ai/assistant/execute`, `/api/ai/*` | Çalışıyor (Gemini; tool registry + onaylı plan) |
| Interview / Meet Service | REST | `/api/meet/*`, `/api/applications/:id/interview` | Çalışıyor |
| Auth Service | REST/JWT | `/api/auth/register`, `/api/auth/login`, `/api/auth/me` — bcrypt + JWT | Çalışıyor |

### Katman 4 — Infrastructure Services

Slayttaki alt kırılımlarla:

| Alt tür | Projedeki karşılık |
|---|---|
| Technical utility | JWT doğrulama, Express middleware, zod validation, hata yönetimi, morgan log |
| Access services | Jooble adapter, SOAP client, gRPC client, Gemini client, Google Calendar client |
| Management & monitoring | `/health`, `/health/db`, `/api/jobs/jooble/status` |
| Interaction services | Vue 3 SPA, rol bazlı aday/işveren panelleri, global AI asistanı, SSE |

### Katman 5 — Component Realization

- Node/Express modülleri: auth (bcrypt + JWT), CV, jobs, applications, matching, SOAP server/client, gRPC server/client.
- Vue 3: login, CV, ilan, başvuru, başvuran ekranları.
- SQL migration: `db/migrations/001_init.sql` … `022_interview_join_status.sql`; MySQL repository'leri (`DB_DRIVER=mysql`).
- LLM adapter: Gemini (JSON çıktı + fallback model).
- PDF/DOCX/TXT parser: `pdf-parse`, `mammoth`.
- SSE event bus + Google OAuth/Calendar client.

### Katman 6 — Operational Systems

| Sistem | Durum |
|---|---|
| MySQL (`employment_oltp`) | Çalışıyor (8.4.9, local) |
| Jooble REST | Canlı |
| Google Calendar/Meet | Çalışıyor (OAuth bağlıysa) |
| Gemini API | Çalışıyor (fallback ile) |
| Dosya deposu (`server/uploads/cv`) | Çalışıyor |

## 3. Süreç akışı

```mermaid
sequenceDiagram
  autonumber
  actor C as Aday
  actor E as İşveren
  participant V as Vue
  participant N as Node API
  participant S as SOAP
  participant G as gRPC
  participant J as Jooble
  participant DB as MySQL

  C->>V: CV oluştur / PDF yükle
  V->>N: /api/cvs
  N->>DB: CV kaydet

  E->>V: İlan oluştur / Jooble'dan çek
  V->>N: /api/jobs
  N->>J: REST import
  J-->>N: ilanlar
  N->>DB: upsert

  C->>V: CV analizi
  V->>N: /soap-summary veya /grpc-analysis
  N->>S: SOAP GetCvSummary
  N->>G: gRPC AnalyzeCv
  S-->>N: özet
  G-->>N: analiz
  N-->>V: sonuç
```

## 4. Servis kontratları ve keşif

- REST: `/api/auth`, `/api/cvs`, `/api/jobs`; OpenAPI: `docs/openapi.yaml`.
- SOAP: `server/src/soap/cv-service.wsdl`; WSDL endpoint `:8081/cv?wsdl`.
- gRPC: `server/src/grpc/cv.proto`; servis `cv.CvAnalysisService`.
- UDDI benzeri registry: `docs/service-registry.json` (statik servis metadata'sı).

Not: UDDI tam bir sunucu olarak kurulmadı; slayttaki keşif kavramı statik registry + WSDL/proto kontratlarıyla temsil ediliyor. Hoca tam UDDI beklerse registry endpoint'i eklenebilir.

## 5. SOA ilkeleri

| İlke | Projedeki karşılık |
|---|---|
| Loose coupling | WSDL/proto/REST kontratları; adapter'lar |
| Modularity | Domain bazlı Node modülleri |
| Reusability | Ortak auth, hata, validation, Jooble adapter |
| Composability | Node, Jooble + CV + SOAP/gRPC servislerini birleştirir |
| Platform independence | XML/SOAP, proto/gRPC, JSON/REST; Node/Vue |
| Statelessness | JWT; durum MySQL'de |
| Well-defined interface | WSDL, `.proto`, REST route'ları; OpenAPI `docs/openapi.yaml` |
| QoS | Health endpoint'leri, timeout, cache, hata kodları |
| Interoperability | REST + SOAP + gRPC birlikte |

## 6. Kanıtlar

| Kanıt | Yol |
|---|---|
| SOAP WSDL | `server/src/soap/cv-service.wsdl` |
| SOAP testi | `docs/cv-protocols.png` |
| Ham SOAP | `docs/protocol-evidence.md`, `docs/soap-getcvsummary-response.xml`, `docs/soap-validatecv-response.xml` |
| gRPC proto | `server/src/grpc/cv.proto` |
| gRPC testi | `docs/cv-protocols.png` |
| Ham gRPC | `docs/protocol-evidence.md`, `docs/grpc-analyze-cv.json` |
| REST OpenAPI | `docs/openapi.yaml` |
| Sunum deck | `docs/SOA-Sunum.pptx` |
| MySQL şema | `db/migrations/001_init.sql`, `002_core_schema.sql`, `docs/mysql-setup.md` |
| DB nesneleri | `docs/db-schema.md` (view/SP/UDF/roller) |
| Jooble canlı | `docs/jooble-live.json`, `docs/jobs-jooble-live.png` |
| Jooble detay | `docs/job-detail-jooble.png` |
| Eşleşme skoru | `docs/match-score.png` |
| Başvurular | `docs/application-shortlisted.png` |
| İşveren shortlist | `docs/applicants-shortlisted.png` |
| CV ekranları | `docs/cv-list.png`, `docs/cv-detail.png`, `docs/cv-pdf-text.png` |
| Servis registry | `docs/service-registry.json` |
| AI / Meet / SSE | `server/src/modules/ai`, `server/src/modules/meet`, `server/src/modules/events` |

## 7. Ders isterleri karşısında durum

| İster | Durum |
|---|---|
| CV oluşturma / PDF / LLM biçimlendirme | ✅ Manuel form, PDF/DOCX/TXT AI import, canlı önizleme |
| Jooble canlı ilan + skor + sıralama | ✅ Jooble/Lever, kural tabanlı skor, AI öneri |
| İlana özel CV adaptasyonu | ✅ CV tailoring + halüsinasyonsuz guardrail |
| Yetkinlik açığı | ✅ Gap raporu |
| İşveren ilan + sıralı havuz + karne | ✅ |
| Çift yönlü chatbot | ✅ Çok adımlı tool registry + onaylı plan |
| Otonom teknik test | ✅ Deterministik + LLM soru üretimi/değerlendirme |
| Mesajlaşma + Meet | ✅ SSE mesajlaşma, AI mesaj düzeltme, Calendar/Meet |
| 6 katmanlı SOA | ✅ |
| REST + SOAP + gRPC | ✅ |
| Semantik/embedding eşleştirme | ⚠️ Kural tabanlı; embedding yok |
| BPEL / tam UDDI | ⚠️ Node orkestrasyonu + statik registry |

## 8. Sıradaki işler

1. LLM/embedding hibrit skor (şu an kural tabanlı).
2. BPEL/UDDI bekleniyorsa ayrı sunum katmanı.
3. Fiziksel servis ayrımı: şimdilik aynı Node process, ayrı portlar.
4. Sunum placeholder ve tarih teyidi.
