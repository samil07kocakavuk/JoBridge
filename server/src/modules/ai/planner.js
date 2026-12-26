import { AppError } from '../../lib/errors.js';
import { generateJson } from '../../integrations/gemini/client.js';
import { getToolCatalog } from './tools.js';
import { previewWorks, searchAuthors } from '../research/academic.service.js';
import { authorDraft } from '../research/academic-cv.js';
import { generateAcademicProfileDraft } from '../research/academic-ai.service.js';
import { buildFallbackSuggestions, normalizeSuggestions } from './suggestions.js';

export function buildAcademicDraftFromAuthor(author) {
  const draft = { ...authorDraft(author) };
  const institutions = Array.isArray(author?.institutions) ? author.institutions.filter(Boolean) : [];
  if (institutions.length) {
    draft.institution = String(institutions[0]).slice(0, 200);
  }
  return draft;
}

async function buildAuthorSelectionResponse(author, works = [], userId = null) {
  let draft = buildAcademicDraftFromAuthor(author);
  let usedAi = false;
  if (userId) {
    try {
      const aiResult = await generateAcademicProfileDraft({ userId, author, works });
      if (Object.keys(aiResult.draft ?? {}).length) {
        draft = { ...draft, ...aiResult.draft };
        usedAi = true;
      }
    } catch (error) {
      // Fall back to strictly verified OpenAlex fields without inventing biography.
      console.warn('[planner] AI academic draft failed, using verified OpenAlex fields:', error?.code || error?.message || error);
    }
  }
  const institutions = Array.isArray(author.institutions) ? author.institutions.filter(Boolean) : [];
  const steps = [];
  if (Object.keys(draft).length) {
    steps.push({
      tool: 'update_academic_profile',
      args: draft,
      label: 'Akademik profil bilgilerini kaydet'
    });
  }
  const validWorkIds = works
    .map((item) => String(item?.id ?? '').trim())
    .filter((id) => id.startsWith('https://openalex.org/W'));
  if (validWorkIds.length) {
    steps.push({
      tool: 'import_works',
      args: { authorId: author.id, workIds: validWorkIds },
      label: `${validWorkIds.length} yayını akademik profile aktar`
    });
  }

  const instHint = institutions.length > 1
    ? ` Birden fazla kurum bulundu; aşağıdan doğru olanı seçebilirsin.`
    : '';
  const worksHint = validWorkIds.length
    ? ` ${validWorkIds.length} yayın bulundu; aşağıdan açıp inceleyebilirsin.`
    : '';
  const sourceNote = usedAi
    ? 'profil ve yayın bilgilerini AI ile analiz edip'
    : 'doğrulanabilen OpenAlex alanlarını';
  return {
    reply: `${author.name} için ${sourceNote} hazırladım.${instHint}${worksHint} Onaylamadan önce alanları kontrol edip düzenleyebilirsin.`,
    steps,
    suggestions: [],
    extraData: { type: 'academic_works', author, works },
    institutionOptions: institutions
  };
}

function clean(value, max) {
  if (value == null) return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .filter((item) => item && ['user', 'assistant'].includes(item.role) && item.text)
    .slice(-10)
    .map((item) => ({ role: item.role, text: clean(item.text, 1500) }));
}

