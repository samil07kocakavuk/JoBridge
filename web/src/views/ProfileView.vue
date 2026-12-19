<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { deleteAccount, getProfile, updateProfile, uploadProfilePhoto } from '../api';
import PageHeader from '../components/PageHeader.vue';
import { useAuthStore } from '../stores/auth';
import EmailVerificationCard from '../components/EmailVerificationCard.vue';

const router = useRouter();
const auth = useAuthStore();
const loading = ref(true);
const saving = ref(false);
const profile = ref(null);
const photoInput = ref(null);
const photoUploading = ref(false);

const form = reactive({
  headline: '',
  summary: '',
  city: '',
  linkedinUrl: '',
  githubUrl: '',
  portfolioUrl: ''
});

const completeness = computed(() => profile.value?.completeness ?? 0);

function fillForm(data) {
  form.headline = data.headline ?? '';
  form.summary = data.summary ?? '';
  form.city = data.city ?? '';
  form.linkedinUrl = data.linkedinUrl ?? '';
  form.githubUrl = data.githubUrl ?? '';
  form.portfolioUrl = data.portfolioUrl ?? '';
}

async function load() {
  if (!auth.isAuthenticated) return;
  loading.value = true;
  try {
    profile.value = await getProfile();
    fillForm(profile.value);
  } catch (error) {
    ElMessage.error(error.message);
    router.push({ name: 'home' });
  } finally {
    loading.value = false;
  }
}

async function uploadPhoto(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    ElMessage.error('JPG, PNG veya WEBP yükle');
    event.target.value = '';
    return;
  }
  photoUploading.value = true;
  try {
    profile.value = await uploadProfilePhoto(file);
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: profile.value }));
    ElMessage.success('Profil fotoğrafı güncellendi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    photoUploading.value = false;
    event.target.value = '';
  }
}

async function removeAccount() {
  try {
    const { value } = await ElMessageBox.prompt(
      'Hesabını ve tüm CV/başvuru kayıtlarını kalıcı olarak silmek için şifreni gir.',
      'Profili sil',
      {
        inputType: 'password',
        confirmButtonText: 'Kalıcı olarak sil',
        cancelButtonText: 'Vazgeç',
        type: 'warning'
      }
    );
    await deleteAccount(value);
    auth.logout();
    ElMessage.success('Hesap silindi');
    router.push({ name: 'login' });
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(error.message);
  }
}

