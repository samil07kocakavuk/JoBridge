<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps({
  open: { type: Boolean, default: false },
  docKey: { type: String, default: 'kvkk' }
});

const emit = defineEmits(['close', 'select']);

const docs = {
  kvkk: {
    label: 'KVKK Aydınlatma',
    title: 'Kişisel Verilerin Korunması (KVKK) Aydınlatma Metni',
    note: 'Taslak Yer Tutucu · Hukuk incelemesi sonrası nihai metinle güncellenmelidir.',
    sections: [
      {
        heading: '1. Veri Sorumlusu',
        body: '[Şirket Unvanı / JoBridge] olarak 6698 sayılı Kişisel Verilerin Korunması Kanunu (“KVKK”) kapsamında veri sorumlusu sıfatıyla hareket etmekteyiz.'
      },
      {
        heading: '2. İşlenen Kişisel Veriler',
        body: 'Kimlik ve iletişim bilgileri (ad, soyad, e-posta), özgeçmiş/CV verileri (eğitim, iş deneyimi, yetkinlikler), başvuru ve teknik test kayıtları, mesajlaşma içerikleri ve oturum güvenliği kayıtları işlenmektedir.'
      },
      {
        heading: '3. İşleme Amaçları ve Aktarım',
        body: 'Verileriniz; aday-ilan uyum skorlaması, başvuruların ilgili işverenlere iletilmesi, AI destekli CV analizi ve Google Meet mülakat planlaması amacıyla işlenir. İlgili işverenler ve entegre teknik servis sağlayıcılarla (onayınıza bağlı olarak) paylaşılabilir.'
      },
      {
        heading: '4. Haklarınız (KVKK m.11)',
        body: 'Verilerinizin işlenip işlenmediğini öğrenme, düzeltilmesini veya silinmesini talep etme haklarınız için [destek@jobridge.example] adresinden bize ulaşabilirsiniz.'
      }
    ]
  },
  terms: {
    label: 'Kullanım Koşulları',
    title: 'Kullanıcı Sözleşmesi ve Kullanım Koşulları',
    note: 'Taslak Yer Tutucu · Canlı yayın öncesi şirket bilgilerine göre uyarlanmalıdır.',
    sections: [
      {
        heading: '1. Hizmetin Kapsamı',
        body: 'JoBridge; adayların özgeçmişlerini yönetebildiği, ilanlarla yetkinlik bazlı eşleşebildiği ve işverenlerin aday havuzunu değerlendirebildiği bir kariyer platformudur.'
      },
      {
        heading: '2. Kullanıcı Yükümlülükleri',
        body: 'Adaylar doğru ve güncel CV bilgileri paylaşmakla, işverenler ise gerçek ve yanıltıcı olmayan iş ilanları yayınlamakla yükümlüdür. Sahte hesap, spam veya izinsiz veri kazıma yasaktır.'
      },
      {
        heading: '3. Sorumluluk Sınırı',
        body: 'Uyum skorları ve AI önerileri karar destek amaçlıdır; işe alım kararları tamamen ilgili işverenin sorumluluğundadır.'
      }
    ]
  },
  privacy: {
    label: 'Gizlilik & Çerezler',
    title: 'Gizlilik Politikası ve Çerez Bilgilendirmesi',
    note: 'Güncel Durum: Yalnızca zorunlu yerel depolama kullanılmaktadır.',
    sections: [
      {
        heading: '1. Çerez ve Yerel Depolama Kullanımı',
        body: 'JoBridge şu anda reklam, davranışsal hedefleme veya 3. parti izleme çerezi kullanmamaktadır.'
      },
      {
        heading: '2. Zorunlu Teknik Kayıtlar',
        body: 'Tarayıcınızda yalnızca güvenli oturum yönetimi (JWT token) ve açık/koyu tema tercihinizi hatırlamak amacıyla yerel depolama (localStorage) kayıtları tutulur.'
      },
      {
        heading: '3. Üçüncü Taraf Analitik Eklenmesi Durumu',
        body: 'İleride analitik veya pazarlama çerezleri eklenmesi halinde açık rıza (Kabul Et / Reddet) tercih paneli devreye alınacaktır.'
      }
    ]
  },
  imprint: {
    label: 'Künye',
    title: 'Şirket Künyesi ve İletişim Bilgileri',
    note: 'Taslak Yer Tutucu · Şirketleşme ve ETBİS/ticari bilgiler eklenecektir.',
    sections: [
      {
        heading: 'Ticaret Unvanı',
        body: '[Şirket Tam Unvanı A.Ş. / Ltd. Şti.]'
      },
      {
        heading: 'MERSİS / Vergi Bilgileri',
        body: 'MERSİS No: [0000-0000-0000-0000] · Vergi Dairesi / No: [Belirlenecek]'
      },
      {
        heading: 'Adres & İletişim',
        body: 'Adres: [Şehir / İlçe, Tam Adres] · E-posta: [iletisim@jobridge.example] · KEP: [kep@hs01.kep.tr]'
      }
    ]
  }
};

