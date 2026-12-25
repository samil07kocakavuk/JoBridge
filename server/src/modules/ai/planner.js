import { AppError } from '../../lib/errors.js';
import { generateJson } from '../../integrations/gemini/client.js';
import { getToolCatalog } from './tools.js';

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
  const catalog = getToolCatalog(user.role);
  if (!catalog.length) {
    throw new AppError('AI_TOOL_FORBIDDEN', 'Bu rol için kullanılabilir asistan aracı yok', 403);
  }

  const parsed = await generateJson({
    systemInstruction: `Sen JoBridge istihdam platformunun araç planlayıcısısın.
Kullanıcının mesajını ve verilen bağlamı incele. SADECE verilen araç kataloğundaki araçları kullan.
Kurallar:
1. Kullanıcı birden fazla iş istiyorsa hepsini sırayla planla. Örneğin "mülakat planla ve katılım zorunlu mesajı gönder" iki adım olmalı: önce schedule_interview, sonra send_application_message.
2. Bağlamda olmayan applicationId, jobId, cvId uydurma. Gerekli kimlik yoksa steps boş bırak ve reply içinde kullanıcıdan iste.
3. Tarih belirtilmemişse keyfi bir tarih uydurma; reply içinde tarih/saat iste. Tarih verilmişse Europe/Istanbul (+03:00) saat dilimini kullan ve ISO 8601 üret.
3b. İş başvurusu için aday profilini kullan, cvId verme. Akademik başvuruda kayıtlı profil ve tüm yayınların paylaşılacağını belirt. Kimlikleri ve akademik bilgileri uydurma; eksikleri sor.
4. Mesaj metnini kullanıcının istediği anlamı koruyarak yaz. "Katılım zorunludur" gibi açık ifadeyi aynen koru; gereksiz süsleme ekleme.
5. Yan etkili araçlar onaydan önce çalışmaz. Planı hazırlarken "yapıldı/gönderildi" deme; "hazırladım, onayla" de.
6. Kullanıcı kataloğda olmayan bir şey isterse uydurma araç çağırma; eldeki araçlarla yapılabilecek en yakın işi öner veya açıkça desteklenmediğini söyle.
7. Kısa, doğal Türkçe reply yaz. Sadece JSON döndür.
JSON şeması: {"reply":"kullanıcıya cevap","steps":[{"tool":"araç adı","args":{},"label":"adım etiketi"}]}`,
    userPrompt: JSON.stringify({
      now: new Date().toISOString(),
      role: user.role,
      message,
      context,
      history: cleanHistory(history),
      tools: catalog
    }),
    maxOutputTokens: 1800
  });

  const reply = clean(parsed.reply, 1200);
  const steps = Array.isArray(parsed.steps) ? parsed.steps.slice(0, 8) : [];
  return {
    reply: reply || (steps.length ? 'İşlemi hazırladım; onayladığında uygulayacağım.' : 'Bu isteği yerine getirmek için biraz daha bilgiye ihtiyacım var.'),
    steps
  };
}
