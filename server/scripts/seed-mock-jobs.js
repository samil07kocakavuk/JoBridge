import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/db.js';
import { normalizeSkill } from '../src/lib/skills.js';
import { computeMatch } from '../src/modules/matching/matching.service.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const companyUploadDir = path.resolve(here, '../uploads/company');
fs.mkdirSync(companyUploadDir, { recursive: true });

function toSqlDate(date) {
  return date.toISOString().slice(0, 23).replace('T', ' ');
}

function hoursAgo(hours) {
  return new Date(Date.now() - hours * 60 * 60 * 1000);
}

function buildCompanySvg({ bg, accent, initials }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" role="img" aria-label="${initials}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg}"/>
      <stop offset="100%" stop-color="${accent}"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#g)"/>
  <circle cx="96" cy="30" r="18" fill="rgba(255,255,255,0.16)"/>
  <text x="64" y="76" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="44" font-weight="800" fill="#ffffff" letter-spacing="-1">${initials}</text>
</svg>`;
}

const MOCK_COMPANIES = [
  {
    slug: 'trendyol-tech',
    employerId: '22222222-2222-4222-8222-000000000001',
    employerName: 'Selin Yılmaz',
    employerEmail: 'selin.yilmaz@trendyol-mock.jobridge.local',
    name: 'Trendyol Tech',
    city: 'İstanbul',
    industry: 'E-Ticaret & Teknoloji',
    tagline: 'Yüksek trafikli dağıtık sistemler ve lojistik mühendisliği',
    companySize: '1000+',
    foundedYear: 2010,
    website: 'https://tech.trendyol.com',
    about: 'Yüksek trafikli mikroservis mimarileri, arama-öneri sistemleri ve lojistik optimizasyonu geliştiren mühendislik organizasyonu.',
    logoColors: { bg: '#ea580c', accent: '#f97316', initials: 'TT' }
  },
  {
    slug: 'midas-tech',
    employerId: '22222222-2222-4222-8222-000000000002',
    employerName: 'Kaan Demir',
    employerEmail: 'kaan.demir@midas-mock.jobridge.local',
    name: 'Midas Tech',
    city: 'İstanbul',
    industry: 'Fintech',
    tagline: 'Her yatırımcı için hızlı ve erişilebilir sermaye piyasaları',
    companySize: '201-500',
    foundedYear: 2020,
    website: 'https://www.getmidas.com',
    about: 'Bireysel yatırımcılar için düşük gecikmeli borsa emir iletimi, finansal veri akışı ve mobil yatırım deneyimi geliştiren teknoloji şirketi.',
    logoColors: { bg: '#1d4ed8', accent: '#3b82f6', initials: 'MD' }
  },
  {
    slug: 'insider-one',
    employerId: '22222222-2222-4222-8222-000000000003',
    employerName: 'Ece Arslan',
    employerEmail: 'ece.arslan@insider-mock.jobridge.local',
    name: 'Insider One',
    city: 'İstanbul',
    industry: 'SaaS & Yapay Zeka',
    tagline: 'Küresel ölçekte yapay zeka destekli müşteri deneyimi platformu',
    companySize: '1000+',
    foundedYear: 2012,
    website: 'https://useinsider.com',
    about: 'Küresel ölçekte çok kanallı müşteri deneyimi ve gerçek zamanlı kişiselleştirme platformu sunan B2B SaaS teknoloji şirketi.',
    logoColors: { bg: '#0f172a', accent: '#2563eb', initials: 'IN' }
  },
  {
    slug: 'papara-tech',
    employerId: '22222222-2222-4222-8222-000000000004',
    employerName: 'Burak Kaya',
    employerEmail: 'burak.kaya@papara-mock.jobridge.local',
    name: 'Papara Teknoloji',
    city: 'İstanbul',
    industry: 'Fintech & Ödeme Sistemleri',
    tagline: '20+ milyon kullanıcıya kesintisiz finansal teknoloji deneyimi',
    companySize: '501-1000',
    foundedYear: 2016,
    website: 'https://www.papara.com',
    about: 'Anlık para transferleri, kart sistemleri ve açık bankacılık API’leri geliştiren yeni nesil finansal teknoloji şirketi.',
    logoColors: { bg: '#111827', accent: '#475569', initials: 'PP' }
  },
  {
    slug: 'peak-engineering',
    employerId: '22222222-2222-4222-8222-000000000005',
    employerName: 'Deniz Şahin',
    employerEmail: 'deniz.sahin@peak-mock.jobridge.local',
    name: 'Peak Engineering',
    city: 'İstanbul',
    industry: 'Mobil Oyun & Veri Platformları',
    tagline: 'Milyonlarca eşzamanlı oyuncuya hizmet veren mühendislik stüdyosu',
    companySize: '201-500',
    foundedYear: 2010,
    website: 'https://peak.com',
    about: 'Yüz milyonlarca oyuncuya ulaşan mobil oyunlar, gerçek zamanlı telemetri ve yüksek ölçekli backend servisleri geliştiren teknoloji stüdyosu.',
    logoColors: { bg: '#0284c7', accent: '#0ea5e9', initials: 'PK' }
  },
  {
    slug: 'iyzico-engineering',
    employerId: '22222222-2222-4222-8222-000000000006',
    employerName: 'Zeynep Koç',
    employerEmail: 'zeynep.koc@iyzico-mock.jobridge.local',
    name: 'Iyzico Engineering',
    city: 'İstanbul',
    industry: 'Ödeme Altyapıları',
    tagline: 'Güvenli ve yüksek erişilebilirlikli dijital ödeme altyapıları',
    companySize: '201-500',
    foundedYear: 2013,
    website: 'https://www.iyzico.com',
    about: 'E-ticaret işletmeleri için yüksek erişilebilirlikli ödeme geçidi, sahtekarlık önleme ve sanal POS çözümleri üreten mühendislik ekibi.',
    logoColors: { bg: '#0369a1', accent: '#2563eb', initials: 'IY' }
  },
  {
    slug: 'hepsiburada-tech',
    employerId: '22222222-2222-4222-8222-000000000007',
    employerName: 'Mert Aydın',
    employerEmail: 'mert.aydin@hb-mock.jobridge.local',
    name: 'Hepsiburada Tech',
    city: 'İstanbul',
    industry: 'E-Ticaret & Bulut',
    tagline: 'Veri güdümlü e-ticaret ve akıllı lojistik platformu',
    companySize: '1000+',
    foundedYear: 2000,
    website: 'https://www.hepsiburada.com',
    about: 'Pazaryeri, akıllı fiyatlama, depo otomasyonu ve bulut yerli veri platformları geliştiren Ar-Ge merkezi.',
    logoColors: { bg: '#c2410c', accent: '#ea580c', initials: 'HB' }
  },
  {
    slug: 'aselsan-bilisim',
    employerId: '22222222-2222-4222-8222-000000000008',
    employerName: 'Emre Çelik',
    employerEmail: 'emre.celik@aselsan-mock.jobridge.local',
    name: 'Aselsan Bilişim Ar-Ge',
    city: 'Ankara',
    industry: 'Gömülü Sistemler & Savunma Yazılımı',
    tagline: 'Gerçek zamanlı kritik sistemler ve gömülü yazılım mimarisi',
    companySize: '1000+',
    foundedYear: 1975,
    website: 'https://www.aselsan.com',
    about: 'Gerçek zamanlı gömülü yazılımlar, haberleşme protokolleri ve yüksek güvenilirlikli kontrol sistemleri geliştiren mühendislik merkezi.',
    logoColors: { bg: '#1e3a8a', accent: '#1d4ed8', initials: 'AB' }
  },
  {
    slug: 'cybershield',
    employerId: '22222222-2222-4222-8222-000000000009',
    employerName: 'Derya Öztürk',
    employerEmail: 'derya.ozturk@cybershield-mock.jobridge.local',
    name: 'CyberShield Security',
    city: 'Ankara',
    industry: 'Siber Güvenlik',
    tagline: 'Proaktif bulut güvenliği ve DevSecOps otomasyonu',
    companySize: '51-200',
    foundedYear: 2019,
    website: 'https://cybershield.example.com',
    about: 'Kurumsal bulut güvenliği, sızma testleri, SIEM/SOAR otomasyonu ve sıfır güven mimarileri sunan güvenlik teknolojileri şirketi.',
    logoColors: { bg: '#0f766e', accent: '#10b981', initials: 'CS' }
  },
  {
    slug: 'cloud4next',
    employerId: '22222222-2222-4222-8222-000000000010',
    employerName: 'Tolga Aksoy',
    employerEmail: 'tolga.aksoy@cloud4next-mock.jobridge.local',
    name: 'Cloud4Next',
    city: 'İzmir',
    industry: 'Bulut Altyapı & DevOps',
    tagline: 'Kubernetes ve çoklu bulut geliştirici platformları',
    companySize: '51-200',
    foundedYear: 2021,
    website: 'https://cloud4next.example.com',
    about: 'Kubernetes, dağıtık gözlemlenebilirlik ve çoklu bulut otomasyon platformları geliştiren altyapı şirketi.',
    logoColors: { bg: '#0284c7', accent: '#38bdf8', initials: 'C4' }
  },
  {
    slug: 'picasso-ai',
    employerId: '22222222-2222-4222-8222-000000000011',
    employerName: 'Alper Yıldız',
    employerEmail: 'alper.yildiz@picassoai-mock.jobridge.local',
    name: 'Picasso AI Labs',
    city: 'Uzaktan',
    industry: 'Üretken Yapay Zeka',
    tagline: 'Doğrulanmış kurumsal RAG ve otonom ajan sistemleri',
    companySize: '11-50',
    foundedYear: 2023,
    website: 'https://picassoai.example.com',
    about: 'Çok modlu LLM orkestrasyonu, RAG pipeline’ları ve kurumsal yapay zeka ajanları geliştiren ürün laboratuvarı.',
    logoColors: { bg: '#4f46e5', accent: '#6366f1', initials: 'PA' }
  },
  {
    slug: 'kora-studio',
    employerId: '22222222-2222-4222-8222-000000000012',
    employerName: 'İrem Kılıç',
    employerEmail: 'irem.kilic@kora-mock.jobridge.local',
    name: 'Kora Digital Studio',
    city: 'İzmir',
    industry: 'Ürün Tasarımı & SaaS',
    tagline: 'Veri yoğun B2B ürünler için yalın tasarım sistemleri',
    companySize: '11-50',
    foundedYear: 2020,
    website: 'https://korastudio.example.com',
    about: 'B2B analitik ürünleri ve tasarım sistemleri geliştiren kullanıcı deneyimi odaklı ürün şirketi.',
    logoColors: { bg: '#be123c', accent: '#e11d48', initials: 'KD' }
  },
  {
    slug: 'obss-tech',
    employerId: '22222222-2222-4222-8222-000000000013',
    employerName: 'Hakan Güneş',
    employerEmail: 'hakan.gunes@obss-mock.jobridge.local',
    name: 'OBSS Tech',
    city: 'Ankara',
    industry: 'Kurumsal Yazılım & Danışmanlık',
    tagline: 'Ölçeklenebilir kurumsal yazılım ve kalite mühendisliği',
    companySize: '501-1000',
    foundedYear: 2005,
    website: 'https://obss.tech',
    about: 'Büyük ölçekli kurumsal uygulamalar, test otomasyonu ve veri mühendisliği projeleri yürüten yazılım şirketi.',
    logoColors: { bg: '#334155', accent: '#0f172a', initials: 'OB' }
  },
  {
    slug: 'veloce-mobility',
    employerId: '22222222-2222-4222-8222-000000000014',
    employerName: 'Cem Polat',
    employerEmail: 'cem.polat@veloce-mock.jobridge.local',
    name: 'Veloce Mobility Labs',
    city: 'Bursa',
    industry: 'Otomotiv Yazılımı & IoT',
    tagline: 'Bağlantılı elektrikli araçlar için telemetri bulut platformu',
    companySize: '51-200',
    foundedYear: 2022,
    website: 'https://velocemobility.example.com',
    about: 'Elektrikli araç telemetrisi, batarya yönetim sistemleri ve bağlantılı araç bulut platformları geliştiren teknoloji şirketi.',
    logoColors: { bg: '#059669', accent: '#10b981', initials: 'VM' }
  }
];

const MOCK_JOBS = [
  {
    id: '11111111-1111-4111-8111-000000000101',
    title: 'Senior Backend Engineer (Node.js / Distributed Systems)',
    company: 'Trendyol Tech',
    city: 'İstanbul',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '135.000 - 175.000 TL',
    postedHoursAgo: 4,
    skills: ['Node.js', 'TypeScript', 'PostgreSQL', 'MySQL', 'Redis', 'Kafka', 'Docker', 'Kubernetes'],
    snippet: 'Saniyede on binlerce istek karşılayan sipariş ve kampanya servislerinin tasarımı, ölçeklenmesi ve yüksek erişilebilirlik iyileştirmeleri.',
    description: `Rol ve Ekip Hakkında
