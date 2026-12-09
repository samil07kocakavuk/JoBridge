import { AppError } from '../../lib/errors.js';
import { generateJson } from '../../integrations/gemini/client.js';
import * as jobsService from '../jobs/jobs.service.js';
import * as applicationsService from '../applications/applications.service.js';
import * as cvService from '../cv/cv.service.js';
import { cvRepository } from '../cv/cv.repository.js';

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

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isoOrNull(date) {
  return date ? date.toISOString() : null;
}

export async function createJobFromPrompt(employerId, prompt) {
  const parsed = await generateJson({
    systemInstruction: `Sen bir iş ilanı editörüsün. Kullanıcının doğal dil isteğinden sadece JSON üret.
Kurallar: metinde verilmeyen kritik bilgileri uydurma; eksikse null/boş bırak. Açıklama profesyonel, Türkçe ve 3000 karakteri geçmesin. skills kısa teknik yetkinlik adları olsun. Sadece JSON döndür.
Şema: {"title":"","company":"","city":"","salary":"","employmentType":"Tam zamanlı","description":"","skills":[],"status":"open"}`,
    userPrompt: `İşveren isteği:\n---\n${prompt}\n---`,
    maxOutputTokens: 2500
  });

  const ownJobs = await jobsService.listJobs({});
  const previousCompany = ownJobs.find((job) => job.employerId === employerId && job.company)?.company;
  const input = {
    title: clean(parsed.title, 200) || 'Yeni İlan',
    company: clean(parsed.company, 200) || previousCompany || 'Şirketim',
    city: clean(parsed.city, 100) ?? '',
    salary: clean(parsed.salary, 100) ?? '',
    employmentType: clean(parsed.employmentType, 100) || 'Tam zamanlı',
    description: cleanLong(parsed.description, 10000) ?? '',
    skills: cleanSkills(parsed.skills),
    status: parsed.status === 'closed' ? 'closed' : 'open'
  };
  const job = await jobsService.createJob(employerId, input);
  return { job, draft: input };
}

export async function rankApplicantsForJob(employerId, jobId, prompt = '', limit = 5) {
  const applicants = await applicationsService.listApplicantsForJob(employerId, jobId);
  if (!applicants.length) {
    throw new AppError('NO_APPLICANTS', 'Bu ilanda başvuru yok', 404);
  }

  const compact = applicants.slice(0, 40).map((item) => ({
    applicationId: item.id,
    candidateName: item.candidateName,
    email: item.candidateEmail,
    status: item.status,
    matchScore: item.matchScore,
    technicalScore: item.technicalScore,
    headline: item.cv?.headline ?? null,
    skills: item.cv?.skills ?? [],
    experienceCount: item.cv?.experienceCount ?? 0
  }));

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
      headline: applicant.cv?.headline ?? null,
      skills: applicant.cv?.skills ?? [],
      reason: clean(entry.reason, 500) || 'Uyum skoru ve yetkinlikleriyle öne çıkıyor.'
    });
    if (ranked.length >= limit) break;
  }

  if (!ranked.length) {
    throw new AppError('AI_RANKING_EMPTY', 'AI uygun aday sıralaması üretemedi', 502);
  }
  return { summary: clean(parsed.summary, 1000) || '', candidates: ranked };
}

