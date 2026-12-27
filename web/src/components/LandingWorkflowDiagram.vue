<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, ref, watch } from 'vue';

const props = defineProps({
  visible: { type: Boolean, default: false }
});

const activeTrack = ref('candidate');
const focusedStep = ref(0);

watch(activeTrack, () => {
  focusedStep.value = 0;
});

const tracks = {
  candidate: {
    steps: [
      {
        num: '01',
        title: 'Profil & PDF Yükle',
        summary: 'PDF CV’ni aktar ya da bilgilerini gir; profilin tek merkezde oluşsun.',
        output: 'Otomatik Profil',
        icon: 'profile'
      },
      {
        num: '02',
        title: 'Uyum Skorunu Gör',
        summary: 'İş, staj ve akademi ilanlarında /10 uyum puanını ve eksiklerini gör.',
        output: '9.4/10 · Sıralama',
        icon: 'score'
      },
      {
        num: '03',
        title: 'Otomatik ATS CV',
        summary: 'Başvuruda CV arka planda hazırlanır; istediğin an önizleyip indirirsin.',
        output: 'İlansa Özel PDF',
        icon: 'cv'
      },
      {
        num: '04',
        title: 'Test, Mesaj & Meet',
        summary: 'Teknik testini tamamla, mesajlaş ve tek tıkla Google Meet’e katıl.',
        output: 'Doğrudan Görüşme',
        icon: 'meet'
      }
    ]
  },
  employer: {
    steps: [
      {
        num: '01',
        title: 'Şirket Profilini Kur',
        summary: 'Kurum vitrinini dakikalar içinde oluştur ve güvenle yayınla.',
        output: 'Doğrulanmış Vitrin',
        icon: 'profile'
      },
      {
        num: '02',
        title: 'Akıllı İlan Aç',
        summary: 'Açıklamayı yaz ya da JoBot’a söyle; yetkinlikler otomatik önerilsin.',
        output: 'Otomatik Etiketler',
        icon: 'spark'
      },
      {
        num: '03',
        title: 'Skorlu Havuzu İncele',
        summary: 'Başvurular uyum puanına göre sıralansın; eksik/güçlü yönler net görünsün.',
        output: '#1 · 9.6/10 Aday',
        icon: 'score'
      },
      {
        num: '04',
        title: 'Test Et & Görüş',
        summary: 'Aday karnesinden teknik test gönder, mesajlaş ve Meet planla.',
        output: 'Tek Tıkla Meet',
        icon: 'meet'
      }
    ]
  }
};

const activeSteps = computed(() => tracks[activeTrack.value].steps);
const railFillPercent = computed(() => {
  if (!props.visible) return 0;
  return (focusedStep.value / (activeSteps.value.length - 1)) * 100;
});

const { t } = useLocale();
</script>

<template>
  <div class="journey" :class="{ 'is-drawn': visible }">
    <div class="journey__bar">
      <div class="journey__headline">
        <h2 class="journey__title">İlk adımdan mülakata kadar baştan sona rehberlik.</h2>
        <p class="journey__sub">
          Profil kurulumundan uyum analizine, arka plan CV hazırlığından görüşmeye her adım birbirine bağlı çalışır.
        </p>
      </div>

      <div class="mode mode--compact journey__switch" role="tablist" aria-label="Süreç akışı">
        <button
          type="button"
          :class="{ 'is-active': activeTrack === 'candidate' }"
          @click="activeTrack = 'candidate'"
        >
          {{ t('ui.aday_akisi_11zk') }}
        </button>
        <button
          type="button"
          :class="{ 'is-active': activeTrack === 'employer' }"
          @click="activeTrack = 'employer'"
        >
          {{ t('ui.isveren_sureci_1b6x') }}
        </button>
      </div>
    </div>

    <div :key="activeTrack" class="journey__board">
      <div class="journey__rail" aria-hidden="true">
        <div class="journey__rail-track"></div>
        <div class="journey__rail-fill" :style="{ '--rail-scale': railFillPercent / 100 }"></div>
      </div>

      <ol class="journey__steps">
        <li
          v-for="(step, idx) in activeSteps"
          :key="step.num + activeTrack"
          class="journey__step"
          :class="{ 'is-passed': idx <= focusedStep, 'is-selected': idx === focusedStep }"
          :style="{ '--step-delay': `${idx * 115 + 90}ms` }"
          @pointerenter="focusedStep = idx"
          @click="focusedStep = idx"
          @keydown.enter="focusedStep = idx"
        >
          <div class="journey__medallion">
            <span class="journey__num">{{ step.num }}</span>
            <span class="journey__icon" aria-hidden="true">
              <svg v-if="step.icon === 'profile'" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <svg v-else-if="step.icon === 'score'" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 20V10" />
                <path d="M18 20V4" />
                <path d="M6 20v-4" />
              </svg>
              <svg v-else-if="step.icon === 'cv'" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="8" y1="13" x2="16" y2="13" />
                <line x1="8" y1="17" x2="13" y2="17" />
              </svg>
              <svg v-else-if="step.icon === 'spark'" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
              </svg>
              <svg v-else width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polygon points="23 7 16 12 23 17 23 7" />
                <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
              </svg>
            </span>
          </div>

          <div class="journey__card">
            <h3>{{ step.title }}</h3>
            <p>{{ step.summary }}</p>
            <span class="journey__output">{{ step.output }}</span>
          </div>
        </li>
      </ol>
    </div>
  </div>
