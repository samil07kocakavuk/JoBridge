import { CITY_OPTIONS } from '../data/cities';

const SKILL_CATALOG = [
  { canonical: 'Node.js', aliases: ['node.js', 'nodejs', 'node js'] },
  { canonical: 'JavaScript', aliases: ['javascript', 'ecmascript'] },
  { canonical: 'TypeScript', aliases: ['typescript'] },
  { canonical: 'Vue.js', aliases: ['vue.js', 'vuejs', 'vue 3', 'vue3', 'vue'] },
  { canonical: 'React', aliases: ['react.js', 'reactjs', 'react 18', 'react 19', 'react'] },
  { canonical: 'Next.js', aliases: ['next.js', 'nextjs'] },
  { canonical: 'Express', aliases: ['express.js', 'expressjs', 'express'] },
  { canonical: 'NestJS', aliases: ['nestjs', 'nest.js'] },
  { canonical: 'MySQL', aliases: ['mysql'] },
  { canonical: 'PostgreSQL', aliases: ['postgresql', 'postgres', 'pgvector'] },
  { canonical: 'MongoDB', aliases: ['mongodb', 'mongo'] },
  { canonical: 'Redis', aliases: ['redis'] },
  { canonical: 'Docker', aliases: ['docker'] },
  { canonical: 'Kubernetes', aliases: ['kubernetes', 'k8s'] },
  { canonical: 'gRPC', aliases: ['grpc'] },
  { canonical: 'SOAP', aliases: ['soap'] },
  { canonical: 'REST', aliases: ['rest api', 'restful', 'rest'] },
  { canonical: 'GraphQL', aliases: ['graphql'] },
  { canonical: 'Python', aliases: ['python', 'pyspark'] },
  { canonical: 'Java', aliases: ['java'] },
  { canonical: 'C++', aliases: ['c++', 'cpp', 'c/c++'] },
  { canonical: 'C#', aliases: ['c#', 'csharp', '.net', 'dotnet'] },
  { canonical: 'Go', aliases: ['golang'] },
  { canonical: 'Rust', aliases: ['rust', 'tokio'] },
  { canonical: 'PHP', aliases: ['php', 'laravel'] },
  { canonical: 'Swift', aliases: ['swift'] },
  { canonical: 'SwiftUI', aliases: ['swiftui'] },
  { canonical: 'UIKit', aliases: ['uikit'] },
  { canonical: 'Flutter', aliases: ['flutter', 'dart'] },
  { canonical: 'React Native', aliases: ['react native'] },
  { canonical: 'AWS', aliases: ['aws', 'amazon web services', 'eks', 'rds'] },
  { canonical: 'Azure', aliases: ['azure'] },
  { canonical: 'GCP', aliases: ['gcp', 'google cloud', 'bigquery'] },
  { canonical: 'Git', aliases: ['git', 'github', 'gitlab'] },
  { canonical: 'Linux', aliases: ['linux', 'ubuntu'] },
  { canonical: 'HTML', aliases: ['html', 'html5'] },
  { canonical: 'CSS', aliases: ['css', 'css3'] },
  { canonical: 'Tailwind', aliases: ['tailwind', 'tailwindcss'] },
  { canonical: 'Spring', aliases: ['spring boot', 'spring'] },
  { canonical: 'Django', aliases: ['django'] },
  { canonical: 'Flask', aliases: ['flask'] },
  { canonical: 'FastAPI', aliases: ['fastapi'] },
  { canonical: 'SQL', aliases: ['sql'] },
  { canonical: 'ETL', aliases: ['etl'] },
  { canonical: 'Spark', aliases: ['apache spark', 'spark'] },
  { canonical: 'Kafka', aliases: ['kafka', 'apache kafka'] },
  { canonical: 'RabbitMQ', aliases: ['rabbitmq'] },
  { canonical: 'Airflow', aliases: ['airflow', 'dagster'] },
  { canonical: 'PyTorch', aliases: ['pytorch'] },
  { canonical: 'CI/CD', aliases: ['ci/cd', 'cicd', 'github actions', 'gitlab ci', 'jenkins'] },
  { canonical: 'Terraform', aliases: ['terraform', 'terragrunt'] },
  { canonical: 'Nginx', aliases: ['nginx'] },
  { canonical: 'Elasticsearch', aliases: ['elasticsearch'] },
  { canonical: 'Prometheus', aliases: ['prometheus'] },
  { canonical: 'Grafana', aliases: ['grafana'] },
  { canonical: 'Jest', aliases: ['jest'] },
  { canonical: 'Vitest', aliases: ['vitest'] },
  { canonical: 'Cypress', aliases: ['cypress'] },
  { canonical: 'Playwright', aliases: ['playwright'] },
  { canonical: 'Selenium', aliases: ['selenium'] },
  { canonical: 'Postman', aliases: ['postman'] },
  { canonical: 'Figma', aliases: ['figma'] },
  { canonical: 'UI/UX', aliases: ['ui/ux', 'ux', 'design system', 'tasarım sistemi'] },
  { canonical: 'RTOS', aliases: ['rtos', 'freertos'] },
  { canonical: 'Embedded Systems', aliases: ['gömülü sistem', 'gömülü yazılım', 'embedded'] },
  { canonical: 'Cybersecurity', aliases: ['siber güvenlik', 'appsec', 'devsecops', 'owasp', 'cybersecurity'] },
  { canonical: 'Agile', aliases: ['agile', 'scrum'] }
];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const SKILL_MATCHERS = SKILL_CATALOG.flatMap((entry) =>
  entry.aliases.map((alias) => ({
    canonical: entry.canonical,
    pattern: new RegExp(`(?<![a-z0-9ğüşıöç+#.])${escapeRegex(alias)}(?![a-z0-9ğüşıöç+#.])`, 'i')
  }))
);