const activeDoc = computed(() => docs[props.docKey] ?? docs.kvkk);
const tabs = computed(() => Object.entries(docs).map(([key, item]) => ({ key, label: item.label })));
const panelRef = ref(null);
const tabRefs = ref([]);
const indicatorStyle = ref({ width: '0px', transform: 'translateX(0px)', opacity: '0' });
let previousActiveElement = null;

async function updateIndicator() {
  if (!props.open) return;
  await nextTick();
  const activeIndex = tabs.value.findIndex((t) => t.key === props.docKey);
  const el = tabRefs.value[activeIndex];
  if (!el) return;
  indicatorStyle.value = {
    width: `${el.offsetWidth}px`,
    transform: `translateX(${el.offsetLeft}px)`,
    opacity: '1'
  };
}

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      previousActiveElement =
        typeof document !== 'undefined' ? document.activeElement : null;
      await nextTick();
      void updateIndicator();
      const activeIdx = tabs.value.findIndex((t) => t.key === props.docKey);
      const targetEl = tabRefs.value[activeIdx] || tabRefs.value[0];
      targetEl?.focus?.();
    } else if (previousActiveElement && typeof previousActiveElement.focus === 'function') {
      previousActiveElement.focus();
      previousActiveElement = null;
    }
  }
);

watch(
  () => props.docKey,
  () => {
    void updateIndicator();
  }
);

function onTabKeydown(event, index) {
  const list = tabs.value;
  if (!list.length) return;
  let nextIdx = -1;
  if (event.key === 'ArrowRight') nextIdx = (index + 1) % list.length;
  else if (event.key === 'ArrowLeft') nextIdx = (index - 1 + list.length) % list.length;
  else if (event.key === 'Home') nextIdx = 0;
  else if (event.key === 'End') nextIdx = list.length - 1;
  if (nextIdx < 0) return;
  event.preventDefault();
  emit('select', list[nextIdx].key);
  nextTick(() => tabRefs.value[nextIdx]?.focus?.());
}

function onKeydown(event) {
  if (!props.open) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
    return;
  }
  if (event.key === 'Tab' && panelRef.value) {
    const focusables = Array.from(
      panelRef.value.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && (document.activeElement === first || !panelRef.value.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !panelRef.value.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('resize', updateIndicator);
  void updateIndicator();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('resize', updateIndicator);
  previousActiveElement = null;
});

const { t } = useLocale();
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="legal-modal" role="dialog" aria-modal="true" :aria-label="activeDoc.title">
      <div class="legal-modal__backdrop" @click="emit('close')" @keydown.esc="emit('close')"></div>
      <div ref="panelRef" class="legal-modal__panel">
        <header class="legal-modal__head">
          <div class="legal-modal__tabs" role="tablist">
            <span class="legal-modal__indicator" :style="indicatorStyle" aria-hidden="true"></span>
            <button
              v-for="(tab, index) in tabs"
              :id="`legal-tab-${tab.key}`"
              :key="tab.key"
              :ref="(el) => { if (el) tabRefs[index] = el; }"
              type="button"
              role="tab"
              :tabindex="docKey === tab.key ? 0 : -1"
              :aria-selected="docKey === tab.key"
              :aria-controls="`legal-panel-${tab.key}`"
              class="legal-modal__tab"
              :class="{ 'is-active': docKey === tab.key }"
              @click="emit('select', tab.key)"
              @keydown="onTabKeydown($event, index)"
            >
              {{ tab.label }}
            </button>
          </div>
          <button type="button" class="legal-modal__close" :aria-label="t('common.close')" @click="emit('close')">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </header>

        <div
          :id="`legal-panel-${activeDoc.title ? docKey : 'kvkk'}`"
          class="legal-modal__body"
          role="tabpanel"
          :aria-labelledby="`legal-tab-${docKey}`"
        >
          <h2>{{ activeDoc.title }}</h2>
          <p class="legal-modal__note">{{ activeDoc.note }}</p>
          <div class="legal-modal__sections">
            <section v-for="section in activeDoc.sections" :key="section.heading" class="legal-modal__section">
              <h3>{{ section.heading }}</h3>
              <p>{{ section.body }}</p>
            </section>
          </div>
        </div>

        <footer class="legal-modal__foot">
          <button type="button" class="btn btn--primary btn--sm" @click="emit('close')">{{ t('ui.anladim_kapat_916b') }}</button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
