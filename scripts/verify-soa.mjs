import { analyzeCvGrpc } from '../server/src/grpc/cv-grpc-client.js';

const args = Object.fromEntries(
  process.argv.slice(2).map((item) => {
    const [key, ...rest] = item.replace(/^--/, '').split('=');
    return [key, rest.join('=')];
  })
);

const api = args.api || 'http://127.0.0.1:3100';
const web = args.web || 'http://127.0.0.1:5173';
const soap = args.soap || 'http://127.0.0.1:8081/cv';
const cvId = args.cv || process.env.SOA_CV_ID || '2e973fbf-0605-4878-9a8b-1963e68c810f';
const token = args.token || process.env.SOA_TOKEN || '';
const results = [];

function sanitizeLog(value) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

function pass(name, detail = '') {
  const safeName = sanitizeLog(name);
  const safeDetail = sanitizeLog(detail);
  results.push({ ok: true, name: safeName, detail: safeDetail });
  console.log(`PASS  ${safeName}${safeDetail ? ` — ${safeDetail}` : ''}`);
}

function fail(name, error) {
  const safeName = sanitizeLog(name);
  const safeDetail = sanitizeLog(error?.message || error);
  results.push({ ok: false, name: safeName, detail: safeDetail });
  console.error(`FAIL  ${safeName} — ${safeDetail}`);
}

async function check(name, fn) {
  try {
    const detail = await fn();
    pass(name, detail);
  } catch (error) {
    fail(name, error);
  }
}

await check('Node REST /health', async () => {
  const response = await fetch(`${api}/health`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  return data.status;
});

await check('MySQL /health/db', async () => {
  const response = await fetch(`${api}/health/db`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  return data.db?.version;
});

await check('Vue dev server', async () => {
  const response = await fetch(web);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return `HTTP ${response.status}`;
});

await check('SOAP WSDL', async () => {
  const response = await fetch(`${soap}?wsdl`);
  const text = await response.text();
  if (!response.ok || !text.includes('GetCvSummary')) throw new Error('WSDL operasyonu bulunamadı');
  return 'GetCvSummary + ValidateCv';
});

await check('SOAP GetCvSummary', async () => {
  const body = `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cv="http://employment.local/cv"><soapenv:Body><cv:GetCvSummaryRequest><cv:cvId>${cvId}</cv:cvId></cv:GetCvSummaryRequest></soapenv:Body></soapenv:Envelope>`;
  const response = await fetch(soap, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: 'GetCvSummary' },
    body
  });
  const text = await response.text();
  if (!response.ok || !text.includes('<found>true</found>')) throw new Error('found=true dönmedi');
  return cvId;
});

await check('gRPC AnalyzeCv', async () => {
  const result = await analyzeCvGrpc(cvId);
  if (!result?.found) throw new Error('found=true dönmedi');
  return `${result.skills_count} skill, completeness ${result.completeness_score}`;
});

if (token) {
  await check('Jooble status', async () => {
    const response = await fetch(`${api}/api/jobs/jooble/status`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await response.json();
    if (!response.ok || !data.data?.configured) throw new Error('Jooble yapılandırılmamış');
    return data.data.provider;
  });

  await check('Jooble live search', async () => {
    const url = new URL(`${api}/api/jobs/jooble/search`);
    url.searchParams.set('q', 'developer');
    url.searchParams.set('city', 'İstanbul');
    url.searchParams.set('resultOnPage', '3');
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const data = await response.json();
    if (!response.ok || !data.data?.jobs?.length) throw new Error('Jooble sonuç döndürmedi');
    return `${data.data.matchedCount} sonuç, ilk: ${data.data.jobs[0].title}`;
  });
} else {
  console.log('SKIP  Jooble canlı test — --token veya SOA_TOKEN verilmedi');
}

const failed = results.filter((item) => !item.ok);
console.log(`\n${results.length - failed.length}/${results.length} kontrol geçti`);
if (failed.length) process.exitCode = 1;