function normalizeTr(value) {
  return String(value ?? '')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i');
}

export function extractJobSuggestions(title = '', description = '') {
  const fullText = `${title}\n${description}`.trim();
  if (!fullText) {
    return {
      skills: [],
      city: '',
      employmentType: '',
      salary: ''
    };
  }

  // 1. Skills
  const foundSkills = new Map();
  for (const matcher of SKILL_MATCHERS) {
    if (matcher.pattern.test(fullText)) {
      foundSkills.set(matcher.canonical.toLowerCase(), matcher.canonical);
    }
  }
  const skills = [...foundSkills.values()];

  // 2. Workplace model & Employment cadence
  const lower = normalizeTr(fullText);
  let cadence = '';
  if (/\b(staj|stajyer|internship|intern)\b/.test(lower)) cadence = 'Staj';
  else if (/\b(yari zamanli|part[- ]?time)\b/.test(lower)) cadence = 'Yarı zamanlı';
  else if (/\b(sozlesmeli|contract|proje bazli)\b/.test(lower)) cadence = 'Sözleşmeli';
  else if (/\b(freelance|serbest)\b/.test(lower)) cadence = 'Freelance';
  else if (/\b(tam zamanli|full[- ]?time)\b/.test(lower)) cadence = 'Tam zamanlı';

  let workModel = '';
  if (/\b(hibrit|hybrid)\b/.test(lower)) workModel = 'Hibrit';
  else if (/\b(uzaktan|remote|evden)\b/.test(lower)) workModel = 'Uzaktan';
  else if (/\b(is yerinde|yerinde|ofis|ofisten|on[- ]?site|onsite|kampus)\b/.test(lower)) workModel = 'İş yerinde';

  const employmentType = [cadence || (workModel ? 'Tam zamanlı' : ''), workModel].filter(Boolean).join(' · ');

  // 3. City
  let city = '';
  const cityPriority = ['İstanbul', 'Ankara', 'İzmir', 'Bursa', 'Antalya', 'Kocaeli', 'Eskişehir', 'Adana', 'Konya', 'Gaziantep', 'Kayseri', 'Mersin', ...CITY_OPTIONS];
  const seenCities = new Set();
  for (const candidateCity of cityPriority) {
    if (seenCities.has(candidateCity)) continue;
    seenCities.add(candidateCity);
    const normCity = normalizeTr(candidateCity);
    if (new RegExp(`(?<![a-z0-9])${escapeRegex(normCity)}(?![a-z0-9])`, 'i').test(lower)) {
      city = candidateCity;
      break;
    }
  }
  if (!city && workModel === 'Uzaktan') {
    city = 'Uzaktan';
  }

  // 4. Salary
  let salary = '';
  const salaryRangeMatch = fullText.match(
    /(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?\s*(?:k|bin))\s*(?:-|–|ile)\s*(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?\s*(?:k|bin))\s*(TL|TRY|₺|USD|\$|EUR|€)/i
  );
  if (salaryRangeMatch) {
    const unit = salaryRangeMatch[3].toUpperCase() === 'TRY' ? 'TL' : salaryRangeMatch[3];
    salary = `${salaryRangeMatch[1].trim()} - ${salaryRangeMatch[2].trim()} ${unit}`;
  } else {
    const singleSalaryMatch = fullText.match(
      /(\d{1,3}(?:[.,]\d{3})+)\s*(TL|TRY|₺|USD|\$|EUR|€)/i
    );
    if (singleSalaryMatch) {
      const unit = singleSalaryMatch[2].toUpperCase() === 'TRY' ? 'TL' : singleSalaryMatch[2];
      salary = `${singleSalaryMatch[1].trim()} ${unit}`;
    }
  }

  return { skills, city, employmentType, salary };
}
