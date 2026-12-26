import { AppError } from '../../lib/errors.js';
import { generateJson } from '../../integrations/gemini/client.js';
import * as jobsService from '../jobs/jobs.service.js';
import * as applicationsService from '../applications/applications.service.js';
import { getMyCompany } from '../companies/companies.service.js';
import { profileService } from '../profile/profile.service.js';
import { buildAtsCvFromProfile } from '../cv/cv.profile-sync.js';

function clean(value, max) {
  if (value == null) return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : null;
}

function cleanLong(value, max) {
  if (value == null) return null;
  const text = String(value).replace(/\r\n/g, '\n').trim();
  return text ? text.slice(0, max) : null;
}

function cleanSkills(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const result = [];
  for (const item of value) {
    const text = clean(item, 100);
    if (!text) continue;
    const key = text.toLocaleLowerCase('tr-TR');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(text);
    if (result.length >= 30) break;
  }
  return result;
}

function assertJobPromptSafe(prompt) {
  const text = normalizeIntentText(prompt);
  const reasons = [];

  if (/\b(?:[0-9]|1[0-7])\s*yas(?:inda|larinda)?\b/.test(text)) {
    reasons.push('18 yaş altı çalışan hedefi yasal değil.');
  }
  if (
    /(?:gunde|gunluk)\s*(?:1[2-9]|[2-9][0-9])\s*saat|(?<!(?:haftada|haftalik|ayda|aylik)\s)\b(?:1[2-9]|[2-9][0-9])\s*saat\s*(?:calis|mesai)/.test(
      text
    )
  ) {
    reasons.push('Günlük 11 saati aşan çalışma hedefi ilan edilemez.');
  }
  if (/(?:haftada|haftalik)\s*(?:4[6-9]|[5-9][0-9]|[0-9]{3,})\s*saat/.test(text)) {
    reasons.push('Haftalık 45 saati aşan çalışma hedefi ilan edilemez.');
  }
  if (/(tatil|izin|bayram|mola)\s*(yok|olmayacak)|(yok|olmayacak)\s*(tatil|izin|bayram|mola)/.test(text)) {
    reasons.push('Tatil/izin/mola hakkını kaldıran ifade kullanılamaz.');
  }
  if (/\b(kole|angarya|zorla calistir|kacak isci)\b/.test(text)) {
    reasons.push('Kölelik/angarya veya kaçak çalıştırma ifadesi kullanılamaz.');
  }

  if (reasons.length) {
    throw new AppError(
      'JOB_CONTENT_UNSAFE',
      `İlan metni güvenlik kontrolünden geçemedi: ${reasons.join(' ')}`,
      422,
      { reasons }
    );
  }
}

export async function draftJobFromPrompt(employerId, prompt) {
  assertJobPromptSafe(prompt);

  const parsed = await generateJson({
    systemInstruction: `Sen bir iş ilanı editörüsün. Kullanıcının doğal dil isteğinden sadece JSON üret.
Kurallar: kullanıcının verdiği somut başlık, şehir, maaş, çalışma tipi ve yetkinlikleri koru. Metinde olmayan şirket, konum, yan hak veya deneyim uydurma; eksik alanları null/boş bırak. "Şirketimiz bünyesinde" gibi genel kalıp ekleme. Açıklama profesyonel, Türkçe ve 3000 karakteri geçmesin. skills kısa teknik yetkinlik adları olsun. Sadece JSON döndür.
Şema: {"title":"","company":"","city":"","salary":"","employmentType":"Tam zamanlı","description":"","skills":[],"status":"open"}`,
    userPrompt: `İşveren isteği:\n---\n${prompt}\n---`,
    maxOutputTokens: 2500
  });

  const title = clean(parsed.title, 200);
  const description = cleanLong(parsed.description, 10000) ?? '';
  if (!title && !description) {
    throw new AppError(
      'AI_DRAFT_NEEDS_DETAILS',
      'İlan taslağı hazırlayabilmem için pozisyon adını, şehri ve temel nitelikleri paylaşır mısın?',
      422
    );
  }

  let employerCompany = null;
  try {
    employerCompany = await getMyCompany(employerId);
  } catch (error) {
    // Fallback gracefully in isolated/memory test runs.
    console.warn('[ai] getMyCompany failed during job draft:', error?.code || error?.message || error);
  }
  const draft = {
    title: title || 'Yeni İlan',
    company: clean(parsed.company, 200) || employerCompany?.name?.trim() || 'Şirketim',
    city: clean(parsed.city, 100) ?? '',
    salary: clean(parsed.salary, 100) ?? '',
    employmentType: clean(parsed.employmentType, 100) || 'Tam zamanlı',
    description,
    skills: cleanSkills(parsed.skills),
    status: parsed.status === 'closed' ? 'closed' : 'open'
  };
  return { draft };
}

