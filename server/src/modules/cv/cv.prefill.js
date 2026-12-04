import { extractSkills } from '../../lib/skills.js';

function lines(text) {
  return String(text ?? '')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function findEmail(text) {
  return String(text ?? '').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? '';
}

function findPhone(text) {
  return String(text ?? '').match(/(?:\+90|0)?\s?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}/)?.[0] ?? '';
}

const HEADLINE_RE = /(developer|engineer|mühendis|geliştirici|uzman|analyst|designer|architect|manager|yönetici|intern|stajyer)/i;
const EDUCATION_RE = /(üniversite|university|college|fakülte|lisans|bachelor|master|yüksek lisans|b\.sc|m\.sc)/i;
const DEGREE_RE = /(lisans|bachelor|b\.sc|yüksek lisans|master|m\.sc|ön lisans|associate|phd|doktora)/i;
const SECTION_HEADING_RE = /^(eğitim|egitim|education|deneyim|experience|projeler|projects|beceriler|skills|yetkinlikler|languages|diller)\b/i;

function sectionLines(allLines, names) {
  const start = allLines.findIndex((line) => names.some((name) => line.toLowerCase() === name || line.toLowerCase().startsWith(`${name} `)));
  if (start === -1) return [];
  const out = [];
  for (let i = start + 1; i < allLines.length; i += 1) {
    if (SECTION_HEADING_RE.test(allLines[i]) && !names.some((name) => allLines[i].toLowerCase().startsWith(name))) break;
    out.push(allLines[i]);
  }
  return out;
}

export function prefillCvFromText(text) {
  const allLines = lines(text);
  const plain = allLines.join('\n');
  const email = findEmail(text);
  const phone = findPhone(text);

  const headline =
    allLines.find((line) => line.length <= 120 && HEADLINE_RE.test(line) && !line.includes('@')) ?? '';

  const summary = allLines
    .filter((line) => line.length > 40 && !line.includes('@') && !EDUCATION_RE.test(line))
    .slice(0, 2)
    .join(' ')
    .slice(0, 600);

  const skills = extractSkills(plain);

  const educationSection = sectionLines(allLines, ['eğitim', 'egitim', 'education']);
  const educationSource = educationSection.length ? educationSection : allLines.filter((line) => EDUCATION_RE.test(line));
  const education = [];
  const seenSchools = new Set();
  for (const line of educationSource) {
    if (!EDUCATION_RE.test(line) || line.length > 180) continue;
    const key = line.toLowerCase();
    if (seenSchools.has(key)) continue;
    seenSchools.add(key);
    education.push({
      school: line,
      degree: DEGREE_RE.test(line) ? (line.match(DEGREE_RE)?.[0] ?? '') : '',
      field: '',
      description: ''
    });
    if (education.length >= 3) break;
  }

  const projectSection = sectionLines(allLines, ['projeler', 'projects']);
  const projects = [];
  for (const line of projectSection) {
    if (line.length < 3 || line.length > 200) continue;
    if (/^https?:\/\//i.test(line)) {
      if (projects.length) projects[projects.length - 1].url = line;
      continue;
    }
    projects.push({
      name: line.slice(0, 200),
      description: '',
      technologies: [],
      url: ''
    });
    if (projects.length >= 5) break;
  }

  return {
    title: 'İçe aktarılan CV',
    headline,
    summary,
    skills,
    education,
    projects,
    contact: { email, phone },
    rawTextLength: String(text ?? '').length
  };
}