export async function planAssistant({ user, message, context = {}, history = [] }) {
  const previous = history.at(-1);
  const openAlexAuthorPattern = /https:\/\/openalex\.org\/A\d+/i;
  const matchedAuthorId = message.match(openAlexAuthorPattern)?.[0];
  const isNegativeSelection = /\b(ben degil|benim degil|vazgec|istemiyorum|iptal|hayir)\b/iu.test(
    String(message ?? '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i')
  );

  if (user.role === 'candidate' && matchedAuthorId && !isNegativeSelection) {
    try {
      const preview = await previewWorks(matchedAuthorId);
      if (preview?.author) {
        return await buildAuthorSelectionResponse(preview.author, preview.works ?? [], user.sub);
      }
    } catch (error) {
      console.warn('[planner] OpenAlex previewWorks failed:', error?.code || error?.message || error);
      return {
        reply: 'Bu yazar profili şu an OpenAlex üzerinden getirilemedi. Tekrar denememi ister misin?',
        steps: [],
        suggestions: normalizeSuggestions([
          { label: 'Tekrar dene', tone: 'positive' },
          { label: 'Vazgeç', tone: 'negative' }
        ])
      };
    }
  }

  const singleAuthor = previous?.role === 'assistant' && (previous.text.match(/https:\/\/openalex\.org\/A\d+/g) ?? []).length === 1;
  const orcidPattern = /\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i;
  const orcid = message.match(orcidPattern)?.[0] ?? (singleAuthor ? previous.text.match(orcidPattern)?.[0] : null);
  if (user.role === 'candidate' && orcid && /\b(doldur|aktar|güncelle|kaydet|profilim)\b/iu.test(message)
      && !/doldurma|aktarma|kaydetme|güncelleme/iu.test(message)) {
    const authors = await searchAuthors('', orcid);
    if (authors.length !== 1) {
      return {
        reply: 'Bu ORCID için tek bir araştırmacı bulunamadı. Numarayı kontrol edip tekrar yazar mısın?',
        steps: [],
        suggestions: normalizeSuggestions([
          { label: 'İsimle ara', tone: 'neutral' },
          { label: 'Vazgeç', tone: 'negative' }
        ])
      };
    }
    const author = authors[0];
    try {
      const preview = await previewWorks(author.id);
      return await buildAuthorSelectionResponse(preview?.author ?? author, preview?.works ?? [], user.sub);
    } catch (error) {
      console.warn('[planner] OpenAlex ORCID previewWorks failed, using author summary:', error?.code || error?.message || error);
      return await buildAuthorSelectionResponse(author, [], user.sub);
    }
  }
  const canSelectWorks = history.some(item => item.role === 'assistant' && item.text.includes('openalex.org/W'));
  const catalog = getToolCatalog(user.role, user).filter(tool => tool.name !== 'import_works' || canSelectWorks);
  if (!catalog.length) {
    throw new AppError('AI_TOOL_FORBIDDEN', 'Bu rol için kullanılabilir asistan aracı yok', 403);
  }

  const parsed = await generateJson({
    systemInstruction: `Sen JoBridge istihdam platformunun araç planlayıcısısın.
Kullanıcının mesajını ve verilen bağlamı incele. SADECE verilen araç kataloğundaki araçları kullan.
Kurallar:
1. Kullanıcı birden fazla iş istiyorsa hepsini sırayla planla. Örneğin "mülakat planla ve katılım zorunlu mesajı gönder" iki adım olmalı: önce schedule_interview, sonra send_application_message.
2. Bağlamda olmayan applicationId, jobId, cvId uydurma. Gerekli kimlik yoksa steps boş bırak ve reply içinde kullanıcıdan iste.
2b. İşveren kendi ilanlarını görmek istediğinde list_my_jobs, yeni iş ilanı açma sayfasına yönlendirmek istediğinde navigate({ page: "job_new" }) kullan. Tüm herkese açık ilan araması için search_jobs kullan. Akademik ilan yayınlama ve akademik ilan/başvuru yönetimi yalnızca Akademik Hesap özelliği açık aday veya admin kullanıcılarında (araç kataloğunda my_research_posts, research_applicants, create_research, list_employer_research varsa) kullanılabilir; işverenin kataloğunda akademik ilan açma/yönetme aracı yoksa navigate({ page: "academic_new" }) çağırma, bunun yerine akademik ilan işlemlerinin aday hesabındaki Akademik Hesap modundan yapıldığını söyle ve normal iş ilanı açma veya ilanları listeleme seçeneklerini sun. Aday hesabında akademik hesabı açık kullanıcı akademik ilanlarını görmek için my_research_posts, gelen akademik başvuruları görmek için research_applicants, kendi akademik başvuruları için research_applications kullanır.
2c. Salt okuma araçları (list_my_jobs, list_job_applicants, get_job_detail, get_gap_report, get_my_profile, list_my_interviews, list_my_applications, list_application_trash, list_saved_jobs, list_saved_research, get_company_profile, list_notifications, get_meet_status, get_test_summary, admin_platform_overview, admin_list_users, admin_list_jobs, admin_list_applications, list_my_conversations, search_jobs, search_research_opportunities, list_employer_research, list_employer_research_applications, my_research_posts, research_applicants, research_applications) kullanıcı onayı olmadan HEMEN çalışır ve sonuçlar arayüzde kart olarak gösterilir. Bu araçları planladığında reply içinde asla "getireyim mi?", "listeleyeyim mi?", "ister misiniz?" gibi soru/onay cümlesi yazma ve suggestions içine evet/hayır koyma; doğrudan "İlanlarınızı/bilgileri aşağıda özetledim." şeklinde tamamlanmış cümle yaz.
2d. İşveren "Bana ilan metni yaz" gibi hiçbir pozisyon adı, rol, teknoloji veya detay içermeyen genel bir istek gönderdiğinde draft_job çağırma; önce hangi pozisyon, şehir ve yetkinlikler için taslak istediğini sor (steps: [] döndür). Somut pozisyon/rol bilgisi verildiğinde draft_job çağır.
3. Tarih belirtilmemişse keyfi bir tarih uydurma; reply içinde tarih/saat iste. Tarih verilmişse Europe/Istanbul (+03:00) saat dilimini kullan ve ISO 8601 üret.
3b. İş başvurusu için aday profilini kullan, cvId verme; profili boşsa araç uydurma, önce Profil sayfasından profil bilgilerini doldurmasını iste. Akademik başvuruda kayıtlı profil ve tüm yayınların paylaşılacağını belirt. Kimlikleri ve akademik bilgileri uydurma; eksikleri sor.
3c. Kullanıcı akademik profilini kendi adıyla doldurmak istediğinde doğrudan search_authors çağır; reply içinde "Lütfen önce yazar araması yapalım" deme, bunun yerine "Aşağıdaki profillerden hangisi senin profilin?" diye sor. Sonuçlar zaten kart olarak gösterilecek, reply içinde ham id, ORCID URL veya JSON dizisi listeleme. Yazar seçildiğinde profil bilgilerini ve yayınlarını birlikte hazırla. import_works yalnız belirli yayın kimlikleri (preview_works çıktısındaki tam workIds) ile kullanılır; yazar kimliği yayın kimliği değildir.
4. Mesaj metnini kullanıcının istediği anlamı koruyarak yaz. "Katılım zorunludur" gibi açık ifadeyi aynen koru; gereksiz süsleme ekleme. İşveren bir başvuruyu reddederken açıklama belirttiyse update_application_status içinde rejectionReason alanına ekle.
5. Yan etkili araçlar onaydan önce çalışmaz. Planı hazırlarken "yapıldı/gönderildi" deme; "hazırladım, onayla" de.
6. Kullanıcı kataloğda olmayan bir şey isterse uydurma araç çağırma; eldeki araçlarla yapılabilecek en yakın işi öner veya açıkça desteklenmediğini söyle.
7. Samimi, sıcak, doğal ve kısa Türkçe reply yaz. Resmi "siz" dili yerine arkadaşça "sen" dili kullan (ör. "aşağıya bıraktım", "birlikte bakalım", "istersen hemen hazırlayabiliriz"). Salt okuma araçları henüz çalışmadığı için "listeliyorum", "0 ilan listelendi" gibi kesin ifadelerden kaçın; veri boşsa sistem doğrudan net mesaj döndürecektir. "CV" yerine aday tarafında "profil" ifadesini tercih et.
8. HER yanıtta "suggestions" alanında 2-4 adet kısa, tıklanabilir Türkçe hazır cevap ver. Eğer reply içinde kullanıcıya bir soru soruyorsan, onay istiyorsan veya bir işlem öneriyorsan ("... yapayım mı?", "... ister misin?", "... devam edeyim mi?", "... göstereyim mi?") mutlaka HEM olumlu (tone:"positive", örn. "Evet, devam et") HEM olumsuz (tone:"negative", örn. "Hayır, vazgeç") cevap ekle. Yan etkili steps ürettiysen suggestions alanını boş dizi [] bırak.
Sadece JSON döndür.
JSON şeması: {"reply":"kullanıcıya cevap","steps":[{"tool":"araç adı","args":{},"label":"adım etiketi"}],"suggestions":[{"label":"kısa hazır cevap","tone":"positive|negative|neutral"}]}`,
    userPrompt: JSON.stringify({
      now: new Date().toISOString(),
      role: user.role,
      message,
      context,
      history: cleanHistory(history),
      tools: catalog
    }),
    maxOutputTokens: 2800
  });

  const reply = clean(parsed.reply, 1200);
  const steps = Array.isArray(parsed.steps) ? parsed.steps.slice(0, 8) : [];
  const finalReply = reply || (steps.length ? 'İşlemi hazırladım; onayladığında uygulayacağım.' : 'Bu isteği yerine getirmek için biraz daha bilgiye ihtiyacım var.');
  const rawSuggestions = normalizeSuggestions(parsed.suggestions);
  const suggestions = rawSuggestions.length
    ? rawSuggestions
    : buildFallbackSuggestions({ reply: finalReply, role: user.role });
  return {
    reply: finalReply,
    steps,
    suggestions
  };
}