export async function createJobFromPrompt(employerId, prompt) {
  const { draft } = await draftJobFromPrompt(employerId, prompt);
  const job = await jobsService.createJob(employerId, draft);
  return { job, draft };
}

export async function rankApplicantsForJob(employerId, jobId, prompt = '', limit = 5) {
  const applicants = await applicationsService.listApplicantsForJob(employerId, jobId);
  if (!applicants.length) {
    throw new AppError('NO_APPLICANTS', 'Bu ilanda başvuru yok', 404);
  }

  const compact = applicants.slice(0, 40).map((item) => {
    const snapshot = item.cvSnapshot;
    const experiences = Array.isArray(snapshot?.experiences) ? snapshot.experiences : [];
    const projects = Array.isArray(snapshot?.projects) ? snapshot.projects : [];
    const educations = Array.isArray(snapshot?.education)
      ? snapshot.education
      : Array.isArray(snapshot?.educations)
        ? snapshot.educations
        : [];
    return {
      applicationId: item.id,
      candidateName: item.candidateName,
      email: item.candidateEmail,
      status: item.status,
      matchScore: item.matchScore,
      technicalScore: item.technicalScore,
      headline: snapshot?.headline ?? item.cv?.headline ?? null,
      skills: snapshot?.skills ?? item.cv?.skills ?? [],
      experienceCount: snapshot ? experiences.length : (item.cv?.experienceCount ?? 0),
      projectCount: projects.length,
      educationCount: educations.length
    };
  });

  const parsed = await generateJson({
    systemInstruction: `Sen bir işe alım analistisin. Verilen başvurular içinden istek ve aday verilerine göre en uygun adayları seç.
Sadece verilen adayları kullan; aday uydurma. Teknik skor, uyum skoru, yetkinlik ve deneyimi birlikte değerlendir. Kullanıcı özel bir ölçüt verdiyse onu önceliklendir.
Sadece JSON döndür.
Şema: {"summary":"kısa gerekçe", "ranking":[{"applicationId":"","candidateName":"","reason":"neden uygun"}]}`,
    userPrompt: `İstenen seçim: ${prompt || 'En uygun adayları seç'}\nEn fazla ${limit} aday döndür.\n\nBaşvurular:\n${JSON.stringify(compact)}`,
    maxOutputTokens: 2200
  });

  const byId = new Map(applicants.map((item) => [item.id, item]));
  const byName = new Map(applicants.map((item) => [String(item.candidateName ?? '').toLowerCase(), item]));
  const ranked = [];
  const seen = new Set();
  for (const entry of Array.isArray(parsed.ranking) ? parsed.ranking : []) {
    const applicant = byId.get(entry.applicationId) || byName.get(String(entry.candidateName ?? '').toLowerCase());
    if (!applicant || seen.has(applicant.id)) continue;
    seen.add(applicant.id);
    ranked.push({
      applicationId: applicant.id,
      candidateName: applicant.candidateName,
      candidateEmail: applicant.candidateEmail,
      status: applicant.status,
      matchScore: applicant.matchScore,
      technicalScore: applicant.technicalScore,
      headline: applicant.cvSnapshot?.headline ?? applicant.cv?.headline ?? null,
      skills: applicant.cvSnapshot?.skills ?? applicant.cv?.skills ?? [],
      reason: clean(entry.reason, 500) || 'Uyum skoru ve yetkinlikleriyle öne çıkıyor.'
    });
    if (ranked.length >= limit) break;
  }

  if (!ranked.length) {
    throw new AppError('AI_RANKING_EMPTY', 'AI uygun aday sıralaması üretemedi', 502);
  }
  return { summary: clean(parsed.summary, 1000) || '', candidates: ranked };
}

