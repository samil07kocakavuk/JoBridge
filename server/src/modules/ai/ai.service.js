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

function assertJobPromptSafe(prompt) {
  const text = normalizeIntentText(prompt);
  const reasons = [];

  if (/\b(?:[0-9]|1[0-7])\s*yas(?:inda|larinda)?\b/.test(text)) {
    reasons.push('18 yaş altı çalışan hedefi yasal değil.');
  }
  if (/gunde\s*(?:1[2-9]|[2-9][0-9])\s*saat|(?:1[2-9]|[2-9][0-9])\s*saat\s*(?:calis|mesai)/.test(text)) {
    reasons.push('Günlük 11 saati aşan çalışma hedefi ilan edilemez.');
  }
  if (/haftada\s*(?:4[6-9]|[5-9][0-9]|[0-9]{3,})\s*saat/.test(text)) {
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

  const ownJobs = await jobsService.listJobs({});
  const previousCompany = ownJobs.find((job) => job.employerId === employerId && job.company)?.company;
  const draft = {
    title: clean(parsed.title, 200) || 'Yeni İlan',
    company: clean(parsed.company, 200) || previousCompany || 'Şirketim',
    city: clean(parsed.city, 100) ?? '',
    salary: clean(parsed.salary, 100) ?? '',
    employmentType: clean(parsed.employmentType, 100) || 'Tam zamanlı',
    description: cleanLong(parsed.description, 10000) ?? '',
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

export async function tailorCvForJob(candidateId, { jobId, cvId } = {}) {
  let cv;
  if (cvId) {
    cv = await cvService.getCv(candidateId, cvId);
  } else {
    const cvs = await cvRepository.listByCandidate(candidateId);
    cv = cvs.find((item) => item.isActive) ?? cvs[0];
  }
  if (!cv) throw new AppError('CV_REQUIRED', 'Önce bir CV oluştur', 400);

  const job = await jobsService.getJob(jobId);

  const parsed = await generateJson({
    systemInstruction: `Sen halüsinasyonsuz çalışan bir CV adaptasyon uzmanısın.
Adayın mevcut CV'sindeki gerçek bilgileri hedef ilanın diline ve önceliklerine göre uyarla.
KATI KURALLAR:
1. Adayın CV'sinde hiç geçmeyen bir teknoloji, araç, şirket, pozisyon veya deneyim ASLA ekleme.
2. Yalnızca CV'de var olan gerçek bilgiyi, projeleri ve sorumlulukları ilanın aradığı yetkinliklere göre öne çıkar.
3. "skills" dizisinde sadece CV'de zaten var olan yetkinlikleri ilanla en alakalıdan başlayarak sırala; yeni yetkinlik ekleme.
4. İlanda olup CV'de bulunmayan yetkinlikleri "missingSkills" alanında şeffafça listele.
5. Türkçe, profesyonel ve net yaz. Sadece JSON döndür.
Şema: {"message":"kısa özet", "suggestions":{"headline":"", "summary":"", "skills":[""]}, "highlightedExperiences":["öne çıkarılacak deneyim/proje notu"], "missingSkills":[""]}`,
    userPrompt: `Hedef İlan: ${JSON.stringify({
      title: job.title,
      company: job.company,
      city: job.city,
      description: cleanLong(job.description, 2500),
      skills: job.skills
    })}\nAdayın Mevcut CV'si: ${JSON.stringify({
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
    message: clean(parsed.message, 1000) || 'CV bu ilana göre uyarlandı.',
    cvId: cv.id,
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

function detectIntent(message, role, context = {}) {
  const text = normalizeIntentText(message);

  if (role === 'employer') {
    if (/(ilan|is ilani).*(ac|olustur|yayinla)|(ac|olustur|yayinla).*(ilan)/.test(text)) return 'job.create';
    if (/(aday|basvuru).*(sec|sirala|uygun|incele|goster|puanla)|en uygun.*(aday|basvuru)/.test(text)) return 'applicants.rank';
    if (/(meet|mulakat|toplanti).*(planla|ayarla|olustur|kur|yap)|(planla|ayarla|olustur|kur).*(meet|mulakat|toplanti)/.test(text)) return 'interview.plan';
    if (/(mesaj|metin).*(duzelt|profesyonel|resmi|yaz|iyilestir)/.test(text)) return 'message.rewrite';
    return 'help';
  }

  if (role === 'candidate') {
    if (/(is|ilan).*(bul|oner|goster|ara)|bana uygun|uygun is/.test(text)) return 'jobs.recommend';
    if (/(cv|ozgecmis).*(duzelt|duzenle|iyilestir|ozet|yaz|gelistir)/.test(text)) return 'cv.assist';
    if (/(mesaj|metin).*(duzelt|profesyonel|resmi|yaz|iyilestir)/.test(text)) return 'message.rewrite';
    return 'help';
  }

  return 'help';
}

function rewriteTextFromMessage(message) {
  const raw = String(message ?? '').trim();
  const colon = raw.indexOf(':');
  if (colon >= 0) return raw.slice(colon + 1).trim();
  const dash = raw.indexOf('—');
  if (dash >= 0) return raw.slice(dash + 1).trim();
  return '';
}

function assistantHelp(role, context) {
  if (role === 'employer') {
    return {
      reply: 'İşveren asistanı hazır. Örnekler: “İstanbul’da Node.js ilanı aç”, “Bu ilandaki en uygun 5 adayı göster”, “Ayşe ile yarın 14:00 Meet planla”.',
      data: null
    };
  }
  if (role === 'candidate') {
    return {
      reply: 'Aday asistanı hazır. Örnekler: “Bana uygun Node.js işlerini bul”, “CV’mi daha teknik yap”, “Şu mesajı düzelt: selam mülakata gelir misin?”.',
      data: null
    };
  }
  return { reply: 'Bu asistan aday ve işveren hesapları için çalışır.', data: null };
}

export async function assistantReply(user, { message, context = {} } = {}) {
  const role = user.role;
  const normalizedMessage = normalizeIntentText(message);
  const intent = detectIntent(message, role, context);

  if (
    intent === 'help' &&
    role === 'employer' &&
    /(is|ilan)[a-z]*\s+(bul|ara|goster)|is ariyorum|uygun is|basvur/.test(normalizedMessage)
  ) {
    return {
      reply: 'Şu an işveren hesabındasınız. İş ilanı arayıp başvurmak için aday hesabıyla giriş yapmalısınız. Demo aday hesabı: demo.candidate@jobbridge.dev / DemoAday123!',
      data: null
    };
  }
  const jobId = context.jobId || null;
  const cvId = context.cvId || null;

  if (intent === 'job.create') {
    if (role !== 'employer') return assistantHelp(role, context);
    const { draft } = await draftJobFromPrompt(user.sub, message);
    return {
      reply: 'İlan taslağını hazırladım. Alanları kontrol edip yayınlayabilirsin.',
      data: { type: 'job_draft', draft }
    };
  }

  if (intent === 'applicants.rank') {
    if (!jobId) {
      return { reply: 'Hangi ilan için adayları sıralayacağımı bilmiyorum. Önce bir ilanın başvuranlar ekranını aç.', data: null };
    }
    const result = await rankApplicantsForJob(user.sub, jobId, message);
    return {
      reply: result.summary || 'En uygun adayları sıraladım.',
      data: { type: 'applicants', jobId, ...result }
    };
  }

  if (intent === 'interview.plan') {
    if (!jobId) {
      return { reply: 'Hangi ilandaki aday için Meet planlayacağımı bilmiyorum. Önce bir ilanın başvuranlar ekranını aç.', data: null };
    }
    return {
      reply: 'Meet mülakatını planlamak için onayını bekliyorum.',
      action: { type: 'plan_interview', jobId, prompt: message },
      data: null
    };
  }

  if (intent === 'jobs.recommend') {
    const result = await recommendJobsFromPrompt(user.sub, message);
    return {
      reply: result.summary || 'CV’ine ve isteğine göre ilanları seçtim.',
      data: { type: 'jobs', ...result }
    };
  }

  if (intent === 'cv.assist') {
    const result = await assistCv(user.sub, { cvId, prompt: message });
    return {
      reply: result.message,
      data: { type: 'cv', ...result }
    };
  }

  if (intent === 'message.rewrite') {
    const text = rewriteTextFromMessage(message);
    if (!text) {
      return { reply: 'Mesajı şu formatta yaz: “Şu mesajı düzelt: selam mülakata gelir misin?”', data: null };
    }
    const result = await rewriteMessage(text);
    return { reply: 'Mesajı yeniden yazdım.', data: { type: 'message', ...result } };
  }

  return assistantHelp(role, context);
}