Trendyol Checkout & Order Management ekibi içinde, milyonlarca aktif kullanıcının sipariş yaşam döngüsünü yöneten yüksek hacimli servislerin mimarisinden ve geliştirilmesinden sorumlu olacaksınız. Ekibimiz ürün yöneticileri, SRE ve veri mühendisleriyle otonom sprint döngüleriyle çalışır; İstanbul Maslak lokasyonumuzda haftada 2 gün iş yerinde hibrit modelle görev yapılmaktadır.

Sorumluluklar
• Yüksek trafikli Node.js / TypeScript mikroservislerini olay güdümlü (Kafka) mimariyle tasarlamak ve geliştirmek
• MySQL ve Redis katmanlarında sorgu optimizasyonu, kilitleme analizi ve önbellek stratejileri kurgulamak
• P99 yanıt süresini 80 ms altında tutacak performans profilleme ve yük testlerini yürütmek
• Idempotency, outbox pattern, circuit breaker ve dağıtık kilit mekanizmalarıyla veri tutarlılığını güvence altına almak
• Code review süreçlerinde aktif rol almak ve junior/mid geliştiricilere teknik mentorluk yapmak
• OpenTelemetry, Prometheus ve Grafana üzerinden servis SLO/SLI metriklerini tanımlamak ve alarm akışlarını yönetmek

Aranan Nitelikler
• Bilgisayar Mühendisliği veya ilgili teknik bölümlerden mezun (veya eşdeğer pratik deneyim)
• En az 5 yıl backend geliştirme, en az 3 yıl Node.js & TypeScript ile production deneyimi
• İlişkisel veritabanlarında (MySQL / PostgreSQL) indeksleme, transaction izolasyon seviyeleri ve şema tasarımı konusunda derin bilgi
• Apache Kafka veya RabbitMQ ile asenkron mesajlaşma ve retry/DLQ yönetimi tecrübesi
• Docker ve Kubernetes ortamlarında CI/CD ve sıfır kesintili deployment pratiği

Tercih Edilen Artı Nitelikler
• Go veya Java ile hibrit mikroservis geliştirmiş olmak
• Büyük e-ticaret kampanya dönemlerinde (Black Friday vb.) kapasite planlaması tecrübesi

Sunduklarımız ve Yan Haklar
• Rekabetçi baz maaş + yıllık iki dönem performans primi
• Kapsamlı özel sağlık sigortası (eş ve çocuk dahil), Multinet yemek kartı ve evden çalışma internet desteği
• Yıllık 1.500 USD teknik konferans, kitap ve eğitim bütçesi
• Esnek çalışma saatleri ve MacBook Pro M3 Max / çift monitör donanım paketi

İşe Alım Süreci
1. Teknik İnsan Kaynakları ön görüşmesi (25 dk)
2. Gerçek hayat senaryolu sistem tasarımı ve kodlama vaka değerlendirmesi
3. Ekip lideri ve kıdemli mühendislerle teknik derinleşme & kültür görüşmesi`
  },
  {
    id: '11111111-1111-4111-8111-000000000102',
    title: 'Senior Frontend Engineer (Vue.js / Design Systems)',
    company: 'Insider One',
    city: 'Uzaktan',
    employmentType: 'Tam zamanlı · Uzaktan',
    salary: '120.000 - 155.000 TL',
    postedHoursAgo: 10,
    skills: ['Vue.js', 'TypeScript', 'JavaScript', 'Vite', 'CSS', 'Pinia', 'Vitest', 'REST API'],
    snippet: '1.200+ kurumsal markanın kullandığı kampanya ve analitik arayüzlerinin tasarım sistemiyle geliştirilmesi ve performans optimizasyonu.',
    description: `Rol ve Ekip Hakkında
Insider One Architect & Design System ekibinde, pazarlama ve ürün ekiplerinin günde yüz milyonlarca son kullanıcıya ulaşan akışları tasarladığı yüksek etkileşimli web arayüzlerini geliştireceksiniz. Tamamen uzaktan (Remote) çalışma kültürüyle küresel ekiplerle eşzamanlı ilerlenir.

Sorumluluklar
• Vue 3 (Composition API) ve TypeScript kullanarak erişilebilir (WCAG 2.2 AA), modüler ve yüksek performanslı UI bileşenleri geliştirmek
• Şirket içi tasarım sisteminin token mimarisini (tema, tipografi, hareket ilkeleri) kod tabanında sürdürmek ve dokümante etmek
• Büyük veri tablolarında sanal kaydırma, bellek yönetimi ve bundle size optimizasyonları gerçekleştirmek
• Vitest ve Playwright ile kritik kullanıcı akışlarının otomatik test kapsamını %85 üzerine çıkarmak
• Tasarımcılarla Figma'dan koda geçişte mikro etkileşim ve animasyon detaylarını ince ayarlamak

Aranan Nitelikler
• En az 4 yıl modern SPA framework deneyimi (tercihen Vue 3 / Nuxt veya React -> Vue geçişine güçlü temel)
• Derin HTML5, CSS Grid/Flexbox, CSS Custom Properties ve tarayıcı render pipeline bilgisi
• State yönetimi (Pinia/Vuex), REST/WebSocket veri akışı ve hata kurtarma örüntüleri deneyimi
• Teknik dokümantasyon ve kod kalitesi standartlarında titizlik (İngilizce teknik iletişim yetkinliği)

Tercih Edilen Artı Nitelikler
• Canvas/SVG veri görselleştirme veya sürükle-bırak akış editörü geliştirme deneyimi
• Web Workers, Core Web Vitals ve Lighthouse optimizasyon tecrübesi

Sunduklarımız ve Yan Haklar
• Döviz endeksli rekabetçi maaş paketi + hisse opsiyon planı (ESOP)
• Tam uzaktan çalışma + yılda 2 kez yurt dışı/yurt içi ekip buluşması
• Uzaktan çalışma ortamı kurulum desteği, özel sağlık sigortası ve aylık wellbeing ödeneği

İşe Alım Süreci
1. İlk tanışma görüşmesi (30 dk)
2. Canlı Vue/TypeScript bileşen ve mimari oturumu (60 dk)
3. Tasarım & Ürün ekibiyle son görüşme`
  },
  {
    id: '11111111-1111-4111-8111-000000000103',
    title: 'Mid-Level Full-Stack Software Engineer (TypeScript / Vue / Node.js)',
    company: 'Midas Tech',
    city: 'İstanbul',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '90.000 - 125.000 TL',
    postedHoursAgo: 18,
    skills: ['TypeScript', 'Node.js', 'Vue.js', 'PostgreSQL', 'Redis', 'REST API', 'Docker', 'Git'],
    snippet: 'Yatırımcı portalı, portföy raporlama panelleri ve gerçek zamanlı piyasa veri API servislerinin uçtan uca geliştirilmesi.',
    description: `Rol ve Ekip Hakkında
Midas Wealth & Web Platform ekibinde; BIST ve ABD borsaları için portföy analizi, vergi raporlaması ve kurumsal müşteri panellerini uçtan uca geliştireceksiniz. Ürün odaklı küçük ekipler halinde hızlı iterasyonlarla üretim yapıyoruz. Levent lokasyonumuzda haftada 2 gün iş yerinde hibrit çalışıyoruz.

Sorumluluklar
• Vue.js & TypeScript arayüzleri ile Node.js backend servislerini tek ürün dikeyinde uçtan uca geliştirmek
• Finansal hesaplama servislerinde yüksek doğruluk (decimal/precision) ve denetim izi (audit log) standartlarını uygulamak
• Gerçek zamanlı fiyat güncellemeleri için WebSocket / SSE bağlantı yönetimi kurmak
• PostgreSQL şema değişiklikleri, migration senaryoları ve API sözleşme testlerini yazmak
• Müşteri destekten gelen geri bildirimleri analiz edip hızlı teknik iyileştirmelere dönüştürmek

Aranan Nitelikler
• En az 2-4 yıl Full-Stack yazılım geliştirme deneyimi
• TypeScript veya modern JavaScript ile hem frontend hem backend tarafında üretim tecrübesi
• İlişkisel veritabanı (PostgreSQL/MySQL), RESTful API güvenliği (JWT, rate limiting, RBAC) bilgisi
• Temiz kod, birim/entegrasyon testi ve Git iş akışlarına hakimiyet

Tercih Edilen Artı Nitelikler
• Fintech, ödeme sistemleri veya sermaye piyasaları alanında ürün geliştirmiş olmak
• WebSocket/gRPC veya yüksek trafikli önbellekleme deneyimi

Sunduklarımız ve Yan Haklar
• Net maaş politikası + yılda 2 maaş değerlendirme dönemi
• Tamamlayıcı ve özel sağlık sigortası, yemek kartı, ulaşım desteği
• Midas Akademi finansal okuryazarlık ve teknik eğitim programları

İşe Alım Süreci
1. İK & Kültür görüşmesi
2. Evden küçük kapsamlı Full-Stack vaka çalışması (2-3 saatlik)
3. Teknik değerlendirme ve teklif`
  },
  {
    id: '11111111-1111-4111-8111-000000000104',
    title: 'DevOps & Cloud Platform Engineer (Kubernetes / AWS / Terraform)',
    company: 'Cloud4Next',
    city: 'İzmir',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '110.000 - 150.000 TL',
    postedHoursAgo: 36,
    skills: ['Kubernetes', 'Terraform', 'AWS', 'Docker', 'Linux', 'GitHub Actions', 'Prometheus', 'Grafana'],
    snippet: 'Çok bölgeli Kubernetes kümelerinin Infrastructure-as-Code ile otomasyonu, GitOps ve gelişmiş gözlemlenebilirlik altyapısı.',
    description: `Rol ve Ekip Hakkında
Cloud4Next Platform ekibi, fintech ve SaaS müşterilerimizin üretim ortamlarını yüksek güvenilirlikle çalıştıran dahili geliştirici platformunu (IDP) inşa eder. İzmir Bayraklı lokasyonumuzda veya İzmir dışından yarı hibrit düzenle çalışabilirsiniz.

Sorumluluklar
• AWS (EKS, RDS, VPC, IAM) altyapısını Terraform ve Terragrunt ile modüler IaC olarak yönetmek
• ArgoCD tabanlı GitOps deployment pipeline'ları ile uygulama ekiplerine self-service ortamlar sağlamak
• Prometheus, Loki, Tempo ve Grafana yığınını yönetip otomatik ölçeklendirme (KEDA/HPA) kuralları tanımlamak
• Bulut maliyet (FinOps) analizleri yaparak kaynak kullanımını %25+ optimize etmek
• Güvenlik taramalarını (Trivy, Kyverno, Vault) CI/CD aşamalarına entegre etmek

Aranan Nitelikler
• En az 3 yıl DevOps, SRE veya Cloud Platform Engineer deneyimi
• Üretim seviyesinde Kubernetes küme yönetimi, ağ yapısı (Ingress, Cilium/Calico) ve sorun giderme tecrübesi
• Terraform, Linux sistem yönetimi, bash/Python veya Go ile otomasyon becerisi
• GitHub Actions / GitLab CI ile konteyner tabanlı derleme ve güvenlik hatları kurma deneyimi