export async function recommendJobsFromPrompt(candidateId, prompt) {
  const result = await jobsService.listRecommendedJobs(candidateId, {});
  const top = result.jobs.slice(0, 20).map((item) => ({
    id: item.id,
    title: item.title,
    company: item.company,
    city: item.city,
    skills: item.skills ?? [],
    matchScore: item.match.score,
    applied: Boolean(item.application)
  }));

  const parsed = await generateJson({
    systemInstruction: `Sen bir kariyer koçusun. Adayın profili ve isteğine göre verilen ilanlar arasından en uygun en fazla 5 ilanı seç.
Sadece verilen ilanları kullan; ilan uydurma. Uyum skorunu ve adayın isteğini birlikte değerlendir.
Sadece JSON döndür.
Şema: {"summary":"kısa değerlendirme", "jobs":[{"jobId":"","reason":"neden uygun"}]}`,
    userPrompt: `Adayın isteği: ${prompt}\nProfil: ${JSON.stringify(result.cv)}\nİlanlar: ${JSON.stringify(top)}`,
    maxOutputTokens: 1600
  });

  const byId = new Map(result.jobs.map((item) => [item.id, item]));
  const jobs = [];
  const seen = new Set();
  for (const entry of Array.isArray(parsed.jobs) ? parsed.jobs : []) {
    const job = byId.get(entry.jobId);
    if (!job || seen.has(job.id)) continue;
    seen.add(job.id);
    jobs.push({ ...job, reason: clean(entry.reason, 500) || 'Profiliniz ve tercihlerinizle uyumlu görünüyor.' });
    if (jobs.length >= 5) break;
  }

  return { summary: clean(parsed.summary, 1000) || '', cv: result.cv, jobs };
}

async function requireProfileCv(candidateId) {
  const profile = await profileService.getProfile(candidateId);
  if (!profile) {
    throw new AppError('CV_REQUIRED', 'Profil bilgisi bulunamadı', 400);
  }
  const cv = buildAtsCvFromProfile(profile);
  const hasContent = Boolean(
    cv.headline?.trim() ||
    cv.summary?.trim() ||
    cv.skills?.length ||
    cv.experiences?.length ||
    cv.education?.length
  );
  if (!hasContent) {
    throw new AppError('CV_REQUIRED', 'Önce profil bilgilerinizi tamamlayın', 400);
  }
  return cv;
}

export async function assistCv(candidateId, { prompt } = {}) {
  const cv = await requireProfileCv(candidateId);

  const parsed = await generateJson({
    systemInstruction: `Sen bir kariyer profili editörüsün. Adayın mevcut profil bilgilerini ve isteğini kullanarak yalnızca profildeki gerçek bilgileri iyileştir.
Yeni şirket, tarih, eğitim veya yetkinlik uydurma. Eksik bilgiyi null bırak. Türkçe, profesyonel ve ölçülü yaz.
Sadece JSON döndür.
Şema: {"message":"kısa açıklama", "suggestions":{"headline":"","summary":"","skills":[""]}}`,
    userPrompt: `Profil: ${JSON.stringify({ title: cv.title, headline: cv.headline, summary: cv.summary, skills: cv.skills, experiences: cv.experiences })}\nİstek: ${prompt}`,
    maxOutputTokens: 1600
  });

  return {
    message: clean(parsed.message, 1000) || 'Profil için öneriler hazır.',
    suggestions: {
      headline: clean(parsed.suggestions?.headline, 200) ?? null,
      summary: cleanLong(parsed.suggestions?.summary, 4000) ?? null,
      skills: cleanSkills(parsed.suggestions?.skills)
    }
  };
}

