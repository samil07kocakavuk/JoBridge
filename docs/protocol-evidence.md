# SOAP ve gRPC — Ham Kanıt

Tarih: 2026-12-19  
CV: `Demo Full Stack CV`  
CV ID: `2e973fbf-0605-4878-9a8b-1963e68c810f`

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
      <cv:cvId>2e973fbf-0605-4878-9a8b-1963e68c810f</cv:cvId>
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
      <id>2e973fbf-0605-4878-9a8b-1963e68c810f</id>
      <title>Demo Full Stack CV</title>
      <headline>Node.js / Vue.js Developer</headline>
      <skills>Node.js</skills>
      <skills>Vue.js</skills>
      <skills>MySQL</skills>
      <skills>gRPC</skills>
      <skills>Docker</skills>
      <skills>REST</skills>
      <experienceCount>1</experienceCount>
      <hasPdf>false</hasPdf>
      <rawTextLength>0</rawTextLength>
    </GetCvSummaryResponse>
  </soap:Body>
</soap:Envelope>
```

### ValidateCv — yanıt

Dosya: `docs/soap-validatecv-response.xml`

```xml
<ValidateCvResponse xmlns="http://employment.local/cv">
  <found>true</found>
  <cvId>2e973fbf-0605-4878-9a8b-1963e68c810f</cvId>
  <completenessScore>75</completenessScore>
  <hasTitle>true</hasTitle>
  <hasSummary>true</hasSummary>
  <hasSkills>true</hasSkills>
  <hasExperience>true</hasExperience>
  <hasPdf>false</hasPdf>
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
const result = await analyzeCvGrpc('2e973fbf-0605-4878-9a8b-1963e68c810f');
console.log(JSON.stringify(result, null, 2));
"
```

### Yanıt

Dosya: `docs/grpc-analyze-cv.json`

```json
{
  "found": true,
  "cv_id": "2e973fbf-0605-4878-9a8b-1963e68c810f",
  "skills_count": 6,
  "experience_count": 1,
  "education_count": 1,
  "project_count": 1,
  "has_pdf": false,
  "raw_text_length": 0,
  "completeness_score": 75
}
```

## UI kanıtı

- `docs/cv-protocols.png` — tam ekran
- `docs/cv-protocols-crop.png` — protokol kartı (sunumda kullanılıyor)

Not: SOAP ve gRPC aynı CV için aynı tamamlanma puanını (75) döndürüyor; iki protokolün tutarlılığını gösterir.
