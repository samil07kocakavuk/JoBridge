# SOAP ve gRPC — Ham Kanıt

Tarih: 2026-11-30  
CV: `SOA Sunum Kaniti`  
CV ID: `3e952a09-23f6-4b3f-baa5-3f8183136e51`

## SOAP

- Endpoint: `http://127.0.0.1:8081/cv`
- WSDL: `http://127.0.0.1:8081/cv?wsdl`
- WSDL dosyası: `server/src/soap/cv-service.wsdl`
- Stil: document/literal

### GetCvSummary — istek

Dosya: `docs/soap-getcvsummary-request.xml`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope
  xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"
  xmlns:cv="http://employment.local/cv">
  <soapenv:Body>
    <cv:GetCvSummaryRequest>
      <cv:cvId>3e952a09-23f6-4b3f-baa5-3f8183136e51</cv:cvId>
    </cv:GetCvSummaryRequest>
  </soapenv:Body>
</soapenv:Envelope>
```

### GetCvSummary — yanıt

Dosya: `docs/soap-getcvsummary-response.xml`

```xml
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetCvSummaryResponse xmlns="http://employment.local/cv">
      <found>true</found>
      <id>3e952a09-23f6-4b3f-baa5-3f8183136e51</id>
      <title>SOA Sunum Kaniti</title>
      <headline>Node.js Developer</headline>
      <skills>Node.js</skills>
      <skills>MySQL</skills>
      <skills>gRPC</skills>
      <experienceCount>1</experienceCount>
      <hasPdf>true</hasPdf>
      <rawTextLength>8473</rawTextLength>
    </GetCvSummaryResponse>
  </soap:Body>
</soap:Envelope>
```

### ValidateCv — yanıt

Dosya: `docs/soap-validatecv-response.xml`

```xml
<ValidateCvResponse xmlns="http://employment.local/cv">
  <found>true</found>
  <cvId>3e952a09-23f6-4b3f-baa5-3f8183136e51</cvId>
  <completenessScore>100</completenessScore>
  <hasTitle>true</hasTitle>
  <hasSummary>true</hasSummary>
  <hasSkills>true</hasSkills>
  <hasExperience>true</hasExperience>
  <hasPdf>true</hasPdf>
</ValidateCvResponse>
```

### Tekrar üretmek için

```bash
curl -s -X POST http://127.0.0.1:8081/cv \
  -H "Content-Type: text/xml; charset=utf-8" \
  -H "SOAPAction: GetCvSummary" \
  --data-binary @docs/soap-getcvsummary-request.xml

curl -s -X POST http://127.0.0.1:8081/cv \
  -H "Content-Type: text/xml; charset=utf-8" \
  -H "SOAPAction: ValidateCv" \
  --data-binary @docs/soap-validatecv-request.xml
```

## gRPC

- Proto: `server/src/grpc/cv.proto`
- Servis: `cv.CvAnalysisService/AnalyzeCv`
- Endpoint: `127.0.0.1:50051`
- Stil: binary RPC

### Çağrı

```bash
node --input-type=module -e "
import { analyzeCvGrpc } from './server/src/grpc/cv-grpc-client.js';
const result = await analyzeCvGrpc('3e952a09-23f6-4b3f-baa5-3f8183136e51');
console.log(JSON.stringify(result, null, 2));
"
```

### Yanıt

Dosya: `docs/grpc-analyze-cv.json`

```json
{
  "found": true,
  "cv_id": "3e952a09-23f6-4b3f-baa5-3f8183136e51",
  "skills_count": 3,
  "experience_count": 1,
  "education_count": 0,
  "project_count": 0,
  "has_pdf": true,
  "raw_text_length": 8473,
  "completeness_score": 100
}
```

## UI kanıtı

- `docs/cv-protocols.png` — tam ekran
- `docs/cv-protocols-crop.png` — protokol kartı (sunumda kullanılıyor)

Not: SOAP ve gRPC aynı CV için aynı tamamlanma puanını (100) döndürüyor; iki protokolün tutarlılığını gösterir.