Tercih Edilen Artı Nitelikler
• CKA / CKAD veya AWS Solutions Architect sertifikasyonu
• Veritabanı yüksek erişilebilirlik (Patroni, Vitess, ProxySQL) tecrübesi

Sunduklarımız ve Yan Haklar
• 110.000 - 150.000 TL aralığında maaş + nöbet (on-call) ek ücreti
• Sertifika ve sınav ücretlerinin %100 karşılanması
• Özel sağlık sigortası, İzmir içi servis/yol desteği ve yemek kartı

İşe Alım Süreci
1. Teknik ön görüşme (30 dk)
2. Altyapı mimarisi ve canlı Linux/Kubernetes troubleshooting oturumu
3. Kurucu ortak & ekip tanışması`
  },
  {
    id: '11111111-1111-4111-8111-000000000105',
    title: 'Senior AI / LLM Engineer (Python / RAG / Multi-Agent Systems)',
    company: 'Picasso AI Labs',
    city: 'Uzaktan',
    employmentType: 'Tam zamanlı · Uzaktan',
    salary: '4.200 - 5.800 USD',
    postedHoursAgo: 48,
    skills: ['Python', 'FastAPI', 'PyTorch', 'LLM', 'RAG', 'PostgreSQL', 'Docker', 'SQL'],
    snippet: 'Kurumsal doküman anlama, araç çağıran ajan mimarileri ve otomatik değerlendirme (evals) pipeline’larının geliştirilmesi.',
    description: `Rol ve Ekip Hakkında
Picasso AI Labs'de kurumsal müşteriler için halüsinasyon oranı ölçülmüş, kaynak doğrulamalı RAG ve araç kullanabilen otonom ajan sistemleri geliştiriyoruz. Ekibimiz araştırma makalelerini günler içinde ölçülebilir üretim özelliklerine çevirir; %100 uzaktan ve esnek çalışır.

Sorumluluklar
• Hybrid search (vektör + BM25 + reranker) mimarileriyle yüksek isabetli doküman getirme sistemleri tasarlamak
• LLM eval veri setleri oluşturarak doğruluk, gecikme (TTFT) ve token maliyetini otomatik CI kapılarına bağlamak
• FastAPI ve async Python servisleriyle düşük gecikmeli streaming ajan orkestrasyonu kurmak
• Prompt injection, PII maskeleme ve çıktı şema doğrulama (guardrails) katmanlarını uygulamak
• İnce ayar (LoRA/QLoRA) ve açık ağırlıklı modellerin (vLLM / TGI) sunumunu yönetmek

Aranan Nitelikler
• Python ile en az 3 yıl production backend / ML mühendisliği deneyimi
• LLM API’leri, embedding modelleri, vektör veritabanları (pgvector, Qdrant) ve RAG mimarilerinde kanıtlanmış proje deneyimi
• Değerlendirme metrikleri (precision@k, faithfulness, latency profiling) kurma alışkanlığı
• Docker, async I/O ve dağıtık kuyruk sistemleri hakkında sağlam bilgi

Tercih Edilen Artı Nitelikler
• vLLM, CUDA optimizasyonu veya çok modlu (belge OCR + görsel) modellerle çalışma tecrübesi
• Açık kaynak AI kütüphanelerine katkı veya teknik blog/makale yayınları

Sunduklarımız ve Yan Haklar
• 4.200 - 5.800 USD aylık ücret + yıllık kâr payı bonusu
• Sınırsız GPU/API araştırma kredisi ve konferans seyahat desteği
• Yılda 24 iş günü ücretli izin + esnek çalışma saatleri

İşe Alım Süreci
1. Ekip kurucusuyla teknik sohbet (30 dk)
2. Küçük bir RAG/Eval mini projesi veya geçmiş proje derin incelemesi
3. Sistem tasarımı ve teklif görüşmesi`
  },
  {
    id: '11111111-1111-4111-8111-000000000106',
    title: 'Data Engineer (Spark / dbt / Real-Time Streaming)',
    company: 'Hepsiburada Tech',
    city: 'İstanbul',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '95.000 - 135.000 TL',
    postedHoursAgo: 72,
    skills: ['Python', 'SQL', 'Spark', 'Kafka', 'Airflow', 'PostgreSQL', 'BigQuery', 'Docker'],
    snippet: 'Günlük milyarlarca tıklama ve sipariş olayını işleyen Lakehouse ve gerçek zamanlı özellik (feature store) pipeline’ları.',
    description: `Rol ve Ekip Hakkında
Hepsiburada Data Platform & ML Infrastructure ekibinde, öneri motorları, dinamik fiyatlama ve iş zekası ekiplerine temiz, gecikmesiz ve güvenilir veri akışı sağlayan merkezi veri platformunu geliştireceksiniz.

Sorumluluklar
• Kafka ve Spark Structured Streaming ile gerçek zamanlı veri işleme hatları kurmak
• dbt ve Airflow kullanarak veri kalitesi testleri, soy ağacı (lineage) ve SLA takibi oluşturmak
• Veri gölü (Iceberg/Delta Lake) katmanında bölümleme, sıkıştırma ve sorgu maliyeti iyileştirmeleri yapmak
• Veri kontratları (schema registry) ile upstream servislerle kırılmayan entegrasyonlar sağlamak
• İş birimleri ve veri bilimcilerle çalışarak Feature Store tablolarını modellemek

Aranan Nitelikler
• En az 3 yıl Veri Mühendisliği deneyimi
• İleri düzey SQL ve Python (PySpark, pandas/polars) hakimiyeti
• Airflow, Dagster veya Prefect ile orkestrasyon; Kafka/Spark ile büyük veri işleme tecrübesi
• Veri modelleme (Kimball/Medallion mimarisi) ve veri kalitesi prensipleri bilgisi

Tercih Edilen Artı Nitelikler
• ClickHouse, Trino veya Apache Iceberg deneyimi
• Terraform / Kubernetes üzerinde veri altyapısı yönetmiş olmak

Sunduklarımız ve Yan Haklar
• Rekabetçi maaş + yılda 2 ikramiye + Hepsiburada çalışan alışveriş indirimi
• Özel sağlık sigortası, yemek ve ulaşım kartı
• Hibrit (haftada 2 gün iş yerinde) esnek düzen

İşe Alım Süreci
1. İK ön görüşmesi
2. SQL & Python/Spark veri modelleme vaka oturumu
3. Veri Platformu müdürleriyle teknik & ekip görüşmesi`
  },
  {
    id: '11111111-1111-4111-8111-000000000107',
    title: 'Senior Mobile Engineer (iOS Swift / SwiftUI)',
    company: 'Papara Teknoloji',
    city: 'İstanbul',
    employmentType: 'Tam zamanlı · İş yerinde',
    salary: '125.000 - 160.000 TL',
    postedHoursAgo: 96,
    skills: ['Swift', 'SwiftUI', 'iOS', 'UIKit', 'REST', 'Git', 'GraphQL'],
    snippet: '20 milyondan fazla kullanıcının günlük finansal işlemlerini yaptığı iOS uygulamasının yeni modülleri ve güvenlik katmanları.',
    description: `Rol ve Ekip Hakkında
Papara Mobile Engineering ekibi, Türkiye'nin en yüksek App Store puanına sahip finans uygulamalarından birini geliştirir. Saniyeler içinde çalışan kullanıcı akışları, biyometrik güvenlik ve pürüzsüz animasyonlar mühendislik kültürümüzün merkezindedir. Üsküdar kampüsümüzde tam zamanlı iş yerinde çalışıyoruz.

Sorumluluklar
• Swift 6, SwiftUI ve UIKit hibrit mimarisinde yeni bankacılık ve yatırım modülleri geliştirmek
• Modüler paket yapısı (SPM) ile derleme sürelerini ve modüller arası bağımlılıkları azaltmak
• Certificate pinning, jailbreak tespiti, Keychain yönetimi ve 3DS güvenlik akışlarını güçlendirmek
• Crash-free oturum oranını %99.95 üzerinde tutmak ve startup süresini optimize etmek
• Snapshot ve UI testleriyle tasarım sistemine %100 uyum sağlamak

Aranan Nitelikler
• En az 4 yıl iOS uygulama geliştirme ve App Store yayın tecrübesi
• Swift, Concurrency (async/await, actors), Combine, SwiftUI ve UIKit konularında derin uzmanlık
• Clean Architecture / MVVM-C veya TCA gibi ölçeklenebilir mimarilerle çalışma deneyimi
• Memory leak analizi, Instruments profilleme ve ağ katmanı optimizasyonu bilgisi

Tercih Edilen Artı Nitelikler
• Fintech, ödeme sistemleri veya WidgetKit / Live Activities deneyimi
• Fastlane ve CI/CD otomasyonu kurmuş olmak

Sunduklarımız ve Yan Haklar
• Yüksek maaş paketi + yıllık performans bonusu
• Kampüste açık büfe yemek, spor salonu, oyun alanları ve özel sağlık sigortası
• En güncel Apple donanımları ve WWDC takip desteği

İşe Alım Süreci
1. Mobil Ekip Lideri ile tanışma
2. Swift canlı kodlama & mimari tasarım görüşmesi
3. CTO ve İK ile final görüşmesi`
  },
  {
    id: '11111111-1111-4111-8111-000000000108',
    title: 'Software Engineer (New Grad / Junior Backend - Java & Go)',
    company: 'Peak Engineering',
    city: 'İstanbul',
    employmentType: 'Tam zamanlı · İş yerinde',
    salary: '68.000 - 85.000 TL',
    postedHoursAgo: 120,
    skills: ['Java', 'Go', 'SQL', 'MySQL', 'Docker', 'Git', 'REST', 'Algorithms'],
    snippet: 'Yeni mezun veya 0-2 yıl deneyimli mühendisler için yüksek ölçekli oyun backend servisleri ve veri yapıları odaklı başlangıç rolü.',
    description: `Rol ve Ekip Hakkında
Peak Engineering Yeni Mezun & Junior programı, güçlü algoritma temeline sahip mühendisleri ilk günden gerçek production sistemlerinin parçası haline getirir. Yüz milyonlarca aktif oyuncuya hizmet veren liderlik tabloları, eşleştirme ve ekonomi servislerinde kıdemli mühendislerle birebir çalışacaksınız.

Sorumluluklar
• Java ve Go ile düşük gecikmeli REST/gRPC servisleri geliştirmek ve test etmek
• Veri yapıları, eşzamanlılık (concurrency) ve önbellekleme teknikleriyle servis performansını iyileştirmek
• Otomatik birim ve entegrasyon testleri yazarak yüksek kod güvenilirliği sağlamak
• Production metriklerini (latency, error rate, throughput) izleyip sorun kök neden analizi yapmak

Aranan Nitelikler
• Bilgisayar Mühendisliği veya ilgili mühendislik bölümlerinden yeni mezun ya da en fazla 1.5 yıl deneyim
• Veri yapıları, algoritmalar, nesne yönelimli programlama ve işletim sistemleri temellerinde sağlam bilgi
• Java, Go, C++ veya C# dillerinden en az biriyle proje/staj geliştirmiş olmak
• Öğrenmeye açık, analitik düşünebilen ve iyi düzeyde İngilizce okuyup yazabilen

Tercih Edilen Artı Nitelikler
• Rekabetçi programlama (ICPC, Codeforces) geçmişi veya açık kaynak katkısı
• İlişkisel veritabanları ve Docker temelleri

Sunduklarımız ve Yan Haklar
• Yeni mezun için sektör üstü maaş + taşınma desteği (İstanbul dışı adaylar için)
• Günlük ücretsiz sıcak yemek, atıştırmalıklar, tam özel sağlık sigortası
• Yapılandırılmış 6 aylık teknik mentorluk programı

