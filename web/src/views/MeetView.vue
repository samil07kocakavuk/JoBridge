<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  createMeet,
  disconnectMeet,
  getMeetOauthUrl,
  getMeetStatus,
  listMeetInterviews
} from '../api';
import PageHeader from '../components/PageHeader.vue';

const route = useRoute();
const router = useRouter();

const loadingStatus = ref(false);
const connecting = ref(false);
const disconnecting = ref(false);
const creating = ref(false);

const status = ref({
  configured: false,
  connected: false,
  organizer: null
});

const createdMeeting = ref(null);
const pastInterviews = ref([]);

function toLocalDateTimeInputValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const h = pad(date.getHours());
  const min = pad(date.getMinutes());
  return `${y}-${m}-${d}T${h}:${min}`;
}

function defaultStartEnd() {
  const now = new Date();
  now.setSeconds(0, 0);
  const remainder = 15 - (now.getMinutes() % 15);
  const start = new Date(now.getTime() + (remainder + 15) * 60 * 1000);
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  return {
    startLocal: toLocalDateTimeInputValue(start),
    endLocal: toLocalDateTimeInputValue(end)
  };
}

const defaults = defaultStartEnd();

const form = reactive({
  title: 'JoBridge görüşmesi',
  description: 'İlk aşama Google Meet toplantı testi',
  startLocal: defaults.startLocal,
  endLocal: defaults.endLocal,
  attendeesRaw: ''
});

const statusBadgeText = computed(() => {
  if (!status.value.configured) return 'Yapılandırılmadı';
  if (!status.value.connected) return 'Bağlı değil';
  return 'Bağlı';
});

const statusBadgeClass = computed(() => {
  if (!status.value.configured) return 'pill pill--warning';
  if (!status.value.connected) return 'pill pill--muted';
  return 'pill pill--success';
});

function toIstanbulIso(localValue) {
  if (!localValue) return '';
  // datetime-local gives YYYY-MM-DDTHH:mm; attach +03:00 for Europe/Istanbul
  const withSeconds = localValue.length === 16 ? `${localValue}:00` : localValue;
  return `${withSeconds}+03:00`;
}

