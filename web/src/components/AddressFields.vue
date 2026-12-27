<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, onMounted, watch } from 'vue';
import SlidingSelect from './SlidingSelect.vue';
import { useLocationCascade } from '../composables/useLocationCascade';
import { formatAddressByCountry } from '../utils/addressFormat';

const props = defineProps({
  modelValue: {
    type: Object,
    default: () => ({ country: '', region: '', city: '', district: '', postalCode: '', address: '' })
  },
  disabled: { type: Boolean, default: false },
  showPreview: { type: Boolean, default: true },
  addressPlaceholder: { type: String, default: 'Cadde, sokak, bina no…' }
});

const emit = defineEmits(['update:modelValue', 'schema-change']);

function patch(fields) {
  emit('update:modelValue', { ...(props.modelValue || {}), ...fields });
}

const {
  countrySelectOptions,
  regionSelectOptions,
  citySelectOptions,
  districtSelectOptions,
  locationSchema,
  getLastCascadeKey,
  buildCascadeKey,
  syncCascade,
  onCountryChange,
  onRegionChange,
  onCityChange,
  onDistrictChange,
  onRegionSearch,
  onCitySearch,
  onDistrictSearch
} = useLocationCascade({
  getLocation: () => props.modelValue || {},
  patchLocation: patch,
  onSchemaChange: (schema) => emit('schema-change', schema)
});

const formattedPreview = computed(() =>
  formatAddressByCountry(props.modelValue || {}, locationSchema.value.addressFormat)
);

function onPostalCodeInput(event) {
  const raw = event.target.value;
  const cleaned = props.modelValue?.country === 'Türkiye'
    ? raw.replace(/\D/g, '').slice(0, 5)
    : raw.slice(0, 20);
  patch({ postalCode: cleaned });
}

onMounted(() => {
  void syncCascade(props.modelValue || {});
});

watch(
  () => [props.modelValue?.country, props.modelValue?.region, props.modelValue?.city],
  ([country, region, city], [prevCountry, prevRegion, prevCity]) => {
    const nextKey = buildCascadeKey({ country, region, city });
    if (nextKey === getLastCascadeKey()) return;
    if (country !== prevCountry || region !== prevRegion || city !== prevCity) {
      void syncCascade({ country, region, city });
    }
  }
);

const { t } = useLocale();
</script>

<template>
  <div class="stack">
    <div class="field-grid">
      <div class="field">
        <span class="field__label">{{ t('ui.ulke_3yru') }}</span>
        <SlidingSelect
          :model-value="modelValue?.country || ''"
          :options="countrySelectOptions"
          :disabled="disabled"
          searchable
          clearable
          search-placeholder="Ülke ara…"
          :aria-label="t('ui.ulke_3yru')"
          :placeholder="t('ui.ulke_secin_ulhf')"
          @change="onCountryChange"
        />
      </div>

      <div v-if="!modelValue?.country || locationSchema.hasRegion" class="field">
        <span class="field__label">{{ locationSchema.regionLabel || 'Bölge' }}</span>
        <SlidingSelect
          :model-value="modelValue?.region || ''"
          :options="regionSelectOptions"
          :disabled="disabled"
          searchable
          clearable
          :search-placeholder="`${locationSchema.regionLabel || 'Bölge'} ara…`"
          :aria-label="locationSchema.regionLabel || 'Bölge'"
          :placeholder="`${locationSchema.regionLabel || 'Bölge'} seçin`"
          @search="onRegionSearch"
          @change="onRegionChange"
        />
      </div>

      <div class="field">
        <span class="field__label">{{ locationSchema.cityLabel || 'Şehir' }}</span>
        <SlidingSelect
          :model-value="modelValue?.city || ''"
          :options="citySelectOptions"
          :disabled="disabled"
          searchable
          clearable
          :search-placeholder="`${locationSchema.cityLabel || 'Şehir'} ara…`"
          :aria-label="locationSchema.cityLabel || 'Şehir'"
          :placeholder="`${locationSchema.cityLabel || 'Şehir'} seçin`"
          @search="onCitySearch"
          @change="onCityChange"
        />
      </div>

      <div v-if="!modelValue?.country || locationSchema.hasDistrict" class="field">
        <span class="field__label">{{ locationSchema.districtLabel || 'İlçe' }}</span>
        <SlidingSelect
          :model-value="modelValue?.district || ''"
          :options="districtSelectOptions"
          :disabled="disabled"
          searchable
          clearable
          :search-placeholder="`${locationSchema.districtLabel || 'İlçe'} ara…`"
          :aria-label="locationSchema.districtLabel || 'İlçe'"
          :placeholder="`${locationSchema.districtLabel || 'İlçe'} seçin`"
          @search="onDistrictSearch"
          @change="onDistrictChange"
        />
      </div>

      <label v-if="modelValue?.country" class="field">
        <span class="field__label">{{ locationSchema.postalLabel || 'Posta Kodu' }}</span>
        <input
          :value="modelValue?.postalCode || ''"
          :disabled="disabled"
          class="input"
          :inputmode="modelValue?.country === 'Türkiye' ? 'numeric' : 'text'"
          :maxlength="modelValue?.country === 'Türkiye' ? 5 : 20"
          :placeholder="locationSchema.postalPlaceholder || 'Posta kodu'"
          @input="onPostalCodeInput"
        />
      </label>
    </div>

    <label class="field">
      <span class="field__label">{{ t('ui.acik_adres_1t02') }}</span>
      <textarea
        :value="modelValue?.address || ''"
        :disabled="disabled"
        class="textarea"
        rows="2"
        maxlength="300"
        :placeholder="addressPlaceholder"
        @input="patch({ address: $event.target.value })"
      ></textarea>
    </label>

    <p v-if="showPreview && formattedPreview" class="address-preview">{{ formattedPreview }}</p>
  </div>
</template>

<style scoped>
.address-preview {
  margin: 0;
  font-size: 0.85rem;
  line-height: 1.45;
  color: var(--muted);
  word-break: break-word;
}
</style>