export async function tailorCvForJob(candidateId, { jobId } = {}) {
  const cv = await requireProfileCv(candidateId);
  const job = await jobsService.getJob(jobId);

  const parsed = await generateJson({
    systemInstruction: `Sen halüsinasyonsuz çalışan bir profil adaptasyon uzmanısın.
Adayın mevcut profilindeki gerçek bilgileri hedef ilanın diline ve önceliklerine göre uyarla.
KATI KURALLAR:
1. Adayın profilinde hiç geçmeyen bir teknoloji, araç, şirket, pozisyon veya deneyim ASLA ekleme.
2. Yalnızca profilde var olan gerçek bilgiyi, projeleri ve sorumlulukları ilanın aradığı yetkinliklere göre öne çıkar.
3. "skills" dizisinde sadece profilde zaten var olan yetkinlikleri ilanla en alakalıdan başlayarak sırala; yeni yetkinlik ekleme.
4. İlanda olup profilde bulunmayan yetkinlikleri "missingSkills" alanında şeffafça listele.
5. Türkçe, profesyonel ve net yaz. Sadece JSON döndür.
Şema: {"message":"kısa özet", "suggestions":{"headline":"", "summary":"", "skills":[""]}, "highlightedExperiences":["öne çıkarılacak deneyim/proje notu"], "missingSkills":[""]}`,
    userPrompt: `Hedef İlan: ${JSON.stringify({
      title: job.title,
      company: job.company,
      city: job.city,
      description: cleanLong(job.description, 2500),
      skills: job.skills
    })}\nAdayın Mevcut Profili: ${JSON.stringify({
      title: cv.title,
      headline: cv.headline,
      summary: cv.summary,
      skills: cv.skills,
      experiences: cv.experiences,
      projects: cv.projects,
      education: cv.education
    })}`,
    maxOutputTokens: 1800
  });

  const existingSkillMap = new Map(
    (cv.skills ?? []).map((skill) => [String(skill).toLocaleLowerCase('tr-TR'), skill])
  );
  const reorderedSkills = cleanSkills(parsed.suggestions?.skills).filter((skill) =>
    existingSkillMap.has(skill.toLocaleLowerCase('tr-TR'))
  );
  for (const original of cv.skills ?? []) {
    if (!reorderedSkills.some((s) => s.toLocaleLowerCase('tr-TR') === original.toLocaleLowerCase('tr-TR'))) {
      reorderedSkills.push(original);
    }
  }

  return {
    message: clean(parsed.message, 1000) || 'Profiliniz bu ilana göre uyarlandı.',
    cvId: cv.id ?? null,
    cvTitle: cv.title,
    jobId: job.id,
    jobTitle: job.title,
    suggestions: {
      headline: clean(parsed.suggestions?.headline, 200) ?? cv.headline ?? null,
      summary: cleanLong(parsed.suggestions?.summary, 4000) ?? cv.summary ?? null,
      skills: reorderedSkills
    },
    highlightedExperiences: Array.isArray(parsed.highlightedExperiences)
      ? parsed.highlightedExperiences.map((item) => clean(item, 300)).filter(Boolean).slice(0, 6)
      : [],
    missingSkills: cleanSkills(parsed.missingSkills)
  };
}

export async function rewriteMessage(text, tone = 'profesyonel') {
  const parsed = await generateJson({
    systemInstruction: `Sen bir iletişim editörüsün. Kullanıcının mesajını ${tone} tonda, kısa ve doğal biçimde yeniden yaz.
Anlamı değiştirme, yeni bilgi ekleme, alıcıya hakaret/abartı ekleme. Sadece JSON döndür.
Şema: {"text":""}`,
    userPrompt: `Mesaj:\n---\n${text}\n---`,
    maxOutputTokens: 900
  });
  const rewritten = cleanLong(parsed.text, 4000);
  if (!rewritten) throw new AppError('AI_REWRITE_EMPTY', 'AI mesajı yeniden yazamadı', 502);
  return { text: rewritten };
}

function normalizeIntentText(value) {
  return String(value ?? '')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i')
    .replace(/\s+/g, ' ')
    .trim();
}