İşe Alım Süreci
1. Çevrimiçi algoritma ve problem çözme değerlendirmesi
2. Kıdemli mühendislerle kodlama ve temel sistem bilgisi mülakatı
3. Kültür ve ekip uyumu görüşmesi`
  },
  {
    id: '11111111-1111-4111-8111-000000000109',
    title: 'Software Development Engineer in Test (SDET / Automation)',
    company: 'OBSS Tech',
    city: 'Ankara',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '75.000 - 102.000 TL',
    postedHoursAgo: 168,
    skills: ['Java', 'TypeScript', 'Playwright', 'Selenium', 'REST', 'SQL', 'Docker', 'Git'],
    snippet: 'Bankacılık ve kurumsal SaaS projeleri için E2E UI, API sözleşme ve performans test otomasyonu mimarilerinin kurulması.',
    description: `Rol ve Ekip Hakkında
OBSS Kalite Mühendisliği ekibi olarak, büyük kurumsal müşterilerin sıfır hata toleranslı ödeme ve web platformlarında otomatik test altyapıları kuruyoruz. Manuel testi minimuma indirip CI/CD kapılarını otomatikleştiriyoruz. Ankara Bilkent Cyberpark lokasyonumuzda hibrit çalışıyoruz.

Sorumluluklar
• Playwright (TypeScript) ve REST Assured / Java ile sürdürülebilir E2E ve API test çerçeveleri geliştirmek
• k6 veya JMeter ile regresyon yük testleri hazırlayıp darboğazları raporlamak
• Docker tabanlı izole test ortamları ve paralel koşum (sharding) altyapısı kurmak
• Geliştirici ekipleriyle Shift-Left test yaklaşımıyla erken aşamada test senaryoları tasarlamak
• Test flakiness oranını düşürecek kararlı bekleme ve veri hazırlama stratejileri uygulamak

Aranan Nitelikler
• En az 2.5 yıl SDET veya QA Automation Engineer deneyimi
• Java, TypeScript veya Python dillerinden en az biriyle aktif test kodu yazma tecrübesi
• Playwright, Cypress veya Selenium WebDriver ile API test araçlarına hakimiyet
• SQL sorgulama ve CI/CD (Jenkins / GitHub Actions) entegrasyonu deneyimi

Tercih Edilen Artı Nitelikler
• Mobil test otomasyonu (Appium / Maestro) veya sözleşme testi (Pact) bilgisi
• ISTQB sertifikası

Sunduklarımız ve Yan Haklar
• Rekabetçi maaş + teknik sertifika destekleri
• Özel sağlık sigortası, yemek kartı ve Bilkent Cyberpark ulaşım servisleri
• Kurum içi teknoloji akademisi ve konferans konuşmacı desteği

İşe Alım Süreci
1. İK görüşmesi (20 dk)
2. Test mimarisi & canlı otomasyon kodu incelemesi (45 dk)
3. Proje lideriyle son görüşme`
  },
  {
    id: '11111111-1111-4111-8111-000000000110',
    title: 'Product Designer (UI/UX & Design Systems)',
    company: 'Kora Digital Studio',
    city: 'İzmir',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '85.000 - 115.000 TL',
    postedHoursAgo: 216,
    skills: ['Figma', 'UI/UX', 'Design Systems', 'Prototyping', 'Accessibility', 'HTML', 'CSS'],
    snippet: 'B2B veri analitiği ve İK SaaS ürünleri için kullanıcı araştırması, etkileşimli prototipleme ve tasarım sistemi yönetimi.',
    description: `Rol ve Ekip Hakkında
Kora Digital Studio'da karmaşık B2B iş akışlarını sade, hızlı ve keyifli arayüzlere dönüştüren ürün tasarım ekibinin parçası olacaksınız. Tasarımcılarımız doğrudan müşteri görüşmelerine katılır, Figma Variables ve komponent kütüphanelerini frontend ekibiyle el ele yönetir.

Sorumluluklar
• Karmaşık filtreleme, tablo, form ve karar destek ekranları için uçtan uca UX akışları tasarlamak
• Figma üzerinde Auto Layout, Variables ve etkileşimli prototiplerle tasarım sistemini büyütmek
• Kullanıcı görüşmeleri ve kullanılabilirlik testleri (usability testing) planlayıp bulguları tasarıma yansıtmak
• WCAG 2.2 AA erişilebilirlik (kontrast, klavye navigasyonu, odak yönetimi) kriterlerini denetlemek
• Frontend mühendisleriyle design handoff ve görsel QA süreçlerini yürütmek

Aranan Nitelikler
• En az 3 yıl B2B SaaS veya karmaşık web/mobil ürün tasarımı deneyimi (güçlü portfolyo şarttır)
• Figma ve tasarım sistemleri (tokens, component variants) konusunda uzmanlık
• Bilgi mimarisi, mikro etkileşim ilkeleri ve veri yoğun arayüz tasarımı tecrübesi
• Tasarım kararlarını veri ve kullanıcı geri bildirimiyle savunabilme becerisi

Tercih Edilen Artı Nitelikler
• Temel HTML/CSS bilgisi ve Storybook ile design-dev işbirliği deneyimi
• Hareket tasarımı (Rive / Lottie / CSS transitions) ilgisi

Sunduklarımız ve Yan Haklar
• Hibrit veya İzmir Alsancak stüdyomuzdan esnek çalışma özgürlüğü
• Özel sağlık sigortası, Figma/Adobe/AI araç abonelikleri ve ekipman desteği
• Yılda 2 kez tasarım kampı ve yurtdışı konferans imkanı

İşe Alım Süreci
1. Portfolyo ön değerlendirmesi
2. Vaka sunumu (geçmiş bir ürün tasarım sürecinizin derinlemesine anlatımı)
3. Ürün & Mühendislik ekibiyle kültür görüşmesi`
  },
  {
    id: '11111111-1111-4111-8111-000000000111',
    title: 'Cybersecurity Engineer (Application & Cloud Security)',
    company: 'CyberShield Security',
    city: 'Ankara',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '105.000 - 140.000 TL',
    postedHoursAgo: 340,
    skills: ['Cybersecurity', 'OWASP', 'Linux', 'Docker', 'Kubernetes', 'AWS', 'Python', 'Network Security'],
    snippet: 'Uygulama güvenliği taramaları, tehdit modelleme, bulut güvenlik duruşu (CSPM) ve olay müdahale süreçleri.',
    description: `Rol ve Ekip Hakkında
CyberShield Security ekibinde finans ve teknoloji kuruluşlarının uygulama ve bulut altyapılarını proaktif olarak koruyor, geliştirme yaşam döngüsüne güvenli yazılım pratiklerini (DevSecOps) yerleştiriyoruz.

Sorumluluklar
• Web uygulamaları ve API'lerde OWASP Top 10 / API Top 10 odaklı manuel güvenlik testleri ve kod incelemeleri yapmak
• SAST, DAST, SCA ve konteyner güvenlik taramalarını CI/CD hatlarına sorunsuz entegre etmek
• AWS/GCP ve Kubernetes ortamlarında IAM en az ayrıcalık (least privilege) denetimleri yürütmek
• Yeni özellikler için geliştirici ekipleriyle tehdit modelleme (STRIDE) çalıştayları düzenlemek
• SIEM korelasyon kuralları yazmak ve Python ile güvenlik otomasyon betikleri geliştirmek

Aranan Nitelikler
• En az 3 yıl AppSec, Cloud Security veya sızma testi alanında profesyonel deneyim
• HTTP, TLS, OAuth 2.0 / OIDC, JWT ve modern kimlik doğrulama saldırı vektörlerine hakimiyet
• Linux sistem güvenliği, ağ protokolleri ve konteyner izolasyon mekanizmaları bilgisi
• Python veya Bash ile güvenlik aracı otomasyonu geliştirebilme

Tercih Edilen Artı Nitelikler
• OSCP, GWAPT veya AWS Security Specialty sertifikasyonu
• Go veya Node.js kod tabanlarında kaynak kod güvenliği analizi tecrübesi

Sunduklarımız ve Yan Haklar
• Rekabetçi maaş + yıllık sertifika ve eğitim bütçesi
• Özel sağlık sigortası, yemek kartı ve Ankara Çankaya hibrit çalışma imkanı
• CTF etkinliklerine ve BlackHat/DefCon gibi uluslararası zirvelere katılım desteği

İşe Alım Süreci
1. Güvenlik ekibi ön görüşmesi
2. Uygulamalı zafiyet analizi ve tehdit modelleme değerlendirmesi
3. Yönetici görüşmesi`
  },
  {
    id: '11111111-1111-4111-8111-000000000112',
    title: 'Embedded Software Engineer (C / C++ / RTOS)',
    company: 'Aselsan Bilişim Ar-Ge',
    city: 'Ankara',
    employmentType: 'Tam zamanlı · İş yerinde',
    salary: '95.000 - 130.000 TL',
    postedHoursAgo: 480,
    skills: ['C', 'C++', 'Embedded Systems', 'RTOS', 'Linux', 'CAN', 'Git'],
    snippet: 'ARM Cortex-M/R ve gömülü Linux platformları için deterministik gerçek zamanlı kontrol ve haberleşme yazılımları.',
    description: `Rol ve Ekip Hakkında
Ankara'daki Ar-Ge merkezimizde yüksek güvenilirlik gerektiren endüstriyel ve otonom kontrol üniteleri için düşük seviyeli gömülü yazılımlar ve gerçek zamanlı haberleşme katmanları geliştiriyoruz.

Sorumluluklar
• C ve Modern C++ (C++17/20) kullanarak FreeRTOS / Embedded Linux üzerinde gerçek zamanlı yazılımlar geliştirmek
• SPI, I2C, UART, CAN-FD ve Ethernet sürücüleri ile donanım-yazılım entegrasyonunu gerçekleştirmek
• Osiloskop ve logic analyzer kullanarak donanım seviyesinde hata ayıklama ve zamanlama analizi yapmak
• MISRA-C/C++ standartlarına uygun statik analiz, birim testi (GoogleTest/Unity) ve HIL testleri hazırlamak
• Bellek ve işlemci kullanımını kısıtlı kaynaklı mikrodenetleyicilerde optimize etmek

Aranan Nitelikler
• Elektrik-Elektronik, Bilgisayar veya Kontrol Mühendisliği mezunu, en az 3 yıl gömülü yazılım deneyimi
• C/C++ bellek yönetimi, pointer/DMA, interrupt yönetimi ve concurrency konularında derin bilgi
• ARM mikrodenetleyiciler veya Yocto/Buildroot tabanlı Embedded Linux tecrübesi
• Haberleşme protokolleri ve teknik şematik okuyabilme becerisi

Tercih Edilen Artı Nitelikler
• DO-178C, ISO 26262 veya IEC 61508 güvenlik kritik standartlarına aşinalık
• Python ile HIL test otomasyonu yazmış olmak

Sunduklarımız ve Yan Haklar
• 12 ay + çift ikramiye dönemi avantajları
• Servis, yemek, kapsamlı özel sağlık sigortası ve kreş/eğitim destekleri
• Tam donanımlı elektronik & gömülü test laboratuvarları

İşe Alım Süreci
1. İK ön değerlendirmesi
2. C/C++ gömülü sistemler ve donanım arayüzleri teknik mülakatı
3. Teknik panel görüşmesi`
  },
  {
    id: '11111111-1111-4111-8111-000000000113',
    title: 'Engineering Manager (Backend & Platform)',
    company: 'Iyzico Engineering',
    city: 'İstanbul',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '165.000 - 220.000 TL',
    postedHoursAgo: 510,
    skills: ['Java', 'Node.js', 'System Design', 'Microservices', 'Kubernetes', 'PostgreSQL', 'Leadership'],
    snippet: '3 otonom mühendislik ekibinin teknik yönü, kariyer gelişimi ve ödeme geçidi güvenilirliğinden sorumlu liderlik rolü.',
    description: `Rol ve Ekip Hakkında
Iyzico Engineering'de toplam 18 mühendisten oluşan 3 ödeme çekirdeği ve API platformu ekibine liderlik edeceksiniz. Ödeme dönüşüm oranını artıran, regülasyonlara (PCI-DSS, BDDK) tam uyumlu ve yüksek erişilebilirlikli sistemlerin teknik stratejisine ve ekip kültürüne yön vereceksiniz.