</template>

<style scoped>
.journey {
  max-width: var(--shell);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.journey__bar {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 18px 28px;
}

.journey__title {
  font-size: clamp(1.45rem, 2.5vw, 2rem);
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.025em;
  color: var(--ink);
}

.journey__sub {
  margin-top: 8px;
  max-width: 60ch;
  font-size: 0.96rem;
  color: var(--ink-2);
  line-height: 1.55;
}

.journey__switch {
  flex-shrink: 0;
}

.journey__board {
  position: relative;
  padding-top: 4px;
}

.journey__rail {
  position: absolute;
  top: 22px;
  left: 12.5%;
  right: 12.5%;
  height: 3px;
  z-index: 0;
}

.journey__rail-track,
.journey__rail-fill {
  position: absolute;
  inset: 0;
  border-radius: 999px;
}

.journey__rail-track {
  background: var(--line-strong);
}

.journey__rail-fill {
  background: linear-gradient(90deg, var(--accent), #38bdf8);
  transform-origin: left center;
  transform: scaleX(0);
  transition: transform 380ms cubic-bezier(0.22, 1, 0.36, 1);
}

.journey.is-drawn .journey__rail-fill {
  transform: scaleX(var(--rail-scale, 1));
}

.journey__steps {
  position: relative;
  z-index: 1;
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}

.journey__step {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  cursor: pointer;
  opacity: 0;
  transform: translateY(14px);
}

.journey.is-drawn .journey__step {
  animation: journeyStepRise 460ms cubic-bezier(0.22, 1, 0.36, 1) var(--step-delay, 0ms) both;
}

.journey__medallion {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px 5px 6px;
  height: 38px;
  border-radius: var(--radius-pill);
  background: var(--surface);
  border: 1.5px solid var(--line-strong);
  box-shadow: var(--shadow-xs);
  transition:
    border-color 220ms var(--ease),
    background-color 220ms var(--ease),
    box-shadow 220ms var(--ease),
    transform 200ms var(--ease);
}

.journey__num {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--surface-2);
  color: var(--muted);
  font-family: var(--mono);
  font-size: 0.74rem;
  font-weight: 700;
  display: grid;
  place-items: center;
  transition: background-color 220ms var(--ease), color 220ms var(--ease);
}

.journey__icon {
  display: inline-grid;
  place-items: center;
  color: var(--muted);
  transition: color 220ms var(--ease);
}

.journey__step.is-passed .journey__medallion {
  border-color: var(--accent-border);
}

.journey__step.is-passed .journey__num {
  background: var(--accent-soft);
  color: var(--accent);
}

.journey__step.is-passed .journey__icon {
  color: var(--accent);
}

.journey__step.is-selected .journey__medallion {
  border-color: var(--accent);
  box-shadow: 0 0 0 4px var(--accent-soft), var(--shadow-sm);
  transform: translateY(-1px);
}

.journey__step.is-selected .journey__num {
  background: var(--accent);
  color: #ffffff;
}

.journey__card {
  width: 100%;
  flex: 1;
  padding: 18px 18px 16px;
  border-radius: var(--radius-lg);
  background: var(--surface);
  border: 1px solid var(--line);
  box-shadow: var(--shadow-xs);
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition:
    border-color 220ms var(--ease),
    box-shadow 220ms var(--ease),
    background-color 220ms var(--ease);
}

.journey__step.is-selected .journey__card {
  border-color: var(--accent-border);
  box-shadow: var(--shadow-md);
}

@media (hover: hover) {
  .journey__step:hover .journey__card {
    border-color: var(--accent-border);
    box-shadow: var(--shadow-md);
  }
}

.journey__card h3 {
  font-size: 0.98rem;
  font-weight: 700;
  line-height: 1.3;
  color: var(--ink);
}

.journey__card p {
  font-size: 0.84rem;
  line-height: 1.55;
  color: var(--ink-2);
}

.journey__output {
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px dashed var(--line);
  font-family: var(--mono);
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--muted);
  transition: color 200ms var(--ease);
}

.journey__step.is-selected .journey__output {
  color: var(--accent);
}

@keyframes journeyStepRise {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 960px) {
  .journey__rail {
    display: none;
  }

  .journey__steps {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .journey__step {
    align-items: flex-start;
  }
}

@media (max-width: 600px) {
  .journey__steps {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .journey__rail-fill {
    transform: scaleX(var(--rail-scale, 1));
  }

  .journey__step {
    opacity: 1;
    transform: none;
    animation: none;
  }
}
</style>
