import { generateJson } from '../../integrations/gemini/client.js';
import { profileService } from '../profile/profile.service.js';
import { authorDraft } from './academic-cv.js';
import { researchProfileSchema } from './research.schemas.js';
import * as researchService from './research.service.js';
import * as academicService from './academic.service.js';

const ORCID_REGEX = /\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i;

const FIELD_LIMITS = {
  academicTitle: 100,
  institution: 200,
  department: 200,
  degreeLevel: 60,
  field: 150,
  researchInterests: 4000,
  methods: 2000,
  languages: 255,
  biography: 4000,
  orcid: 50,
  scholarUrl: 300
};

function cleanStr(value, max) {
  if (value == null) return '';
  return String(value).replace(/\r\n/g, '\n').trim().slice(0, max);
}

export function sanitizeAcademicAiDraft(raw = {}) {
  const candidate = {};
  for (const [key, max] of Object.entries(FIELD_LIMITS)) {
    const value = cleanStr(raw?.[key], max);
    if (!value) continue;
    if (key === 'orcid') {
      const match = value.match(ORCID_REGEX);
      if (!match) continue;
      candidate.orcid = match[0];
      continue;
    }
    if (key === 'scholarUrl') {
      if (!/^https?:\/\//i.test(value)) continue;
    }
    candidate[key] = value;
  }
  const parsed = researchProfileSchema.safeParse(candidate);
  return parsed.success ? parsed.data : {};
}

function compactCareerProfile(profile) {
  if (!profile) return null;
  const fullName = [profile.firstName, profile.lastName].filter(Boolean).join(' ').trim();
  const customLinks = Array.isArray(profile.customLinks)
    ? profile.customLinks.map((item) => ({ label: item?.label, url: item?.url })).filter((item) => item.url)
    : [];
  return {
    name: fullName || undefined,
    headline: profile.headline || undefined,
    summary: profile.summary ? String(profile.summary).slice(0, 1800) : undefined,
    industry: profile.industry || undefined,
    city: profile.city || undefined,
    country: profile.country || undefined,
    linkedinUrl: profile.linkedinUrl || undefined,
    githubUrl: profile.githubUrl || undefined,
    portfolioUrl: profile.portfolioUrl || undefined,
    customLinks: customLinks.slice(0, 10),
    skills: (profile.skills ?? [])
      .map((item) => (typeof item === 'string' ? item : item?.name))
      .filter(Boolean)
      .slice(0, 40),
    educations: (profile.educations ?? []).slice(0, 6).map((edu) => ({
      school: edu.school,
      degree: edu.degree,
      fieldOfStudy: edu.fieldOfStudy,
      startMonth: edu.startMonth,
      endMonth: edu.endMonth,
      isCurrent: Boolean(edu.isCurrent)
    })),
    experiences: (profile.experiences ?? []).slice(0, 10).map((exp) => ({
      title: exp.title,
      company: exp.company,
      startMonth: exp.startMonth,
      endMonth: exp.endMonth,
      isCurrent: Boolean(exp.isCurrent),
      description: exp.description ? String(exp.description).slice(0, 500) : undefined
    })),
    projects: (profile.projects ?? []).slice(0, 8).map((proj) => ({
      name: proj.name,
      technologies: (proj.technologies ?? []).slice(0, 10),
      description: proj.description ? String(proj.description).slice(0, 350) : undefined
    })),
    certificates: (profile.certificates ?? []).slice(0, 10).map((cert) => ({
      name: cert.name,
      issuer: cert.issuer
    })),
    languages: (profile.languages ?? []).slice(0, 10).map((lang) => ({
      language: lang.language,
      proficiency: lang.proficiency
    }))
  };
}

function compactWorks(works) {
  if (!Array.isArray(works)) return [];
  return [...works]
    .sort((a, b) => Number(b.citations ?? 0) - Number(a.citations ?? 0) || Number(b.year ?? 0) - Number(a.year ?? 0))
    .slice(0, 25)
    .map((work) => ({
      title: cleanStr(work.title, 220),
      venue: cleanStr(work.venue, 120) || undefined,
      year: work.year ?? undefined,
      citations: Number(work.citations ?? 0)
    }));
}

export async function generateAcademicProfileDraft({
  userId,
  author = null,
  works = null,
  existing = null
}) {
  const [careerRaw, existingProfile, savedWorks] = await Promise.all([
    userId ? profileService.getProfile(userId).catch(() => null) : Promise.resolve(null),
    existing ? Promise.resolve(existing) : (userId ? researchService.getProfile(userId).catch(() => ({})) : Promise.resolve({})),
    Array.isArray(works) ? Promise.resolve(works) : (userId ? academicService.listWorks(userId).catch(() => []) : Promise.resolve([]))
  ]);

  const career = compactCareerProfile(careerRaw);
  const worksSample = compactWorks(savedWorks);
  const cleanAuthor = author
    ? {
        name: cleanStr(author.name, 140),
        orcid: cleanStr(author.orcid, 80) || undefined,
        worksCount: Number(author.worksCount ?? 0),
        citedByCount: Number(author.citedByCount ?? 0),
        institutions: Array.isArray(author.institutions) ? author.institutions.filter(Boolean).slice(0, 6) : [],
        topics: Array.isArray(author.topics) ? author.topics.filter(Boolean).slice(0, 10) : []
      }
    : null;

  const parsed = await generateJson({
    systemInstruction: `Sen halüsinasyonsuz çalışan bir akademik profil editörüsün.
Verilen mesleki profil, mevcut akademik profil, OpenAlex yazar bilgileri ve yayın başlıklarından YALNIZCA doğrulanabilen gerçek bilgileri kullanarak akademik profil alanlarını oluştur.
KATI KURALLAR:
1. Veri içinde açıkça desteklenmeyen bir unvan, derece, bölüm, üniversite, ORCID veya Scholar URL ASLA uydurma; emin olmadığın alanı boş string "" bırak.
2. "biography" alanına mesleki özeti olduğu gibi kopyalama; varsa eğitim, araştırma alanları, yöntemler ve yayın konularını akademik bir dille (Türkçe, doğal ve özlü, 2-3 cümle) sentezle. Yeterli akademik bağlam yoksa "" bırak.
3. "institution" alanını varsa güncel eğitim veya OpenAlex kurum listesindeki en güncel kurumdan al.
4. "department" ve "degreeLevel" alanlarını yalnızca eğitim/deneyim verisinde açıkça geçiyorsa doldur (ör. "Lisans", "Yüksek Lisans", "Doktora").
5. "academicTitle" alanını yalnızca açıkça geçiyorsa doldur (ör. "Prof. Dr.", "Doç. Dr.", "Dr. Öğr. Üyesi", "Araştırma Görevlisi").
6. "field" kısa tek ana araştırma alanı olsun; "researchInterests" virgülle ayrılmış ilgili konular olsun.
7. "methods" alanında profildeki gerçek araştırma/teknik yöntem ve araçları (varsa) yaz; ilgisiz kişisel/genel ifadeler ekleme.
8. "orcid" yalnızca XXXX-XXXX-XXXX-XXXX biçiminde gerçek veri varsa yaz.
9. "scholarUrl" yalnızca gerçek Google Scholar URL'si varsa yaz.
10. "languages" yalnızca profilde kayıtlı dilleri yaz.
11. Sadece JSON döndür.
Şema: {"draft":{"academicTitle":"","institution":"","department":"","degreeLevel":"","field":"","researchInterests":"","methods":"","languages":"","biography":"","orcid":"","scholarUrl":""},"note":"Kullanıcıya kısa Türkçe açıklama"}`,
    userPrompt: JSON.stringify({
      career,
      existingAcademicProfile: existingProfile,
      openAlexAuthor: cleanAuthor,
      publicationsSample: worksSample
    }),
    maxOutputTokens: 1600
  });

  const draft = sanitizeAcademicAiDraft(parsed?.draft ?? parsed);
  const authorFallback = cleanAuthor ? authorDraft(cleanAuthor) : {};
  if (!draft.orcid && authorFallback.orcid) draft.orcid = authorFallback.orcid;
  if (!draft.field && authorFallback.field) draft.field = authorFallback.field;
  if (!draft.researchInterests && authorFallback.researchInterests) {
    draft.researchInterests = authorFallback.researchInterests;
  }

  return {
    draft,
    note: cleanStr(parsed?.note, 400) || 'Profil bilgilerinden ve yayınlardan akademik alanlar hazırlandı.',
    institutionOptions: cleanAuthor?.institutions ?? []
  };
}