Sorumluluklar
• Mühendislik ekiplerinin teknik mimari kararlarına rehberlik etmek, teknik borç ve teslimat dengesini yönetmek
• Düzenli 1-1 görüşmeler, performans geri bildirimleri ve kariyer gelişim planlarıyla ekip üyelerini güçlendirmek
• Ürün, Risk/Uyum ve SRE liderleriyle çeyreklik yol haritası (OKR) ve kapasite planlaması yapmak
• Olay yönetimi (incident post-mortem) kültürünü suçlamasız öğrenme çerçevesinde sürdürmek
• Kıdemli ve orta seviye mühendis işe alım süreçlerinin kalitesini yönetmek

Aranan Nitelikler
• En az 7 yıl yazılım mühendisliği ve bunun en az 2 yılında doğrudan ekip yöneticiliği (Engineering Manager / Tech Lead) deneyimi
• Yüksek hacimli dağıtık sistemler, ödeme/fintech veya kritik B2B API platformlarında teknik geçmiş
• Güçlü iletişim, çatışma çözümü ve paydaş yönetimi becerileri

Tercih Edilen Artı Nitelikler
• PCI-DSS veya finansal regülasyon süreçlerinde liderlik etmiş olmak
• Java/Spring veya Node.js ekosisteminde derin teknik geçmiş

Sunduklarımız ve Yan Haklar
• Üst segment yönetici maaş + yıllık başarı primi
• Aile kapsamlı özel sağlık sigortası, yönetici araç/ulaşım paketi ve eğitim desteği
• Hibrit çalışma ve esnek izin politikası

İşe Alım Süreci
1. VP of Engineering ile tanışma görüşmesi
2. Teknik mimari & organizasyon yönetimi vaka çalışması
3. Ürün/İK liderleriyle kültür görüşmesi`
  },
  {
    id: '11111111-1111-4111-8111-000000000114',
    title: 'Yazılım Mühendisliği Stajyeri (Full-Stack / Uzun Dönem Staj)',
    company: 'Veloce Mobility Labs',
    city: 'Bursa',
    employmentType: 'Staj · Yarı zamanlı · Hibrit',
    salary: '28.000 - 36.000 TL',
    postedHoursAgo: 14,
    skills: ['JavaScript', 'Vue.js', 'Node.js', 'SQL', 'Git', 'REST', 'HTML', 'CSS'],
    snippet: 'Üniversite 3. ve 4. sınıf öğrencileri için bağlantılı araç telemetri portalı üzerinde mentorluklu uzun dönem staj programı.',
    description: `Rol ve Ekip Hakkında
Veloce Mobility Labs Uzun Dönem Staj Programı, üniversite öğrencilerinin gerçek bir yazılım ekibinin sprintlerine katılarak üretim ortamına kod çıkarmasını hedefler. Staj sonunda başarılı adaylara mezuniyetle birlikte tam zamanlı Junior Software Engineer teklifi sunulur.

Sorumluluklar
• Araç telemetri ve şarj istasyonu yönetim paneli için Vue.js arayüz bileşenleri geliştirmek
• Node.js ve PostgreSQL tabanlı REST API uçlarını yazmak ve Postman/testlerle doğrulamak
• Günlük stand-up, sprint planlama ve code review süreçlerine aktif katılmak
• Teknik dokümantasyon ve birim test kapsamına katkıda bulunmak

Aranan Nitelikler
• Bilgisayar, Yazılım veya Elektrik-Elektronik Mühendisliği 3. ya da 4. sınıf öğrencisi
• Haftada en az 3 gün devam edebilme imkanı
• JavaScript/TypeScript, HTML/CSS ve temel SQL bilgisi
• Git versiyon kontrol sistemiyle kişisel veya okul projesi geliştirmiş olmak

Tercih Edilen Artı Nitelikler
• Vue.js, React veya Node.js ile geliştirilmiş GitHub projeleri
• Linux terminal ve temel Docker kullanımı

Sunduklarımız ve Yan Haklar
• Rekabetçi stajyer ücreti + yemek ve Bursa içi servis/ulaşım desteği
• Birebir kıdemli mühendis mentoru ve haftalık teknik paylaşım saatleri
• Sınav dönemlerinde tam esneklik ve mezuniyet sonrası kadro önceliği

İşe Alım Süreci
1. Profil ve proje incelemesi
2. Kısa teknik tanışma ve temel kodlama sohbeti (30 dk)
3. Ekip lideri onayı ve başlangıç`
  },
  {
    id: '11111111-1111-4111-8111-000000000115',
    title: 'Go Microservices Engineer (High-Throughput Payments)',
    company: 'Papara Teknoloji',
    city: 'İstanbul',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '115.000 - 155.000 TL',
    postedHoursAgo: 6,
    skills: ['Go', 'gRPC', 'Kafka', 'PostgreSQL', 'Redis', 'Docker', 'Kubernetes', 'Linux'],
    snippet: 'Anlık ödeme geçidi, cüzdan mutabakatı ve gRPC servisleri için yüksek eşzamanlılıklı Go mikroservislerinin geliştirilmesi.',
    description: `Rol ve Ekip Hakkında
Papara Core Ledger & Payments ekibinde saniyede binlerce finansal hareketi çift taraflı muhasebe tutarlılığıyla işleyen Go mikroservislerini tasarlayıp geliştireceksiniz.

Sorumluluklar
• Go (goroutines, channels, context) ile düşük gecikmeli gRPC ve HTTP/2 servisleri yazmak
• PostgreSQL üzerinde idempotent işlem defteri ve kilitsiz (optimistic) bakiye güncellemeleri kurmak
• Kafka tüketici gruplarıyla mutabakat ve bildirim event akışlarını yüksek güvenilirlikle işlemek
• pprof ile CPU/bellek profilleme yaparak GC baskısını ve bellek tahsisatını azaltmak

Aranan Nitelikler
• En az 3 yıl Go (Golang) ile production sistem geliştirme deneyimi
• gRPC, Protocol Buffers, Kafka ve Redis konularında pratik uzmanlık
• Dağıtık sistemlerde yarış durumları (race conditions), retry/backoff ve tutarlılık bilgisi

Sunduklarımız ve Yan Haklar
• Net maaş + yıllık performans primi + özel sağlık sigortası
• Haftada 2 gün Üsküdar kampüsü, 3 gün uzaktan hibrit düzen
• Yemek, ulaşım ve uluslararası konferans desteği

İşe Alım Süreci
1. Teknik ön değerlendirme (30 dk)
2. Go eşzamanlılık ve ödeme defteri sistem tasarımı oturumu
3. Kültür görüşmesi`
  },
  {
    id: '11111111-1111-4111-8111-000000000116',
    title: 'React Native & TypeScript Mobile Developer',
    company: 'Midas Tech',
    city: 'İstanbul',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '95.000 - 130.000 TL',
    postedHoursAgo: 28,
    skills: ['React Native', 'TypeScript', 'JavaScript', 'React', 'REST', 'Git', 'GraphQL'],
    snippet: 'Yatırım içerikleri, haber akışı ve canlı piyasa grafikleri için yüksek FPS değerine sahip çapraz platform mobil deneyimi.',
    description: `Rol ve Ekip Hakkında
Midas Market Feed & Content ekibinde milyonlarca yatırımcının takip ettiği haber akışı, şirket analiz kartları ve etkileşimli grafik modüllerini React Native ve TypeScript ile geliştireceksiniz.

Sorumluluklar
• Reanimated, Gesture Handler ve Skia/Canvas ile 60/120 FPS akıcı finansal grafikler geliştirmek
• iOS ve Android native modül köprülerini (TurboModules/JSI) optimize etmek
• Offline önbellekleme ve WebSocket veri akışıyla sıfır gecikmeli fiyat güncellemesi sağlamak
• Jest ve Detox ile kritik kullanıcı senaryolarının otomasyonunu yazmak

Aranan Nitelikler
• En az 3 yıl React Native + TypeScript production deneyimi
• iOS (Xcode/CocoaPods) ve Android (Gradle) yayın ve hata ayıklama süreçlerine hakimiyet
• Liste performansı (FlashList), bellek sızıntısı önleme ve state yönetimi bilgisi

Sunduklarımız ve Yan Haklar
• Rekabetçi net maaş + sağlık sigortası + yemek ve ekipman desteği
• Finansal okuryazarlık seminerleri ve teknik kitap bütçesi

İşe Alım Süreci
1. İK tanışma görüşmesi
2. React Native performans & mimari teknik mülakatı
3. Ekip lideri görüşmesi`
  },
  {
    id: '11111111-1111-4111-8111-000000000117',
    title: 'MLOps & GPU Infrastructure Engineer',
    company: 'Picasso AI Labs',
    city: 'Uzaktan',
    employmentType: 'Tam zamanlı · Uzaktan',
    salary: '3.800 - 5.200 USD',
    postedHoursAgo: 62,
    skills: ['Python', 'Kubernetes', 'Docker', 'AWS', 'Terraform', 'Linux', 'CI/CD', 'Git'],
    snippet: 'vLLM çıkarım kümeleri, model kayıt sistemi, otomatik değerlendirme ve GPU maliyet optimizasyonu altyapısı.',
    description: `Rol ve Ekip Hakkında
Picasso AI Labs MLOps ekibi, açık ağırlıklı dil ve çok modlu modellerimizin düşük gecikmeli, ölçeklenebilir ve maliyet-etkin biçimde sunulmasından sorumludur.

Sorumluluklar
• AWS ve Kubernetes üzerinde GPU düğüm havuzlarını (A10G/L40S/H100) autoscaling ve spot politikalarıyla yönetmek
• vLLM ve Triton Inference Server dağıtımlarını canary/blue-green stratejisiyle otomatikleştirmek
• Model ağırlıkları, veri seti versiyonlama ve eval sonuçları için dahili Model Registry kurmak
• GPU bellek kullanımı, queue depth ve token/sn metriklerini Prometheus/Grafana üzerinde izlemek

Aranan Nitelikler
• En az 3 yıl MLOps, SRE veya Platform Mühendisliği deneyimi
• Kubernetes, Docker, Terraform ve Python otomasyonuna hakimiyet
• Model serving (vLLM/TGI/Triton) ve dağıtık depolama (S3) tecrübesi

Sunduklarımız ve Yan Haklar
• USD bazlı maaş + tam uzaktan çalışma + sınırsız test GPU bütçesi
• Yılda 2 kez yurt dışı ekip buluşması

İşe Alım Süreci
1. Teknik sohbet
2. GPU serving & Kubernetes mimari vaka görüşmesi
3. Final teklif`
  },
  {
    id: '11111111-1111-4111-8111-000000000118',
    title: 'Senior React & Next.js Frontend Developer',
    company: 'Trendyol Tech',
    city: 'İstanbul',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '115.000 - 150.000 TL',
    postedHoursAgo: 88,
    skills: ['React', 'Next.js', 'TypeScript', 'JavaScript', 'CSS', 'Tailwind', 'Jest', 'REST'],
    snippet: 'Satıcı paneli (Seller Center) için SSR/RSC destekli mikro-frontend mimarisi ve yüksek erişilebilirlikli arayüz geliştirme.',
    description: `Rol ve Ekip Hakkında
Trendyol Seller Experience ekibi olarak yüz binlerce iş ortağının ürün yükleme, stok takibi ve kampanya yönetimi yaptığı Seller Center platformunu geliştiriyoruz.

Sorumluluklar
• React 19, Next.js ve TypeScript ile ölçeklenebilir mikro-frontend modülleri geliştirmek
• Core Web Vitals (LCP, INP, CLS) metriklerini sürekli iyileştirip bundle analizleri yapmak
• Karmaşık toplu ürün düzenleme ve analitik grafik bileşenlerini tasarlamak
• Jest ve Testing Library ile yüksek test güvenilirliği sağlamak

Aranan Nitelikler
• En az 4 yıl React + TypeScript deneyimi
• Next.js SSR/ISR, önbellekleme stratejileri ve tarayıcı ağ optimizasyonu bilgisi
• Erişilebilirlik, temiz CSS mimarisi ve responsive tasarım disiplini

