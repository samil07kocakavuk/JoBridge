const SKILL_CATALOG = [
  { canonical: "Node.js", aliases: ["node.js", "nodejs", "node js"] },
  { canonical: "JavaScript", aliases: ["javascript"] },
  { canonical: "TypeScript", aliases: ["typescript"] },
  { canonical: "Vue.js", aliases: ["vue.js", "vuejs", "vue 3", "vue"] },
  { canonical: "React", aliases: ["react.js", "reactjs", "react"] },
  { canonical: "Next.js", aliases: ["next.js", "nextjs"] },
  { canonical: "Express", aliases: ["express.js", "expressjs", "express"] },
  { canonical: "NestJS", aliases: ["nestjs", "nest.js"] },
  { canonical: "MySQL", aliases: ["mysql"] },
  { canonical: "PostgreSQL", aliases: ["postgresql", "postgres"] },
  { canonical: "MongoDB", aliases: ["mongodb", "mongo"] },
  { canonical: "Redis", aliases: ["redis"] },
  { canonical: "Docker", aliases: ["docker"] },
  { canonical: "Kubernetes", aliases: ["kubernetes", "k8s"] },
  { canonical: "gRPC", aliases: ["grpc"] },
  { canonical: "SOAP", aliases: ["soap"] },
  { canonical: "REST", aliases: ["rest api", "restful", "rest"] },
  { canonical: "GraphQL", aliases: ["graphql"] },
  { canonical: "Python", aliases: ["python"] },
  { canonical: "Java", aliases: ["java"] },
  { canonical: "C", aliases: ["c", "c programlama", "c programming", "c dili", "c language"] },
  { canonical: "C++", aliases: ["c++", "cpp", "c/c++"] },
  { canonical: "C#", aliases: ["c#", "csharp", ".net"] },
  { canonical: "Go", aliases: ["golang"] },
  { canonical: "PHP", aliases: ["php"] },
  { canonical: "AWS", aliases: ["aws", "amazon web services"] },
  { canonical: "Azure", aliases: ["azure"] },
  { canonical: "GCP", aliases: ["gcp", "google cloud"] },
  { canonical: "Git", aliases: ["git"] },
  { canonical: "Linux", aliases: ["linux"] },
  { canonical: "HTML", aliases: ["html"] },
  { canonical: "CSS", aliases: ["css"] },
  { canonical: "Tailwind", aliases: ["tailwind"] },
  { canonical: "Flutter", aliases: ["flutter"] },
  { canonical: "React Native", aliases: ["react native"] },
  { canonical: "Spring", aliases: ["spring boot", "spring"] },
  { canonical: "Django", aliases: ["django"] },
  { canonical: "Flask", aliases: ["flask"] },
  { canonical: "FastAPI", aliases: ["fastapi"] },
  { canonical: "SQL", aliases: ["sql"] },
  { canonical: "ETL", aliases: ["etl"] },
  { canonical: "Spark", aliases: ["spark"] },
  { canonical: "Kafka", aliases: ["kafka"] },
  { canonical: "RabbitMQ", aliases: ["rabbitmq"] },
  { canonical: "CI/CD", aliases: ["ci/cd", "cicd", "continuous integration"] },
  { canonical: "Terraform", aliases: ["terraform"] },
  { canonical: "Nginx", aliases: ["nginx"] },
  { canonical: "Elasticsearch", aliases: ["elasticsearch"] },
  { canonical: "Jest", aliases: ["jest"] },
  { canonical: "Cypress", aliases: ["cypress"] },
  { canonical: "Playwright", aliases: ["playwright"] },
  { canonical: "Postman", aliases: ["postman"] },
  { canonical: "Agile", aliases: ["agile", "scrum"] },
];

const ALIAS_TO_CANONICAL = new Map();
for (const entry of SKILL_CATALOG) {
  for (const alias of entry.aliases) {
    ALIAS_TO_CANONICAL.set(alias.toLowerCase(), entry.canonical);
  }
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const ALIAS_MATCHERS = [];
for (const entry of SKILL_CATALOG) {
  for (const alias of entry.aliases) {
    // Avoid false positives from standalone single-letter "c" in free text.
    if (alias.length === 1) continue;
    ALIAS_MATCHERS.push({
      canonical: entry.canonical,
      pattern: new RegExp(`(?<![a-z0-9])${escapeRegex(alias)}(?![a-z0-9])`, "i"),
    });
  }
}

export function normalizeSkill(value) {
  const key = String(value ?? "").trim().toLocaleLowerCase("tr-TR").replace(/\s+/g, " ");
  return ALIAS_TO_CANONICAL.get(key) ?? String(value ?? "").trim();
}

export function skillKey(value) {
  return normalizeSkill(value).toLocaleLowerCase("tr-TR");
}

export function extractSkills(text) {
  const haystack = String(text ?? "");
  const found = new Map();

  for (const matcher of ALIAS_MATCHERS) {
    if (matcher.pattern.test(haystack)) {
      found.set(matcher.canonical.toLowerCase(), matcher.canonical);
    }
  }

  return [...found.values()];
}
