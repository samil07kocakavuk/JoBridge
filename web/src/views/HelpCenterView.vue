<script setup>
import { ref } from 'vue';
import { useAuthStore } from '../stores/auth';
import PageHeader from '../components/PageHeader.vue';

const auth = useAuthStore();
const openIndex = ref(0);

const guides = [
  {
    title: 'CV oluşturma, PDF ayrıştırma ve aktif CV seçimi',
    body: 'CV’ler sayfasından PDF veya DOCX formatındaki özgeçmişinizi yükleyerek alanların otomatik doldurulmasını sağlayabilirsiniz. Birden fazla CV tutabilir ve ilan uyum hesaplamalarında baz alınacak CV’yi "Aktif" olarak işaretleyebilirsiniz.'
  },
  {
    title: 'Uyum skoru (0–100) ve Gap Raporu nasıl çalışır?',
    body: 'Her ilan için aktif CV’nizdeki teknik yetkinlikler, metin içeriği ve deneyim süresi karşılaştırılır. İlan kartından veya önizleme panelinden "Gap Raporu"na geçerek eksik görünen yetkinlikleri ve AI uyarlama önerilerini inceleyebilirsiniz.'
  },
  {
    title: 'Teknik değerlendirme testleri ve aday karnesi',
    body: 'Başvuru sonrasında pozisyona özel teknik doğrulama testi oluşturulduğunda Başvurular ekranından sınava katılabilirsiniz. Sonuçlar işveren tarafında aday karnesine otomatik yansır.'
  },
  {
    title: 'Google Meet mülakat bağlantısı ve mesajlaşma',
    body: 'İşverenler Mülakatlar sayfasından Google hesaplarını bağlayarak adaylar için tek tıkla takvim daveti ve Meet bağlantısı oluşturabilir. Görüşme linkleri hem Mesajlar hem de Aday Paneli üzerinde görünür.'
  }
];

function toggle(index) {
  openIndex.value = openIndex.value === index ? -1 : index;
}
</script>

<template>
  <div class="page page--form">
    <PageHeader
      eyebrow="Destek & Rehber"
      title="Yardım Merkezi"
      lead="JoBridge üzerindeki eşleşme, CV yönetimi, teknik test ve mülakat süreçleri hakkında hızlı rehber."
    >
      <template #actions>
        <router-link :to="auth.isEmployer ? '/employer/jobs' : '/jobs'" class="btn btn--primary">
          {{ auth.isEmployer ? 'İlanlarıma git' : 'İlanları keşfet' }}
        </router-link>
      </template>
    </PageHeader>

    <div class="stack">
      <div class="landing__faq-list">
        <div
          v-for="(item, index) in guides"
          :key="item.title"
          class="landing__faq-item"
          :class="{ 'is-open': openIndex === index }"
        >
          <button
            type="button"
            class="landing__faq-q"
            :aria-expanded="openIndex === index"
            @click="toggle(index)"
          >
            <span>{{ item.title }}</span>
            <span class="landing__faq-icon" aria-hidden="true">{{ openIndex === index ? '−' : '+' }}</span>
          </button>
          <div v-if="openIndex === index" class="landing__faq-a">
            <p>{{ item.body }}</p>
          </div>
        </div>
      </div>

      <section class="panel">
        <div class="panel__head">
          <h2 class="panel__title">Hızlı İpuçları</h2>
        </div>
        <div class="panel__body stack-sm">
          <p class="small muted">
            Sağ alt köşedeki <strong>JoBridge Asistan</strong> düğmesini kullanarak doğal dille ilan arayabilir, CV metninizi düzenleyebilir veya mülakat planı oluşturabilirsiniz.
          </p>
        </div>
      </section>
    </div>
  </div>
</template>