Sunduklarımız ve Yan Haklar
• Baz maaş + iki dönem prim + özel sağlık sigortası + eğitim bütçesi
• Haftada 2 gün Maslak iş yerinde hibrit modeli

İşe Alım Süreci
1. İK ön görüşmesi
2. React & performans odaklı canlı kodlama
3. Sistem tasarımı ve ekip görüşmesi`
  },
  {
    id: '11111111-1111-4111-8111-000000000119',
    title: 'Flutter Cross-Platform Developer (Fintech SuperApp)',
    company: 'Iyzico Engineering',
    city: 'İstanbul',
    employmentType: 'Sözleşmeli · Hibrit',
    salary: '90.000 - 120.000 TL',
    postedHoursAgo: 140,
    skills: ['Flutter', 'REST', 'Git', 'CI/CD', 'UI/UX'],
    snippet: 'Ödeme cüzdanı ve taksitli alışveriş akışları için temiz mimarili Flutter modüllerinin 12 aylık sözleşmeli geliştirilmesi.',
    description: `Rol ve Ekip Hakkında
Iyzico Consumer Wallet ekibinde cüzdan, QR ile ödeme ve kart yönetimi akışlarını modüler Flutter mimarisi üzerinde geliştirecek deneyimli bir geliştirici arıyoruz. 12 aylık sözleşmeli (uzatma veya kadro opsiyonlu) bir roldür.

Sorumluluklar
• Riverpod / BLoC durum yönetimiyle test edilebilir Flutter modülleri geliştirmek
• Biyometrik doğrulama, derin link (deep linking) ve anlık bildirim entegrasyonlarını yapmak
• Widget, golden ve entegrasyon testleriyle görsel regresyonu sıfıra indirmek
• Codemagic / GitHub Actions üzerinden mağaza dağıtım akışlarını sürdürmek

Aranan Nitelikler
• En az 3 yıl Dart & Flutter ile App Store / Play Store'da yayınlanmış proje tecrübesi
• Clean Architecture, state yönetimi ve native platform kanalları bilgisi
• REST API güvenliği ve hata yönetimi tecrübesi

Sunduklarımız ve Yan Haklar
• Aylık düzenli sözleşmeli ödeme + proje tamamlama bonusu
• İstanbul Ataşehir hibrit çalışma ve ekip donanım desteği

İşe Alım Süreci
1. Teknik ön görüşme
2. Flutter kod & mimari incelemesi`
  },
  {
    id: '11111111-1111-4111-8111-000000000120',
    title: 'Cloud Security Architect (Zero Trust & Multi-Cloud)',
    company: 'CyberShield Security',
    city: 'Uzaktan',
    employmentType: 'Tam zamanlı · Uzaktan',
    salary: '145.000 - 190.000 TL',
    postedHoursAgo: 260,
    skills: ['AWS', 'Azure', 'Kubernetes', 'Terraform', 'Linux', 'Docker', 'Python'],
    snippet: 'Kurumsal müşteriler için Zero Trust ağ segmentasyonu, bulut kimlik mimarisi ve regülasyon uyumluluğu tasarımı.',
    description: `Rol ve Ekip Hakkında
CyberShield Architecture ekibinde banka ve büyük teknoloji müşterilerimizin AWS ve Azure ortamlarını Zero Trust ilkelerine göre yeniden tasarlıyoruz.

Sorumluluklar
• AWS Landing Zone, Azure Policy ve Kubernetes ağ politikalarını (Cilium/Istio mTLS) tasarlamak
• HashiCorp Vault ve KMS tabanlı anahtar yönetimi ve gizli veri rotasyon mimarileri kurmak
• Terraform güvenlik modülleri ve uyumluluk kontrolleri (OPA / Checkov) yazmak
• Üst düzey teknik paydaşlara mimari sunumlar ve risk azaltım yol haritaları hazırlamak

Aranan Nitelikler
• En az 6 yıl bulut altyapısı ve siber güvenlik mimarisi deneyimi
• AWS & Azure ağ/IAM derinliği, Kubernetes güvenliği ve Terraform tecrübesi
• ISO 27001, SOC 2 ve PCI-DSS teknik kontrol eşleştirmelerine hakimiyet

Sunduklarımız ve Yan Haklar
• Tam uzaktan çalışma + yüksek maaş + konferans ve sertifika bütçesi
• Özel sağlık sigortası

İşe Alım Süreci
1. Mimari vaka görüşmesi
2. Müşteri sunumu simülasyonu ve teklif`
  },
  {
    id: '11111111-1111-4111-8111-000000000121',
    title: 'Freelance Technical UX & Micro-Interaction Consultant',
    company: 'Kora Digital Studio',
    city: 'Uzaktan',
    employmentType: 'Freelance · Yarı zamanlı · Uzaktan',
    salary: '65.000 - 85.000 TL',
    postedHoursAgo: 310,
    skills: ['Figma', 'HTML', 'CSS', 'Vue.js', 'TypeScript', 'JavaScript'],
    snippet: 'SaaS ürünümüzün geçiş animasyonları, yükleme durumları ve tasarım sistemi komponentlerinin proje bazlı iyileştirilmesi.',
    description: `Rol ve Ekip Hakkında
Kora Digital Studio'nun yeni analitik arayüzünde tasarım ekibi ile frontend mühendisleri arasında köprü kuracak, CSS/JS mikro etkileşimleri ve bileşen cilasını üstlenecek esnek saatli bir uzman arıyoruz.

Sorumluluklar
• Figma prototiplerindeki eğri ve geçiş sürelerini GPU dostu CSS/Vue geçişlerine aktarmak
• Skeleton ekranları, odak geçişleri ve klavye erişilebilirliğini iyileştirmek
• Tasarım tokenlarının açık ve koyu tema kontrastını denetlemek

Aranan Nitelikler
• CSS animasyonları, layout shift (CLS) önleme ve Vue/React bileşen yapısına hakimiyet
• Tasarım hassasiyeti ve güçlü portfolyo örnekleri

Sunduklarımız ve Yan Haklar
• Haftalık 20 saat esnek uzaktan çalışma modeli
• Proje kilometre taşlarına bağlı bonus

İşe Alım Süreci
1. Portfolyo ve canlı demo incelemesi
2. Kısa teknik tanışma`
  },
  {
    id: '11111111-1111-4111-8111-000000000122',
    title: 'Backend Engineer (.NET / C# / Microservices)',
    company: 'OBSS Tech',
    city: 'Ankara',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '88.000 - 118.000 TL',
    postedHoursAgo: 420,
    skills: ['C#', 'PostgreSQL', 'SQL', 'RabbitMQ', 'Docker', 'Kubernetes', 'REST', 'Git'],
    snippet: 'Yüksek işlem hacimli sigorta ve finans portalları için .NET 8, CQRS ve RabbitMQ tabanlı dağıtık servis geliştirme.',
    description: `Rol ve Ekip Hakkında
OBSS Kurumsal Çözümler ekibinde finans ve sigorta sektörüne yönelik kritik çekirdek sistemlerini modern .NET 8 mikroservislerine dönüştürüyoruz.

Sorumluluklar
• .NET 8, EF Core ve Dapper ile yüksek performanslı REST/gRPC API servisleri geliştirmek
• RabbitMQ ve Outbox pattern ile olay güdümlü asenkron süreçler kurmak
• PostgreSQL sorgu planlarını analiz edip indeksleme stratejileri oluşturmak
• xUnit ve Testcontainers ile entegrasyon testlerini yazmak

Aranan Nitelikler
• En az 3 yıl C# ve .NET Core/.NET 8 backend geliştirme deneyimi
• İlişkisel veritabanı optimizasyonu ve mesaj kuyruğu sistemleri tecrübesi
• SOLID, Clean Architecture ve Docker temellerine hakimiyet

Sunduklarımız ve Yan Haklar
• Rekabetçi maaş + özel sağlık sigortası + yemek ve ulaşım kartı
• Ankara ODTÜ Teknokent / Bilkent hibrit çalışma imkanı

İşe Alım Süreci
1. İK ön görüşmesi
2. .NET & SQL teknik mülakat
3. Takım tanışması`
  },
  {
    id: '11111111-1111-4111-8111-000000000123',
    title: 'Rust Systems & Telemetry Engineer (Connected Vehicles)',
    company: 'Veloce Mobility Labs',
    city: 'Bursa',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '115.000 - 150.000 TL',
    postedHoursAgo: 504,
    skills: ['Rust', 'Linux', 'C++', 'Kafka', 'PostgreSQL', 'Docker', 'gRPC'],
    snippet: 'Elektrikli araçlardan saniyelik akan telemetri paketlerini işleyen düşük bellek izli Rust ingestion servisleri.',
    description: `Rol ve Ekip Hakkında
Veloce Mobility Labs Bulut Telemetri ekibi, on binlerce araçtan MQTT/gRPC üzerinden gelen CAN-bus verilerini gerçek zamanlı doğrulayan, sıkıştıran ve zaman serisi veritabanlarına aktaran çekirdek motoru geliştirir.

Sorumluluklar
• Rust (Tokio, Tonic, Serde) ile yüksek throughput'lu ağ dinleyicileri ve veri yönlendiricileri yazmak
• Sıfır kopyalama (zero-copy) serileştirme ve bellek havuzlarıyla gecikmeyi milisaniye altında tutmak
• Kafka ve TimescaleDB/PostgreSQL entegrasyonlarını güvenilir geri basınç (backpressure) mekanizmalarıyla kurmak
• Linux çekirdek ağ ayarları (epoll, socket buffers) ve konteyner profillemesi yapmak

Aranan Nitelikler
• Rust veya Modern C++ ile en az 2.5 yıl sistem/ağ programlama deneyimi
• Eşzamanlılık, bellek güvenliği ve ikili (binary) protokoller hakkında güçlü bilgi
• Linux, Docker ve gRPC tecrübesi

Sunduklarımız ve Yan Haklar
• Yüksek mühendislik maaşı + elektrikli araç test sürüşü ve Ar-Ge laboratuvar erişimi
• Bursa içi servis/yemek + hibrit çalışma esnekliği

İşe Alım Süreci
1. Rust/C++ sistem programlama teknik sohbeti
2. Telemetri pipeline tasarım mülakatı
3. Teklif`
  },
  {
    id: '11111111-1111-4111-8111-000000000124',
    title: 'Product Analytics & SQL/Python Data Analyst',
    company: 'Insider One',
    city: 'İzmir',
    employmentType: 'Tam zamanlı · Hibrit',
    salary: '72.000 - 98.000 TL',
    postedHoursAgo: 530,
    skills: ['SQL', 'Python', 'PostgreSQL', 'ETL', 'Git'],
    snippet: 'Ürün hunisi, A/B test istatistikleri ve müşteri tutundurma (retention) analizlerinin otomasyonu.',
    description: `Rol ve Ekip Hakkında
Insider One Product Analytics ekibi, ürün yöneticilerinin her özellik kararını güvenilir A/B test sonuçları ve kohort analizleriyle almasını sağlar.

Sorumluluklar
• Karmaşık SQL (window functions, CTE) ve Python betikleriyle ürün kullanım hunileri çıkarmak
• Deney tasarımında istatistiksel anlamlılık, örneklem büyüklüğü ve guard-rail metriklerini hesaplamak
• Tekrarlayan raporları otomatik veri modellerine ve self-service panolara dönüştürmek

Aranan Nitelikler
• En az 2 yıl Ürün Analitiği veya Veri Analisti deneyimi
• Güçlü SQL ve Python (pandas/numpy) bilgisi
• İstatistik ve deneysel tasarım (A/B testing) temelleri

Sunduklarımız ve Yan Haklar
• Rekabetçi maaş + ESOP hisse programı + özel sağlık sigortası
• İzmir hibrit çalışma düzeni ve yemek kartı