export async function planInterviewFromPrompt(employerId, jobId, prompt) {
  const applicants = await applicationsService.listApplicantsForJob(employerId, jobId);
  if (!applicants.length) {
    throw new AppError('NO_APPLICANTS', 'Bu ilanda başvuru yok', 404);
  }

  const compact = applicants.slice(0, 40).map((item) => ({
    applicationId: item.id,
    candidateName: item.candidateName,
    email: item.candidateEmail
  }));

  const now = new Date();
  const parsed = await generateJson({
    systemInstruction: `Sen bir mülakat planlama asistanısın. Kullanıcının doğal dil isteğinden adayı ve toplantı zamanını çıkar.
Sadece verilen aday listesinden seçim yap. Tarihleri saat dilimiyle ISO 8601 formatında ver; varsayılan saat dilimi Europe/Istanbul (+03:00). Emin olmadığın tarihi uydurma; kullanıcı tarih vermediyse yarın aynı saat için 30 dakikalık bir aralık öner.
Sadece JSON döndür.
Şema: {"applicationId":"","title":"","description":"","startAt":"ISO","endAt":"ISO","attendees":[]}`,
    userPrompt: `Şu an: ${now.toISOString()}\nİstek: ${prompt}\n\nAdaylar:\n${JSON.stringify(compact)}`,
    maxOutputTokens: 1200
  });

  const applicant = applicants.find((item) => item.id === parsed.applicationId)
    || applicants.find((item) => String(item.candidateName ?? '').toLowerCase() === String(parsed.candidateName ?? '').toLowerCase());
  if (!applicant) {
    throw new AppError('AI_APPLICANT_NOT_FOUND', 'AI verilen aday listesinden bir aday seçemedi', 422);
  }

  const start = parseDate(parsed.startAt);
  if (!start) {
    throw new AppError('AI_DATE_NOT_FOUND', 'AI geçerli bir toplantı zamanı üretemedi', 422);
  }
  let end = parseDate(parsed.endAt);
  if (!end || end <= start) end = new Date(start.getTime() + 30 * 60 * 1000);

  const interview = {
    title: clean(parsed.title, 200) || `Mülakat: ${applicant.candidateName || 'Aday'}`,
    description: cleanLong(parsed.description, 2000) || '',
    startAt: isoOrNull(start),
    endAt: isoOrNull(end),
    attendees: Array.isArray(parsed.attendees) ? parsed.attendees.filter((email) => typeof email === 'string' && email.includes('@')).slice(0, 20) : []
  };

  const result = await applicationsService.scheduleApplicationInterview(employerId, applicant.id, interview);
  return { application: result, interview: result.interview, prompt };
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
    systemInstruction: `Sen bir kariyer koçusun. Adayın CV'si ve isteğine göre verilen ilanlar arasından en uygun en fazla 5 ilanı seç.
Sadece verilen ilanları kullan; ilan uydurma. Uyum skorunu ve adayın isteğini birlikte değerlendir.
Sadece JSON döndür.
Şema: {"summary":"kısa değerlendirme", "jobs":[{"jobId":"","reason":"neden uygun"}]}`,
    userPrompt: `Adayın isteği: ${prompt}\nCV: ${JSON.stringify(result.cv)}\nİlanlar: ${JSON.stringify(top)}`,
    maxOutputTokens: 1600
  });

  const byId = new Map(result.jobs.map((item) => [item.id, item]));
  const jobs = [];
  const seen = new Set();
  for (const entry of Array.isArray(parsed.jobs) ? parsed.jobs : []) {
    const job = byId.get(entry.jobId);
    if (!job || seen.has(job.id)) continue;
    seen.add(job.id);
    jobs.push({ ...job, reason: clean(entry.reason, 500) || 'CV ve tercihlerinizle uyumlu görünüyor.' });
    if (jobs.length >= 5) break;
  }

  return { summary: clean(parsed.summary, 1000) || '', cv: result.cv, jobs };
}

export async function assistCv(candidateId, { cvId, prompt } = {}) {
  let cv;
  if (cvId) {
    cv = await cvService.getCv(candidateId, cvId);
  } else {
    const cvs = await cvRepository.listByCandidate(candidateId);
    cv = cvs.find((item) => item.isActive) ?? cvs[0];
  }
  if (!cv) throw new AppError('CV_REQUIRED', 'Önce bir CV oluştur', 400);

  const parsed = await generateJson({
    systemInstruction: `Sen bir CV editörüsün. Adayın mevcut CV'sini ve isteğini kullanarak yalnızca CV'deki gerçek bilgileri iyileştir.
Yeni şirket, tarih, eğitim veya yetkinlik uydurma. Eksik bilgiyi null bırak. Türkçe, profesyonel ve ölçülü yaz.
Sadece JSON döndür.
Şema: {"message":"kısa açıklama", "suggestions":{"headline":"","summary":"","skills":[""]}}`,
    userPrompt: `CV: ${JSON.stringify({ title: cv.title, headline: cv.headline, summary: cv.summary, skills: cv.skills, experiences: cv.experiences })}\nİstek: ${prompt}`,
    maxOutputTokens: 1600
  });

  return {
    message: clean(parsed.message, 1000) || 'CV için öneriler hazır.',
    cvId: cv.id,
    suggestions: {
      headline: clean(parsed.suggestions?.headline, 200) ?? null,
      summary: cleanLong(parsed.suggestions?.summary, 4000) ?? null,
      skills: cleanSkills(parsed.suggestions?.skills)
    }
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
