const VALID_TONES = new Set(['positive', 'negative', 'neutral']);

function normalizeText(value) {
  return String(value ?? '')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanLabel(value, max = 80) {
  if (value == null) return '';
  return String(value)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function cleanReplyText(value, max = 200) {
  if (value == null) return '';
  return String(value)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function inferSuggestionTone(label) {
  const text = normalizeText(label);
  if (!text) return 'neutral';

  if (
    /^(hayir|vazgec|iptal|istemiyorum|gerek yok|simdilik|simdi degil|kalsin|silme|yapma|gonderme|bosver|reddet|olmaz|yok\b)/.test(text) ||
    /\b(hayir|vazgec|istemiyorum|gerek yok|simdi degil|kalsin|bosver)\b/.test(text)
  ) {
    return 'negative';
  }

  if (
    /^(evet|olur|tamam|onayla|devam|uygula|gonder|yayinla|basvur|planla|ekle|kaydet|goster|istiyorum|tabii|kesinlikle|harika|kabul|tekrar dene)/.test(text)
  ) {
    return 'positive';
  }

  return 'neutral';
}

export function normalizeSuggestions(raw, max = 4) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const result = [];

  for (const item of raw) {
    let label = '';
    let text = '';
    let explicitTone = '';

    if (typeof item === 'string') {
      label = cleanLabel(item, 80);
      text = label;
    } else if (item && typeof item === 'object') {
      label = cleanLabel(item.label ?? item.text ?? item.title, 80);
      text = cleanReplyText(item.text ?? item.prompt ?? label, 200) || label;
      explicitTone = String(item.tone ?? '').toLowerCase();
    }

    if (!label || !text) continue;
    const key = normalizeText(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const tone = VALID_TONES.has(explicitTone) ? explicitTone : inferSuggestionTone(label);
    result.push({ label, text, tone });
    if (result.length >= max) break;
  }

  return result;
}

export function isYesNoQuestion(reply) {
  const text = normalizeText(reply);
  if (!text) return false;

  if (/\b(hangisi|hangi |kac |ne zaman|saat kacta|tarih ve saat|hangi ilan|hangi aday)\b/.test(text)) {
    return false;
  }

  return (
    /\b(mi|mu)\s*\?/.test(text) ||
    /\b(eyim|ayim|elim|alim)\s+mi\b/.test(text) ||
    /\b(ister misin|ister misiniz|olur mu|uygun mu|onayliyor musun|onayliyor musunuz|devam edeyim|devam edelim|emin misin|kabul ediyor musun|olsun mu)\b/.test(text) ||
    (/\?\s*$/.test(text) && /\b(yapayim|ekleyeyim|gondereyim|gostereyim|bulayim|arayayim|olusturayim|hazirlayayim|siralayayim|uygulayayim|iptal edeyim|sileyim|guncelleyeyim|yayinlayayim|basvurayim|geri cekeyim|paylasayim|getireyim|ozetleyeyim|yazayim)\b/.test(text))
  );
}

function yesNoSuggestionsForText(text) {
  if (/iptal/.test(text)) {
    return [
      { label: 'Evet, iptal et', tone: 'positive' },
      { label: 'Hayır, kalsın', tone: 'negative' }
    ];
  }
  if (/\bsil/.test(text)) {
    return [
      { label: 'Evet, sil', tone: 'positive' },
      { label: 'Hayır, vazgeç', tone: 'negative' }
    ];
  }
  if (/geri cek/.test(text)) {
    return [
      { label: 'Evet, geri çek', tone: 'positive' },
      { label: 'Hayır, kalsın', tone: 'negative' }
    ];
  }
  if (/basvur/.test(text)) {
    return [
      { label: 'Evet, başvur', tone: 'positive' },
      { label: 'Hayır, şimdilik değil', tone: 'negative' }
    ];
  }
  if (/yayinla|ilan ac/.test(text)) {
    return [
      { label: 'Evet, yayınla', tone: 'positive' },
      { label: 'Hayır, düzenle', tone: 'negative' }
    ];
  }
  if (/gonder/.test(text)) {
    return [
      { label: 'Evet, gönder', tone: 'positive' },
      { label: 'Hayır, değiştir', tone: 'negative' }
    ];
  }
  if (/mulakat|planla/.test(text)) {
    return [
      { label: 'Evet, planla', tone: 'positive' },
      { label: 'Hayır, farklı tarih', tone: 'negative' }
    ];
  }
  if (/uygula|guncelle|kaydet|ekle|aktar/.test(text)) {
    return [
      { label: 'Evet, uygula', tone: 'positive' },
      { label: 'Hayır, kalsın', tone: 'negative' }
    ];
  }
  if (/goster|listele|bul|ara|oner|ozetle|getir|sirala/.test(text)) {
    return [
      { label: 'Evet, göster', tone: 'positive' },
      { label: 'Hayır, gerek yok', tone: 'negative' }
    ];
  }
  return [
    { label: 'Evet, devam et', tone: 'positive' },
    { label: 'Hayır, vazgeç', tone: 'negative' }
  ];
}

export function buildFallbackSuggestions({
  reply = '',
  role = 'candidate',
  hasPlan = false,
  data = null
} = {}) {
  if (hasPlan) return [];
  const text = normalizeText(reply);
  const employer = role === 'employer';

  if (isYesNoQuestion(reply)) {
    return normalizeSuggestions(yesNoSuggestionsForText(text));
  }

  const admin = role === 'admin';
  const type = data?.type;
  if (type === 'jobs') {
    if (data.emptyKind === 'admin_jobs' || admin) {
      return normalizeSuggestions(['Platform özetini göster', 'Kullanıcıları listele', 'Başvuruları listele']);
    }
    const count = data.jobs?.length ?? 0;
    return normalizeSuggestions(
      count <= 1
        ? ['Bana birkaç ilan daha öner', 'Profilimi göster']
        : ['Daha fazla ilan öner', 'Profilimi göster', 'Başvurularımı özetle']
    );
  }
  if (type === 'jobs_search') {
    return normalizeSuggestions(
      employer
        ? ['İlanlarımı göster', 'Yeni ilan taslağı hazırla']
        : ['Profilime uygun ilanları öner', 'Başvurularımı özetle']
    );
  }
  if (type === 'employer_jobs') {
    return normalizeSuggestions(
      data.jobs?.length
        ? ['Yeni ilan taslağı hazırla', 'Mülakatlarımı göster', 'Mesajlarımı göster']
        : ['İstanbul’da Node.js backend ilanı aç', 'Bana ilan metni yaz']
    );
  }
  if (type === 'employer_research') {
    return normalizeSuggestions(
      employer
        ? (data.opportunities?.length
            ? ['Akademik başvurularımı göster', 'İlanlarımı göster']
            : ['İlanlarımı göster', 'Yeni ilan taslağı hazırla'])
        : (data.opportunities?.length
            ? ['Akademik ilanlarıma gelen başvuruları göster', 'Akademik profilimi göster', 'Araştırma fırsatlarını göster']
            : ['Akademik profilimi göster', 'Araştırma fırsatlarını göster'])
    );
  }
  if (type === 'employer_research_applications') {
    return normalizeSuggestions(
      employer
        ? ['Akademik ilanlarımı göster', 'İlanlarımı göster']
        : ['Açtığım akademik ilanları göster', 'Akademik profilimi göster']
    );
  }
  if (type === 'research_applications') {
    return normalizeSuggestions(['Araştırma fırsatlarını göster', 'Akademik profilimi göster']);
  }
  if (type === 'applicants') {
    return normalizeSuggestions(
      data.candidates?.length
        ? ['En yüksek 3 adayı göster', 'Mülakat planlamak istiyorum', 'Adaya mesaj metni yaz']
        : ['İlanlarımı göster', 'Aday havuzunu yeniden sırala']
    );
  }
  if (type === 'academic_authors') {
    const authors = data.authors ?? [];
    if (!authors.length) {
      return normalizeSuggestions([{ label: 'ORCID ile ara', tone: 'neutral' }, { label: 'Vazgeç', tone: 'negative' }]);
    }
    if (authors.length === 1) {
      return normalizeSuggestions([
        { label: 'Evet, bu benim profilim', text: `Bu benim profilim: ${authors[0].name} (${authors[0].id})`, tone: 'positive' },
        { label: 'Hayır, bu ben değilim', tone: 'negative' }
      ]);
    }
    return normalizeSuggestions([
      ...authors.slice(0, 3).map((author, index) => ({
        label: `${index + 1}. ${author.name} (${author.worksCount ?? 0} yayın)`.slice(0, 76),
        text: `Bu benim profilim: ${author.name} (${author.id})`,
        tone: 'neutral'
      })),
      { label: 'Hiçbiri benim değil', tone: 'negative' }
    ]);
  }
  if (type === 'academic_works' || type === 'academic_profile') {
    return normalizeSuggestions(['Akademik profilimi göster', 'Araştırma fırsatlarını göster']);
  }
  if (type === 'applications') {
    if (data.emptyKind === 'trash' || employer) {
      return normalizeSuggestions(['İlanlarımı göster', 'Mülakatlarımı göster', 'Mesajlarımı göster']);
    }
    if (data.emptyKind === 'admin_applications' || admin) {
      return normalizeSuggestions(['Platform özetini göster', 'İlanları listele', 'Kullanıcıları listele']);
    }
    return normalizeSuggestions(['Mülakatı olan başvurularımı göster', 'Bana uygun ilanları bul']);
  }
  if (type === 'company_profile') {
    return normalizeSuggestions(['İlanlarımı göster', 'Google Meet durumumu göster', 'Mülakatlarımı göster']);
  }
  if (type === 'profile') {
    return normalizeSuggestions(['Profilimi güçlendir', 'Profilime uygun ilanları bul']);
  }
  if (type === 'cv') {
    return normalizeSuggestions(['Özetimi daha teknik yap', 'Yetkinliklerimi geliştir', 'Bu profile uygun ilanları bul']);
  }
  if (type === 'message') {
    return normalizeSuggestions(['Daha resmi yaz', 'Daha kısa yaz', 'Daha samimi yaz']);
  }
  if (type === 'interviews') {
    return normalizeSuggestions(['Mesajlarımı göster', employer ? 'İlanlarımı göster' : 'Başvurularımı özetle']);
  }
  if (type === 'conversations') {
    return normalizeSuggestions(['Mesaj metni yaz', employer ? 'Mülakatlarımı göster' : 'Başvurularımı özetle']);
  }
  if (type === 'notifications') {
    return normalizeSuggestions(
      (data.unreadCount ?? 0) > 0
        ? ['Tüm bildirimleri okundu işaretle', employer ? 'İlanlarımı göster' : 'Başvurularımı özetle']
        : [employer ? 'İlanlarımı göster' : 'Başvurularımı özetle', 'Mesajlarımı göster']
    );
  }
  if (type === 'meet_status' || type === 'test_summary') {
    return normalizeSuggestions(
      employer
        ? ['İlanlarımı göster', 'Mülakatlarımı göster', 'Mesajlarımı göster']
        : ['Başvurularımı özetle', 'Mülakatlarımı göster']
    );
  }
  if (type === 'admin_overview' || admin) {
    return normalizeSuggestions(['Platform özetini göster', 'Kullanıcıları listele', 'İlanları listele', 'Başvuruları listele']);
  }
  if (type === 'plan_result') {
    const failed = (data.results ?? []).some((item) => !item.ok);
    return normalizeSuggestions(
      failed
        ? [{ label: 'Tekrar dene', tone: 'positive' }, { label: 'Planı yeniden oluştur', tone: 'neutral' }, { label: 'Vazgeç', tone: 'negative' }]
        : employer
          ? ['İlanlarımı göster', 'Mülakatlarımı göster']
          : ['Başvurularımı özetle', 'Bana uygun ilanları bul']
    );
  }

  if (/tarih|saat|zaman/.test(text)) {
    return normalizeSuggestions(['Yarın 14:00', 'Cuma 10:00', { label: 'Vazgeç', tone: 'negative' }]);
  }
  if (/akademik/.test(text) && employer) {
    return normalizeSuggestions(['İlanlarımı göster', 'İstanbul’da yazılım ilanı taslağı yaz', 'Mesajlarımı göster']);
  }
  if (/ilan/.test(text)) {
    return normalizeSuggestions(
      employer
        ? ['İlanlarımı göster', 'İstanbul’da yazılım ilanı taslağı yaz']
        : ['Bana uygun ilanları bul', 'Profilimi göster']
    );
  }
  if (/profil|\bcv\b/.test(text)) {
    return normalizeSuggestions(
      employer
        ? ['Şirket profilimi göster', 'İlanlarımı göster']
        : ['Profilimi göster', 'Profilimi güçlendir']
    );
  }
  if (/mesaj/.test(text)) {
    return normalizeSuggestions(['Mesajı daha resmi yap', 'Mesajı daha kısa yap']);
  }
  if (/basvuru/.test(text)) {
    return normalizeSuggestions(
      employer
        ? ['İlanlarımı göster', 'Çöp kutusundaki başvuruları göster', 'Mülakatlarımı göster']
        : ['Başvurularımı özetle', 'Mülakatlarımı göster']
    );
  }

  return normalizeSuggestions(
    employer
      ? ['İlanlarımı göster', 'Mesajlarımı göster', 'Mülakatlarımı göster']
      : ['Profilimi göster', 'Bana uygun ilanları bul', 'Başvurularımı özetle']
  );
}