İşe Alım Süreci
1. İK tanışma
2. SQL & ürün metriği vaka çalışması
3. Ürün Direktörü görüşmesi`
  }
];

const MOCK_CANDIDATES = [
  {
    id: '33333333-3333-4333-8333-000000000001',
    name: 'Caner Aktaş',
    firstName: 'Caner',
    lastName: 'Aktaş',
    email: 'caner.aktas@mock-candidate.jobridge.local',
    headline: 'Senior Backend Engineer · Node.js, TypeScript & Kafka',
    summary: '6 yıllık dağıtık backend deneyimi. Yüksek trafikli Node.js, TypeScript, PostgreSQL, MySQL, Redis, Kafka ve Kubernetes sistemleri geliştirdim.',
    skills: ['Node.js', 'TypeScript', 'PostgreSQL', 'MySQL', 'Redis', 'Kafka', 'Docker', 'Kubernetes', 'Go', 'gRPC', 'REST'],
    expTitle: 'Senior Backend Developer',
    expCompany: 'FinTech Core',
    eduSchool: 'İstanbul Teknik Üniversitesi',
    eduField: 'Bilgisayar Mühendisliği'
  },
  {
    id: '33333333-3333-4333-8333-000000000002',
    name: 'Melis Karaca',
    firstName: 'Melis',
    lastName: 'Karaca',
    email: 'melis.karaca@mock-candidate.jobridge.local',
    headline: 'Senior Frontend Engineer · Vue.js, React & Design Systems',
    summary: '5 yıldır Vue 3, React, Next.js, TypeScript ve erişilebilir tasarım sistemleri üzerine çalışıyorum. Vite, CSS mimarisi ve Vitest test otomasyonunda uzmanım.',
    skills: ['Vue.js', 'React', 'Next.js', 'TypeScript', 'JavaScript', 'CSS', 'Tailwind', 'Vite', 'Pinia', 'HTML', 'REST'],
    expTitle: 'Frontend Tech Lead',
    expCompany: 'PixelCloud SaaS',
    eduSchool: 'Orta Doğu Teknik Üniversitesi',
    eduField: 'Bilgisayar Mühendisliği'
  },
  {
    id: '33333333-3333-4333-8333-000000000003',
    name: 'Oğuzhan Erdem',
    firstName: 'Oğuzhan',
    lastName: 'Erdem',
    email: 'oguzhan.erdem@mock-candidate.jobridge.local',
    headline: 'Full-Stack Software Engineer · Vue, Node.js & SQL',
    summary: '3 yıllık Full-Stack deneyimimle Vue.js, TypeScript, Node.js, PostgreSQL, Docker ve REST API tabanlı SaaS ürünleri geliştirdim.',
    skills: ['TypeScript', 'JavaScript', 'Vue.js', 'Node.js', 'PostgreSQL', 'MySQL', 'Docker', 'Git', 'REST', 'HTML', 'CSS'],
    expTitle: 'Full-Stack Developer',
    expCompany: 'NovaPay',
    eduSchool: 'Ege Üniversitesi',
    eduField: 'Bilgisayar Mühendisliği'
  },
  {
    id: '33333333-3333-4333-8333-000000000004',
    name: 'Buse Demirci',
    firstName: 'Buse',
    lastName: 'Demirci',
    email: 'buse.demirci@mock-candidate.jobridge.local',
    headline: 'AI & Data Engineer · Python, RAG, Spark & Kafka',
    summary: 'Python, FastAPI, PyTorch, LLM RAG sistemleri ve Spark/Kafka veri hatları geliştiriyorum. SQL ve bulut altyapılarında güçlü temele sahibim.',
    skills: ['Python', 'FastAPI', 'PyTorch', 'SQL', 'PostgreSQL', 'Spark', 'Kafka', 'Docker', 'ETL', 'AWS'],
    expTitle: 'ML & Data Engineer',
    expCompany: 'DeepSense AI',
    eduSchool: 'Boğaziçi Üniversitesi',
    eduField: 'Bilgisayar Mühendisliği'
  },
  {
    id: '33333333-3333-4333-8333-000000000005',
    name: 'Kerem Yüksel',
    firstName: 'Kerem',
    lastName: 'Yüksel',
    email: 'kerem.yuksel@mock-candidate.jobridge.local',
    headline: 'Cloud & DevOps Platform Engineer · Kubernetes, AWS, Terraform',
    summary: 'Kubernetes, Terraform, AWS EKS, Linux, Docker ve CI/CD süreçlerini yöneten platform mühendisi. Gözlemlenebilirlik ve güvenlik otomasyonu odaklıyım.',
    skills: ['Kubernetes', 'Terraform', 'AWS', 'Docker', 'Linux', 'CI/CD', 'Python', 'Git', 'Azure'],
    expTitle: 'Senior DevOps Engineer',
    expCompany: 'ScaleInfra',
    eduSchool: 'Yıldız Teknik Üniversitesi',
    eduField: 'Elektronik ve Haberleşme Mühendisliği'
  },
  {
    id: '33333333-3333-4333-8333-000000000006',
    name: 'Defne Arıkan',
    firstName: 'Defne',
    lastName: 'Arıkan',
    email: 'defne.arikan@mock-candidate.jobridge.local',
    headline: 'Product Designer & UI Engineer · Figma, Accessibility & CSS',
    summary: '4 yıllık B2B SaaS ürün tasarımı, Figma tasarım sistemleri, WCAG erişilebilirlik ve HTML/CSS/Vue.js prototipleme deneyimi.',
    skills: ['Figma', 'HTML', 'CSS', 'JavaScript', 'Vue.js', 'TypeScript'],
    expTitle: 'Senior Product Designer',
    expCompany: 'CraftFlow',
    eduSchool: 'İzmir Yüksek Teknoloji Enstitüsü',
    eduField: 'Endüstriyel Tasarım'
  },
  {
    id: '33333333-3333-4333-8333-000000000007',
    name: 'Barış Çetin',
    firstName: 'Barış',
    lastName: 'Çetin',
    email: 'baris.cetin@mock-candidate.jobridge.local',
    headline: 'Mobile Software Engineer · iOS Swift, React Native & Flutter',
    summary: 'Fintech ve tüketici mobil uygulamalarında Swift, React Native, Flutter, TypeScript ve GraphQL/REST entegrasyonlarıyla 4.5 yıllık deneyim.',
    skills: ['React Native', 'Flutter', 'TypeScript', 'JavaScript', 'React', 'GraphQL', 'REST', 'Git', 'CI/CD'],
    expTitle: 'Senior Mobile Developer',
    expCompany: 'WalletX',
    eduSchool: 'Hacettepe Üniversitesi',
    eduField: 'Bilgisayar Mühendisliği'
  },
  {
    id: '33333333-3333-4333-8333-000000000008',
    name: 'Yusuf Tanrıverdi',
    firstName: 'Yusuf',
    lastName: 'Tanrıverdi',
    email: 'yusuf.tanriverdi@mock-candidate.jobridge.local',
    headline: 'Systems & Go/Java Backend Engineer · C++, Linux, gRPC',
    summary: 'Yüksek performanslı Go, Java, C++, gRPC ve dağıtık sistemler üzerine 5 yıllık mühendislik tecrübesi.',
    skills: ['Go', 'Java', 'C++', 'C', 'gRPC', 'Linux', 'Kafka', 'PostgreSQL', 'MySQL', 'Docker', 'Git'],
    expTitle: 'Core Systems Engineer',
    expCompany: 'TelemetryNet',
    eduSchool: 'Bilkent Üniversitesi',
    eduField: 'Bilgisayar Mühendisliği'
  },
  {
    id: '33333333-3333-4333-8333-000000000009',
    name: 'Sude Korkmaz',
    firstName: 'Sude',
    lastName: 'Korkmaz',
    email: 'sude.korkmaz@mock-candidate.jobridge.local',
    headline: 'QA Automation Engineer (SDET) · Playwright, Java & CI/CD',
    summary: 'Playwright, Cypress, Java, TypeScript, Postman ve SQL kullanarak kurumsal projelerde uçtan uca test otomasyonu kuruyorum.',
    skills: ['Java', 'TypeScript', 'Playwright', 'Cypress', 'Postman', 'REST', 'SQL', 'Docker', 'Git', 'CI/CD'],
    expTitle: 'SDET',
    expCompany: 'VerifyTech',
    eduSchool: 'Ankara Üniversitesi',
    eduField: 'Yazılım Mühendisliği'
  },
  {
    id: '33333333-3333-4333-8333-000000000010',
    name: 'Arda Kılıçarslan',
    firstName: 'Arda',
    lastName: 'Kılıçarslan',
    email: 'arda.kilicarslan@mock-candidate.jobridge.local',
    headline: 'Bilgisayar Mühendisliği Son Sınıf · Full-Stack & .NET/Node.js',
    summary: 'Üniversite 4. sınıf öğrencisiyim. JavaScript, Vue.js, Node.js, C#, SQL ve Git ile kulüp ve açık kaynak projeleri geliştirdim.',
    skills: ['JavaScript', 'Vue.js', 'Node.js', 'C#', 'SQL', 'Git', 'HTML', 'CSS', 'REST'],
    expTitle: 'Yazılım Geliştirme Stajyeri',
    expCompany: 'CampusLabs',
    eduSchool: 'Uludağ Üniversitesi',
    eduField: 'Bilgisayar Mühendisliği'
  }
];

// Deterministic spread of candidate applications per job (leaving #121 and #124 with 0 applicants so "Henüz başvuru yok" also shows)
const JOB_APPLICATION_MAP = {
  '11111111-1111-4111-8111-000000000101': [0, 2, 7, 4, 9],
  '11111111-1111-4111-8111-000000000102': [1, 2, 5, 6, 9],
  '11111111-1111-4111-8111-000000000103': [2, 0, 1, 9, 8],
  '11111111-1111-4111-8111-000000000104': [4, 0, 3, 7],
  '11111111-1111-4111-8111-000000000105': [3, 4, 0, 7],
  '11111111-1111-4111-8111-000000000106': [3, 0, 4, 7],
  '11111111-1111-4111-8111-000000000107': [6, 1, 2],
  '11111111-1111-4111-8111-000000000108': [7, 9, 2, 8],
  '11111111-1111-4111-8111-000000000109': [8, 2, 1, 9],
  '11111111-1111-4111-8111-000000000110': [5, 1, 6],
  '11111111-1111-4111-8111-000000000111': [4, 3, 7],
  '11111111-1111-4111-8111-000000000112': [7, 4],
  '11111111-1111-4111-8111-000000000113': [0, 7, 4],
  '11111111-1111-4111-8111-000000000114': [9, 2, 5, 1],
  '11111111-1111-4111-8111-000000000115': [7, 0, 4, 2],
  '11111111-1111-4111-8111-000000000116': [6, 1, 2],
  '11111111-1111-4111-8111-000000000117': [4, 3, 0],
  '11111111-1111-4111-8111-000000000118': [1, 2, 5, 6],
  '11111111-1111-4111-8111-000000000119': [6, 5, 9],
  '11111111-1111-4111-8111-000000000120': [4, 3],
  '11111111-1111-4111-8111-000000000122': [9, 8, 7],
  '11111111-1111-4111-8111-000000000123': [7, 4, 0]
};

async function ensureCity(connection, name) {
  const value = String(name ?? '').trim();
  if (!value) return null;
  await connection.execute('INSERT IGNORE INTO cities (name) VALUES (?)', [value]);
  const [rows] = await connection.execute('SELECT id FROM cities WHERE name = ? LIMIT 1', [value]);
  return rows[0]?.id ?? null;
}

async function ensureEmployerUser(connection, company) {
  const now = toSqlDate(new Date());
  await connection.execute(
    `INSERT INTO users (id, email, role, is_active, email_verified_at, name, password_hash, auth_provider, created_at, updated_at)
     VALUES (?, ?, 'employer', 1, ?, ?, NULL, 'password', ?, ?)
     ON DUPLICATE KEY UPDATE
       name = VALUES(name),
       is_active = 1,
       updated_at = VALUES(updated_at)`,
    [company.employerId, company.employerEmail, now, company.employerName, now, now]
  );
}

async function ensureCompany(connection, company, cityId) {
  const now = toSqlDate(new Date());
  const logoFilename = `mock-${company.slug}.svg`;
  fs.writeFileSync(path.join(companyUploadDir, logoFilename), buildCompanySvg(company.logoColors), 'utf8');
  const logoPath = `uploads/company/${logoFilename}`;

  await connection.execute(
    `INSERT INTO companies (
       name, city_id, website, logo_path, about, industry,
       tagline, company_size, founded_year, email, owner_user_id, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       city_id = COALESCE(VALUES(city_id), city_id),
       website = VALUES(website),
       logo_path = VALUES(logo_path),
       about = VALUES(about),
       industry = VALUES(industry),
       tagline = VALUES(tagline),
       company_size = VALUES(company_size),
       founded_year = VALUES(founded_year),
       email = VALUES(email),
       owner_user_id = COALESCE(owner_user_id, VALUES(owner_user_id)),
       updated_at = VALUES(updated_at)`,
    [
      company.name,
      cityId,
      company.website,
      logoPath,
      company.about,
      company.industry,
      company.tagline,
      company.companySize,
      company.foundedYear,
      company.employerEmail,
      company.employerId,
      now,
      now
    ]
  );
  const [rows] = await connection.execute('SELECT id FROM companies WHERE name = ? LIMIT 1', [company.name]);
  return rows[0]?.id ?? null;
}

async function ensureSkill(connection, rawName) {
  const canonical = normalizeSkill(rawName) || String(rawName ?? '').trim();
  if (!canonical) return null;
  await connection.execute('INSERT IGNORE INTO skills (name) VALUES (?)', [canonical]);
  const [rows] = await connection.execute('SELECT id FROM skills WHERE name = ? LIMIT 1', [canonical]);
  return rows[0]?.id ?? null;
}

async function ensureMockCandidate(connection, candidate, idx) {
  const now = toSqlDate(new Date());
  const cvId = `44444444-4444-4444-8444-0000000000${String(idx + 1).padStart(2, '0')}`;
  const expId = `55555555-5555-4555-8555-0000000000${String(idx + 1).padStart(2, '0')}`;
  const eduId = `66666666-6666-4666-8666-0000000000${String(idx + 1).padStart(2, '0')}`;

  await connection.execute(
    `INSERT INTO users (id, email, role, is_active, email_verified_at, name, password_hash, auth_provider, created_at, updated_at)
     VALUES (?, ?, 'candidate', 1, ?, ?, NULL, 'password', ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), updated_at = VALUES(updated_at)`,
    [candidate.id, candidate.email, now, candidate.name, now, now]
  );

  const privacySettings = JSON.stringify({
    email: 'only_me',
    phone: 'only_me',
    address: 'only_me',
    birthday: 'only_me',
    nameParts: { firstName: candidate.firstName, lastName: candidate.lastName }
  });

  await connection.execute(
    `INSERT INTO candidate_profiles (user_id, headline, summary, privacy_settings, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       headline = VALUES(headline),
       summary = VALUES(summary),
       privacy_settings = VALUES(privacy_settings),
       updated_at = VALUES(updated_at)`,
    [candidate.id, candidate.headline, candidate.summary, privacySettings, now, now]
  );

  await connection.execute('DELETE FROM candidate_skills WHERE candidate_id = ?', [candidate.id]);
  for (const rawSkill of candidate.skills) {
    const skillId = await ensureSkill(connection, rawSkill);
    if (skillId) {
      await connection.execute(
        'INSERT IGNORE INTO candidate_skills (candidate_id, skill_id) VALUES (?, ?)',
        [candidate.id, skillId]
      );
    }
  }

  const experiences = [
    {
      id: expId,
      title: candidate.expTitle,
      company: candidate.expCompany,
      employmentType: 'full_time',
      location: 'İstanbul',
      locationType: 'hybrid',
      startMonth: '2022-03',
      endMonth: '',
      isCurrent: true,
      description: candidate.summary
    }
  ];
  const education = [
    {
      id: eduId,
      school: candidate.eduSchool,
      degree: 'Lisans',
      fieldOfStudy: candidate.eduField,
      startMonth: '2017-09',
      endMonth: '2021-06',
      isCurrent: false,
      grade: '3.40',
      description: ''
    }
  ];

  await connection.execute(
    `INSERT INTO candidate_experiences (id, user_id, title, employment_type, company, location, location_type, start_month, end_month, is_current, description, created_at, updated_at)
     VALUES (?, ?, ?, 'full_time', ?, 'İstanbul', 'hybrid', '2022-03', '', 1, ?, ?, ?)
     ON DUPLICATE KEY UPDATE title = VALUES(title), company = VALUES(company), updated_at = VALUES(updated_at)`,
    [expId, candidate.id, candidate.expTitle, candidate.expCompany, candidate.summary, now, now]
  );

  await connection.execute(
    `INSERT INTO candidate_educations (id, user_id, school, degree, field_of_study, start_month, end_month, is_current, grade, description, created_at, updated_at)
     VALUES (?, ?, ?, 'Lisans', ?, '2017-09', '2021-06', 0, '3.40', '', ?, ?)
     ON DUPLICATE KEY UPDATE school = VALUES(school), field_of_study = VALUES(field_of_study), updated_at = VALUES(updated_at)`,
    [eduId, candidate.id, candidate.eduSchool, candidate.eduField, now, now]
  );

  const rawText = [
    candidate.name,
    candidate.headline,
    candidate.summary,
    candidate.skills.join(' '),
    `${candidate.expTitle} ${candidate.expCompany}`,
    `${candidate.eduSchool} ${candidate.eduField}`
  ].join('\n');

  await connection.execute(
    `INSERT INTO cvs (id, candidate_id, title, headline, summary, experiences, education, projects, skills, raw_text, is_active, template, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, 1, 'ats', ?, ?)
     ON DUPLICATE KEY UPDATE
       headline = VALUES(headline),
       summary = VALUES(summary),
       experiences = VALUES(experiences),
       education = VALUES(education),
       skills = VALUES(skills),
       raw_text = VALUES(raw_text),
       updated_at = VALUES(updated_at)`,
    [
      cvId,
      candidate.id,
      `${candidate.name} - CV`,
      candidate.headline,
      candidate.summary,
      JSON.stringify(experiences),
      JSON.stringify(education),
      JSON.stringify(candidate.skills),
      rawText,
      now,
      now
    ]
  );

  return {
    id: cvId,
    candidateId: candidate.id,
    candidateName: candidate.name,
    candidateEmail: candidate.email,
    title: `${candidate.name} - CV`,
    headline: candidate.headline,
    summary: candidate.summary,
    experiences,
    education,
    projects: [],
    skills: candidate.skills,
    rawText
  };
}

async function main() {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const companyMap = new Map();
    for (const company of MOCK_COMPANIES) {
      await ensureEmployerUser(connection, company);
      const cityId = company.city === 'Uzaktan' ? null : await ensureCity(connection, company.city);
      const companyId = await ensureCompany(connection, company, cityId);
      companyMap.set(company.name, { companyId, employerId: company.employerId });
    }

    const seededJobsById = new Map();

    for (const job of MOCK_JOBS) {
      const cityId = job.city === 'Uzaktan' ? null : await ensureCity(connection, job.city);
      const companyInfo = companyMap.get(job.company);
      const companyId = companyInfo?.companyId ?? null;
      const employerId = companyInfo?.employerId ?? null;
      const postedDate = hoursAgo(job.postedHoursAgo);
      const nowDate = new Date();
      const normalizedSkills = [];
      const seen = new Set();
      for (const s of job.skills) {
        const canonical = normalizeSkill(s) || s.trim();
        if (canonical && !seen.has(canonical.toLowerCase())) {
          seen.add(canonical.toLowerCase());
          normalizedSkills.push(canonical);
        }
      }

      await connection.execute(
        `INSERT INTO job_postings (
          id, source, external_id, employer_id, company_id, city_id,
          title, company, city, description, snippet, salary, employment_type,
          url, posted_at, skills, status, raw_payload, is_demo, created_at, updated_at
        ) VALUES (?, 'internal', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, 'open', NULL, 0, ?, ?)
        ON DUPLICATE KEY UPDATE
          employer_id = VALUES(employer_id),
          company_id = VALUES(company_id),
          city_id = VALUES(city_id),
          title = VALUES(title),
          company = VALUES(company),
          city = VALUES(city),
          description = VALUES(description),
          snippet = VALUES(snippet),
          salary = VALUES(salary),
          employment_type = VALUES(employment_type),
          posted_at = VALUES(posted_at),
          skills = VALUES(skills),
          status = 'open',
          is_demo = 0,
          updated_at = VALUES(updated_at)`,
        [
          job.id,
          `mock-${job.id.slice(-3)}`,
          employerId,
          companyId,
          cityId,
          job.title,
          job.company,
          job.city,
          job.description,
          job.snippet,
          job.salary,
          job.employmentType,
          toSqlDate(postedDate),
          JSON.stringify(normalizedSkills),
          toSqlDate(postedDate),
          toSqlDate(nowDate)
        ]
      );

      await connection.execute('DELETE FROM job_requirements WHERE job_id = ?', [job.id]);
      for (const skillName of normalizedSkills) {
        const skillId = await ensureSkill(connection, skillName);
        if (skillId) {
          await connection.execute(
            'INSERT IGNORE INTO job_requirements (job_id, skill_id, weight, mandatory) VALUES (?, ?, 1.00, 1)',
            [job.id, skillId]
          );
        }
      }

      seededJobsById.set(job.id, {
        ...job,
        skills: normalizedSkills
      });
    }

    const candidateCvs = [];
    for (let i = 0; i < MOCK_CANDIDATES.length; i++) {
      const cv = await ensureMockCandidate(connection, MOCK_CANDIDATES[i], i);
      candidateCvs.push(cv);
    }

    let appCount = 0;
    const statuses = ['applied', 'shortlisted', 'interview', 'applied'];
    for (const [jobId, candidateIndices] of Object.entries(JOB_APPLICATION_MAP)) {
      const job = seededJobsById.get(jobId);
      if (!job) continue;

      for (let k = 0; k < candidateIndices.length; k++) {
        const candIdx = candidateIndices[k];
        const cv = candidateCvs[candIdx];
        if (!cv) continue;

        const match = computeMatch(cv, job);
        const appId = `77777777-${jobId.slice(-4)}-4777-8777-0000000000${String(candIdx + 1).padStart(2, '0')}`;
        const appliedAt = toSqlDate(hoursAgo(Math.max(1, job.postedHoursAgo - 2 - k * 3)));
        const status = statuses[(candIdx + k) % statuses.length];

        await connection.execute(
          `INSERT INTO applications (
             id, candidate_id, candidate_email, candidate_name, job_id, cv_id, status,
             match_score, match_components, matched_skills, missing_skills, model_version,
             applied_at, updated_at, cv_snapshot
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             match_score = VALUES(match_score),
             match_components = VALUES(match_components),
             matched_skills = VALUES(matched_skills),
             missing_skills = VALUES(missing_skills),
             cv_snapshot = VALUES(cv_snapshot),
             updated_at = VALUES(updated_at)`,
          [
            appId,
            cv.candidateId,
            cv.candidateEmail,
            cv.candidateName,
            job.id,
            cv.id,
            status,
            match.score,
            JSON.stringify(match.components),
            JSON.stringify(match.matchedSkills),
            JSON.stringify(match.missingSkills),
            match.modelVersion || 'v1',
            appliedAt,
            appliedAt,
            JSON.stringify({
              name: cv.candidateName,
              email: cv.candidateEmail,
              headline: cv.headline,
              summary: cv.summary,
              skills: cv.skills,
              experiences: cv.experiences,
              educations: cv.education
            })
          ]
        );
        appCount += 1;
      }
    }

    await connection.commit();
    console.log(
      `Seeded ${MOCK_JOBS.length} detailed mock jobs across ${MOCK_COMPANIES.length} companies with logos, ${candidateCvs.length} mock candidates, and ${appCount} mock applications.`
    );
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Mock job seed failed:', error);
  process.exit(1);
});