async function save() {
  saving.value = true;
  try {
    profile.value = await updateProfile({
      headline: form.headline,
      summary: form.summary,
      city: form.city,
      linkedinUrl: form.linkedinUrl,
      githubUrl: form.githubUrl,
      portfolioUrl: form.portfolioUrl
    });
    fillForm(profile.value);
    ElMessage.success('Profil güncellendi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="page page--form">
    <PageHeader
      title="Profil"
      lead="CV'lerinin üstünde duran ortak kimlik. Başlık, özet, şehir ve bağlantılar burada."
    >
      <template #actions>
        <router-link to="/research/profile" class="btn btn--ghost">Akademik geçmiş</router-link>
        <router-link to="/cvs" class="btn btn--ghost">CV'lerim</router-link>
        <button type="submit" form="profile-form" class="btn btn--accent" :disabled="saving">
          {{ saving ? 'Kaydediliyor…' : 'Profili kaydet' }}
        </button>
      </template>
    </PageHeader>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 100%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <div v-else class="split">
      <form id="profile-form" class="stack" @submit.prevent="save">
        <section class="panel">
          <div class="panel__head">
            <h2 class="panel__title">Kimlik</h2>
            <span class="mono small muted">01 / görünür bilgi</span>
          </div>
          <div class="panel__body stack">
            <div class="profile-photo-row">
              <img v-if="profile?.photoUrl" :src="profile.photoUrl" alt="Profil fotoğrafı" class="profile-avatar" />
              <div v-else class="profile-avatar profile-avatar--empty">{{ (profile?.name || 'A').slice(0, 1) }}</div>
              <div>
                <input ref="photoInput" type="file" accept="image/jpeg,image/png,image/webp" hidden @change="uploadPhoto" />
                <button type="button" class="btn btn--sm" :disabled="photoUploading" @click="photoInput?.click()">
                  {{ photoUploading ? 'Yükleniyor…' : 'Profil fotoğrafı yükle' }}
                </button>
                <p class="form-note">JPG/PNG/WEBP · maksimum 3 MB. İşverenler başvurularda ve mesajlarda görür.</p>
              </div>
            </div>

            <dl class="meta-list">
              <div class="meta-list__row"><dt>Ad</dt><dd>{{ profile?.name || '—' }}</dd></div>
              <div class="meta-list__row"><dt>E-posta</dt><dd>{{ profile?.email || '—' }}</dd></div>
            </dl>

            <div class="field-grid">
              <label class="field">
                <span class="field__label">Başlık</span>
                <input
                  v-model="form.headline"
                  class="input"
                  placeholder="Örn. Node.js Backend Developer"
                />
              </label>
              <label class="field">
                <span class="field__label">Şehir</span>
                <input v-model="form.city" class="input" placeholder="İstanbul" />
              </label>
            </div>
          </div>
        </section>

        <EmailVerificationCard />

        <section class="panel">
          <div class="panel__head">
            <h2 class="panel__title">Özet</h2>
            <span class="mono small muted">02 / anlatı</span>
          </div>
          <div class="panel__body">
            <label class="field">
              <span class="field__label">Kısa profesyonel özet</span>
              <textarea
                v-model="form.summary"
                class="textarea"
                rows="6"
                placeholder="Ne yapıyorsun, hangi teknolojilerde güçlüsün, ne arıyorsun?"
              ></textarea>
              <p class="form-note">CV'lerinden bağımsız; aday profilin ve işveren özetinde kullanılabilir.</p>
            </label>
          </div>
        </section>

        <section class="panel">
          <div class="panel__head">
            <h2 class="panel__title">Bağlantılar</h2>
            <span class="mono small muted">03 / kanıt</span>
          </div>
          <div class="panel__body stack">
            <label class="field">
              <span class="field__label">GitHub</span>
              <input v-model="form.githubUrl" class="input" type="url" placeholder="https://github.com/..." />
            </label>
            <label class="field">
              <span class="field__label">LinkedIn</span>
              <input v-model="form.linkedinUrl" class="input" type="url" placeholder="https://linkedin.com/in/..." />
            </label>
            <label class="field">
              <span class="field__label">Portfolyo</span>
              <input v-model="form.portfolioUrl" class="input" type="url" placeholder="https://..." />
            </label>
          </div>
        </section>

        <div class="form-actions">
          <button type="button" class="btn btn--ghost" @click="router.push({ name: 'home' })">İptal</button>
          <button type="button" class="btn btn--danger" @click="removeAccount">Profili sil</button>
          <button type="submit" class="btn btn--accent" :disabled="saving">
            {{ saving ? 'Kaydediliyor…' : 'Profili kaydet' }}
          </button>
        </div>
      </form>

      <aside class="rail">
        <div class="rail-card rail-card--dark">
          <p class="rail-card__label">Profil doluluğu</p>
          <div class="profile-score">
            <strong>{{ completeness }}</strong>
            <span>%</span>
          </div>
          <p class="muted small" style="margin-top: 12px">
            Başlık, özet, şehir ve üç bağlantı alanı doldukça artar.
          </p>
          <div class="profile-meter" aria-hidden="true">
            <span
              v-for="index in 6"
              :key="index"
              :class="{ 'is-on': completeness >= Math.round((index / 6) * 100) }"
            ></span>
          </div>
        </div>

        <div class="rail-card">
          <p class="rail-card__label">Masa notu</p>
          <p class="small muted">
            Profil, CV'lerinin yerine geçmez. Başvurularda CV ve uyum skoru kullanılır;
            profil işverenin ilk bakışta gördüğü özeti tamamlar.
          </p>
          <router-link to="/cvs" class="text-link small" style="display: inline-block; margin-top: 14px">
            CV'lerime git <span class="arrow">→</span>
          </router-link>
        </div>
      </aside>
    </div>
  </div>
</template>
