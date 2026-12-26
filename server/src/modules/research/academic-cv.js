import { buildAtsCvFromProfile } from '../cv/cv.profile-sync.js';
import { prefillCvFromText } from '../cv/cv.prefill.js';
import { computeMatch } from '../matching/matching.service.js';

const orcidPattern = /\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i;
export function authorDraft(author) {
  const orcid = author.orcid?.match(orcidPattern)?.[0];
  const topics = author.topics ?? [];
  const draft = {};
  if (orcid) draft.orcid = orcid;
  if (topics.length) {
    draft.field = topics[0].slice(0, 150);
    draft.researchInterests = topics.join(', ').slice(0, 4000);
  }
  return draft;
}

const headings = {
  academicTitle: 'akademik unvan|unvan|academic title', institution: 'üniversite|kurum|üniversite / kurum|institution|university|affiliation',
  department: 'bölüm|fakülte / bölüm|department', degreeLevel: 'derece|eğitim seviyesi|degree',
  field: 'alan|araştırma alanı|field', researchInterests: 'araştırma ilgileri|araştırma alanları|ilgi alanları|research interests',
  scholarUrl: 'google scholar|akademik profil bağlantısı',
  biography: 'akademik biyografi|biyografi|özet|summary|biography|profile', methods: 'yöntemler|methods|skills|yetkinlikler',
  languages: 'diller|languages', publications: 'yayınlar|akademik yayınlar|publications|selected publications|araştırma çıktıları',
  education: 'eğitim|education', skip: 'deneyim|experience|iş deneyimi|projeler|projects|references|orcid'
};
const labels = new Map(Object.entries(headings).flatMap(([key, names]) => names.split('|').map(name => [name, key])));
const normalize = value => String(value ?? '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
const normalizedLabels = new Map([...labels].map(([name, key]) => [normalize(name), key]));
export function parseAcademicText(text) {
  text = text.replace(/^-- \d+ of \d+ --$/gm, '');
  const base = prefillCvFromText(text);
  const sections = {};
  let key;
  for (const line of text.split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
    const [heading, ...rest] = line.split(':');
    const next = normalizedLabels.get(normalize(heading.trim()));
    if (next) key = next;
    const value = next ? rest.join(':').trim() : line;
    if (value && key && key !== 'skip') (sections[key] ??= []).push(value);
  }
  const draft = {};
  const limits = { academicTitle: 100, institution: 200, department: 200, degreeLevel: 60, field: 150, methods: 2000, languages: 255 };
  for (const [field, lines] of Object.entries(sections)) {
    if (field === 'education') continue;
    draft[field] = (limits[field] && !['methods', 'languages'].includes(field) ? lines[0] : lines.join('\n')).slice(0, limits[field] ?? 4000);
  }
  const education = sections.education?.join(' ') || text;
  const degree = education.match(/yüksek lisans|ön lisans|lisans|doktora|ph\.?d\.?|master(?:'s)?|bachelor(?:'s)?/iu)?.[0];
  const school = base.education?.[0]?.school;
  if (!draft.degreeLevel && degree) draft.degreeLevel = degree;
  if (!draft.institution && school) draft.institution = school.slice(0, 200);
  if (!draft.methods && base.skills.length) draft.methods = base.skills.join(', ').slice(0, 2000);
  const orcid = text.match(orcidPattern)?.[0];
  if (orcid) draft.orcid = orcid;
  return draft;
}

const stopWords = new Set(['and', 'the', 'with', 'for', 'bir', 'ile', 'icin', 'veya', 'olarak', 'deneyimi', 'arastirma']);
function terms(value) {
  return new Set((normalize(value).match(/[\p{L}\d+#]+/gu) ?? [])
    .filter(word => !stopWords.has(word) && (word.length >= 3 || ['ai', 'ml', 'c', 'c#', 'go', 'r'].includes(word))));
}
function overlaps(value, target) {
  return [...terms(value)].some(word => target.has(word));
}
function degree(value) {
  return normalize(value).replace(/yuksek lisans|master(s)?|msc/g, 'master').replace(/doktora|doctorate|ph\.?d\.?/g, 'phd').replace(/lisans|bachelor(s)?|bsc/g, 'bachelor').trim();
}
export function combinedProfile(profile, works, career, opportunity) {
  const cv = buildAtsCvFromProfile(career);
  const firstEdu = career?.educations?.[0] ?? null;
  const careerLanguages = Array.isArray(career?.languages)
    ? career.languages.map((item) => (typeof item === 'string' ? item : item?.language)).filter(Boolean).join(', ')
    : '';
  const mergedProfile = {
    ...profile,
    degreeLevel: profile?.degreeLevel || firstEdu?.degree || '',
    institution: profile?.institution || firstEdu?.school || '',
    department: profile?.department || firstEdu?.fieldOfStudy || '',
    languages: profile?.languages || careerLanguages || '',
    biography: profile?.biography || career?.summary || ''
  };
  const snapshot = { ...mergedProfile, name: cv.name, works };
  if (!opportunity) return snapshot;
  const { title, field, description, degreeLevel, language } = opportunity;
  const target = [title, field, description].filter(Boolean).join(' ');
  const targetTerms = terms(target);
  const relevant = text => overlaps(text, targetTerms);
  const experiences = cv.experiences.filter(e => relevant(`${e.role} ${e.description}`));
  const skills = cv.skills.filter(relevant);
  const research = [mergedProfile.field, mergedProfile.researchInterests, mergedProfile.methods, mergedProfile.biography, mergedProfile.publications, ...works.map(w => w.title)].join(' ');
  const match = computeMatch({ skills, experiences, summary: research }, { title, description, snippet: field });
  const criteria = [];
  if (field) criteria.push({ label: 'Araştırma alanı', met: overlaps(research, terms(field)) });
  if (degreeLevel) criteria.push({ label: `Derece: ${degreeLevel}`, met: Boolean(mergedProfile.degreeLevel) && degree(degreeLevel).includes(degree(mergedProfile.degreeLevel)) });
  if (language) criteria.push({ label: `Dil: ${language}`, met: overlaps(mergedProfile.languages, terms(language)) });
  const academic = criteria.length ? Math.round(100 * criteria.filter(c => c.met).length / criteria.length) : null;
  const technical = match.matchedSkills.length + match.missingSkills.length ? match.components.skills : null;
  const professional = computeMatch({ skills, experiences }, { title, description, snippet: field });
  const careerScore = professional.matchedSkills.length + professional.missingSkills.length ? professional.components.skills : professional.components.text;
  const weights = [[academic, 45], [technical, 25], [careerScore, 20], [match.components.text, 10]].filter(([v]) => v !== null);
  const score = Math.round(weights.reduce((sum, [v, w]) => sum + v * w, 0) / weights.reduce((sum, [, w]) => sum + w, 0));
  return { ...snapshot, skills, experiences, match: { score, academic, professional: careerScore, criteria, matchedSkills: match.matchedSkills, missingSkills: match.missingSkills } };
}

export function academicPdfData(profile) {
  const sections = [
    ['Akademik unvan', profile.academicTitle], ['Kurum', profile.institution], ['Bölüm', profile.department],
    ['Derece', profile.degreeLevel], ['Araştırma alanı', profile.field], ['Araştırma ilgileri', profile.researchInterests],
    ['Yöntemler', profile.methods], ['Diller', profile.languages], ['ORCID', profile.orcid], ['Google Scholar', profile.scholarUrl],
    ['Araştırma çıktıları', profile.publications], ['Akademik yayınlar', profile.works.map(w => [w.title, w.venue, w.year, w.doi].filter(Boolean).join(' · ')).join('\n\n')]
  ];
  return { name: profile.name, summary: profile.biography, academicSections: sections, skills: profile.skills, experiences: profile.experiences };
}