function parseAttendees(raw) {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatDateTime(isoString) {
  if (!isoString) return '—';
  try {
    return new Date(isoString).toLocaleString('tr-TR', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  } catch {
    return isoString;
  }
}

async function loadStatus() {
  loadingStatus.value = true;
  try {
    const [st, list] = await Promise.all([
      getMeetStatus(),
      listMeetInterviews().catch(() => [])
    ]);
    status.value = st;
    pastInterviews.value = list;
  } catch (error) {
    ElMessage.error(error.message || 'Google Meet durumu alınamadı');
  } finally {
    loadingStatus.value = false;
  }
}

async function handleConnect() {
  connecting.value = true;
  try {
    const { url } = await getMeetOauthUrl(window.location.origin);
    window.location.href = url;
  } catch (error) {
    ElMessage.error(error.message || 'OAuth bağlantısı başlatılamadı');
    connecting.value = false;
  }
}

async function handleDisconnect() {
  disconnecting.value = true;
  try {
    await disconnectMeet();
    status.value = {
      ...status.value,
      connected: false,
      organizer: null
    };
    ElMessage.success('Google hesabı bağlantısı kaldırıldı');
  } catch (error) {
    ElMessage.error(error.message || 'Bağlantı kaldırılamadı');
  } finally {
    disconnecting.value = false;
  }
}

async function handleSubmit() {
  if (!status.value.configured) {
    ElMessage.warning('Önce .env içinde Google OAuth bilgilerini yapılandırın');
    return;
  }
  if (!status.value.connected) {
    ElMessage.warning('Toplantı oluşturmadan önce Google hesabınızı bağlayın');
    return;
  }

  const startAt = toIstanbulIso(form.startLocal);
  const endAt = toIstanbulIso(form.endLocal);
  const attendees = parseAttendees(form.attendeesRaw);

  creating.value = true;
  try {
    const result = await createMeet({
      title: form.title,
      description: form.description,
      startAt,
      endAt,
      attendees
    });
    createdMeeting.value = result;
    pastInterviews.value = [result, ...pastInterviews.value.filter((i) => i.id !== result.id)];
    ElMessage.success('Google Meet toplantısı oluşturuldu');
  } catch (error) {
    ElMessage.error(error.message || 'Toplantı oluşturulamadı');
  } finally {
    creating.value = false;
  }
}

async function copyMeetLink() {
  if (!createdMeeting.value?.meetLink) return;
  try {
    await navigator.clipboard.writeText(createdMeeting.value.meetLink);
    ElMessage.success('Meet bağlantısı kopyalandı');
  } catch {
    ElMessage.info(createdMeeting.value.meetLink);
  }
}

onMounted(async () => {
  await loadStatus();
  if (route.query.connected === '1') {
    ElMessage.success('Google hesabı başarıyla bağlandı');
    router.replace({ name: 'meet' });
  }
});
</script>

<template>
  <div class="page page--form">
    <PageHeader
      eyebrow="İşveren masası / Kendi Google Meet hesabın"
      title="İşveren Google Meet bağlantısı"
      lead="Her işveren kendi Google hesabını yalnızca kendi işveren profiline bağlar. Açtığınız mülakatlarda toplantı sahibi (organizer) doğrudan siz olursunuz; CV hazırlayıp başvuran adaylar sizin Google Meet odanıza katılımcı olarak katılır."
    >
      <template #actions>
        <button type="button" class="btn btn--ghost" :disabled="loadingStatus" @click="loadStatus">
          Durumu yenile
        </button>
      </template>
    </PageHeader>

    <div v-if="loadingStatus" class="stack-sm" style="margin-bottom: 18px">
      <div class="skeleton skeleton--line" style="width: 100%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <div v-else class="split">
      <div class="stack-lg">
        <section class="panel">
          <div class="panel__head">
            <h2 class="panel__title">01 / Google hesabı bağlantısı</h2>
            <span :class="statusBadgeClass">{{ statusBadgeText }}</span>
          </div>

          <div class="panel__body stack">
            <template v-if="!status.configured">
              <p class="muted">
                Sunucuda Google OAuth ortam değişkenleri henüz tanımlı değil.
                <code>.env</code> dosyasına <code>GOOGLE_CLIENT_ID</code>,
                <code>GOOGLE_CLIENT_SECRET</code> ve
                <code>GOOGLE_REDIRECT_URI=http://localhost:3100/auth/google/callback</code>
                değerlerini ekleyip API'yi yeniden başlatın.
              </p>
            </template>

            <template v-else-if="!status.connected">
              <p>
                Bu işveren profiline henüz bir Google hesabı bağlanmadı. Kendi Google hesabınızı
                bağladığınızda oluşturacağınız tüm mülakatların Meet sahibi (organizer) siz
                olursunuz ve başvuran adaylar sizin Meet'inize katılır.
              </p>
              <div>
                <button
                  type="button"
                  class="btn btn--primary"
                  :disabled="connecting"
                  @click="handleConnect"
                >
                  {{ connecting ? 'Yönlendiriliyor…' : 'Kendi Google hesabımı bağla' }}
                  <span class="arrow">→</span>
                </button>
              </div>
            </template>

            <template v-else>
              <p>
                <strong>Bu işveren hesabına bağlı Google:</strong>
                <span class="mono">{{ status.organizer || 'Google hesabı aktif' }}</span>
              </p>
              <p class="muted small">
                Bu bağlantı yalnızca sizin işveren oturumunuza aittir. Adaylara mülakat
                planladığınızda toplantı sizin Google Meet odanızda açılır ve adaylar katılımcı
                olarak davet edilir.
              </p>
              <div style="display: flex; gap: 10px; flex-wrap: wrap">
                <button
                  type="button"
                  class="btn btn--ghost btn--sm"
                  :disabled="connecting"
                  @click="handleConnect"
                >
                  Farklı hesap bağla
                </button>
                <button
                  type="button"
                  class="btn btn--danger btn--sm"
                  :disabled="disconnecting"
                  @click="handleDisconnect"
                >
                  {{ disconnecting ? 'Kaldırılıyor…' : 'Bağlantıyı kaldır' }}
                </button>
              </div>
            </template>
          </div>
        </section>

        <form @submit.prevent="handleSubmit">
          <section class="panel" style="margin-bottom: 18px">
            <div class="panel__head">
              <h2 class="panel__title">02 / Toplantı bilgileri</h2>
              <span class="mono small muted">Europe/Istanbul (+03:00)</span>
            </div>

            <div class="panel__body stack">
              <label class="field">
                <span class="field__label">Başlık</span>
                <input
                  v-model="form.title"
                  class="input"
                  maxlength="200"
                  placeholder="JoBridge görüşmesi"
                  required
                />
              </label>

              <div class="field-grid">
                <label class="field">
                  <span class="field__label">Başlangıç</span>
                  <input v-model="form.startLocal" type="datetime-local" class="input" required />
                </label>

                <label class="field">
                  <span class="field__label">Bitiş</span>
                  <input v-model="form.endLocal" type="datetime-local" class="input" required />
                </label>
              </div>

              <label class="field">
                <span class="field__label">Katılımcı e-postaları (virgülle ayırın)</span>
                <input
                  v-model="form.attendeesRaw"
                  class="input"
                  placeholder="aday@example.com, ekip@example.com"
                />
                <span class="form-note">
                  Boş bırakılabilir; en fazla 20 e-posta. Organizer e-postası otomatik hariç tutulur.
                </span>
              </label>

              <label class="field">
                <span class="field__label">Açıklama (opsiyonel)</span>
                <textarea
                  v-model="form.description"
                  class="textarea"
                  rows="3"
                  maxlength="2000"
                  placeholder="Görüşme gündemi veya kısa not"
                ></textarea>
              </label>
            </div>
          </section>

          <div class="form-actions">
            <button
              type="submit"
              class="btn btn--accent"
              :disabled="creating || !status.configured || !status.connected"
            >
              {{ creating ? 'Oluşturuluyor…' : 'Toplantı oluştur' }}
              <span class="arrow">→</span>
            </button>
          </div>
        </form>

        <section v-if="createdMeeting" class="panel">
          <div class="panel__head">
            <h2 class="panel__title">03 / Oluşturulan toplantı</h2>
            <span class="pill pill--success">Hazır</span>
          </div>

          <div class="panel__body stack">
            <div>
              <p class="eyebrow eyebrow--plain">Google Meet bağlantısı</p>
              <p class="mono" style="margin-top: 6px; word-break: break-all">
                <a
                  :href="createdMeeting.meetLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-link"
                >
                  {{ createdMeeting.meetLink }}
                </a>
              </p>
            </div>

            <div style="display: flex; flex-wrap: wrap; gap: 10px">
              <a
                :href="createdMeeting.meetLink"
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn--primary"
              >
                Toplantıya katıl <span class="arrow">→</span>
              </a>

              <a
                v-if="createdMeeting.htmlLink"
                :href="createdMeeting.htmlLink"
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn--ghost"
              >
                Takvimi aç <span class="arrow">→</span>
              </a>

              <button type="button" class="btn btn--ghost" @click="copyMeetLink">
                Linki kopyala
              </button>
            </div>

            <dl class="meta-list">
              <div class="meta-list__row">
                <dt>Organizer</dt>
                <dd class="mono">{{ createdMeeting.organizer || '—' }}</dd>
              </div>
              <div class="meta-list__row">
                <dt>Başlangıç</dt>
                <dd>{{ formatDateTime(createdMeeting.startAt) }}</dd>
              </div>
              <div class="meta-list__row">
                <dt>Bitiş</dt>
                <dd>{{ formatDateTime(createdMeeting.endAt) }}</dd>
              </div>
              <div class="meta-list__row">
                <dt>Katılımcılar</dt>
                <dd class="mono">
                  {{
                    createdMeeting.attendees?.length
                      ? createdMeeting.attendees.join(', ')
                      : 'Davetli eklenmedi'
                  }}
                </dd>
              </div>
              <div class="meta-list__row">
                <dt>Event ID</dt>
                <dd class="mono">{{ createdMeeting.eventId }}</dd>
              </div>
            </dl>
          </div>
        </section>
      </div>

      <aside class="rail">
        <div class="rail-card rail-card--dark">
          <p class="rail-card__label">Google Meet servisi</p>
          <h3>Takvim + Mülakat hattı.</h3>
          <p class="muted small" style="margin-top: 8px">
            Google Calendar API + <code>conferenceData</code> üzerinden oluşturulan toplantılar
            MySQL <code>interviews</code> tablosuna kaydedilir; hem buradan bağımsız toplantı
            açabilir hem de <strong>Başvuranlar</strong> ekranından adaya doğrudan Meet mülakatı
            planlayabilirsiniz.
          </p>
          <dl class="meta-list" style="margin-top: 14px">
            <div class="meta-list__row">
              <dt>OAuth</dt>
              <dd>{{ status.configured ? 'Hazır' : 'Eksik' }}</dd>
            </div>
            <div class="meta-list__row">
              <dt>Hesap</dt>
              <dd>{{ status.connected ? 'Bağlı' : 'Yok' }}</dd>
            </div>
            <div class="meta-list__row">
              <dt>Kayıtlı Meet</dt>
              <dd>{{ pastInterviews.length }}</dd>
            </div>
            <div class="meta-list__row">
              <dt>Callback</dt>
              <dd class="mono">localhost:3100</dd>
            </div>
          </dl>
        </div>

        <div v-if="pastInterviews.length" class="rail-card">
          <p class="rail-card__label">Son oluşturulan toplantılar</p>
          <div class="stack-sm" style="margin-top: 10px">
            <div
              v-for="item in pastInterviews.slice(0, 5)"
              :key="item.id"
              style="padding-bottom: 10px; border-bottom: 1px solid var(--line)"
            >
              <p style="font-weight: 500; font-size: 13px">{{ item.title }}</p>
              <p class="mono small muted">{{ formatDateTime(item.startAt) }}</p>
              <a
                :href="item.meetLink"
                target="_blank"
                rel="noopener noreferrer"
                class="text-link small mono"
              >
                Meet'e katıl →
              </a>
            </div>
          </div>
        </div>

        <div class="rail-card">
          <p class="rail-card__label">Kurulum kontrolü</p>
          <p class="muted small">
            Google Cloud Console'da <strong>Google Calendar API</strong> etkin olmalı ve OAuth Web
            Client Redirect URI alanı
            <code>http://localhost:3100/auth/google/callback</code> olarak tanımlanmalıdır.
          </p>
        </div>
      </aside>
    </div>
  </div>
</template>
