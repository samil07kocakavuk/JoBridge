<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import {
  listLocationCities,
  listLocationCountries,
  listLocationDistricts,
  listLocationRegions
} from '../api';
import { createDefaultLocationSchema, formatAddressByCountry } from '../utils/addressFormat';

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

const countryOptions = ref([]);
const regionOptions = ref([]);
const cityOptions = ref([]);
const districtOptions = ref([]);
const locationSchema = ref(createDefaultLocationSchema());

const countrySelectOptions = computed(() => countryOptions.value.map((v) => ({ value: v, label: v })));
const regionSelectOptions = computed(() => regionOptions.value.map((v) => ({ value: v, label: v })));
const citySelectOptions = computed(() => cityOptions.value.map((v) => ({ value: v, label: v })));
const districtSelectOptions = computed(() => districtOptions.value.map((v) => ({ value: v, label: v })));

const formattedPreview = computed(() =>
  formatAddressByCountry(props.modelValue || {}, locationSchema.value.addressFormat)
);

function patch(fields) {
  emit('update:modelValue', { ...(props.modelValue || {}), ...fields });
}

async function loadCountries() {
  if (countryOptions.value.length) return;
  try {
    const res = await listLocationCountries();
    countryOptions.value = res?.countries || [];
  } catch {
    countryOptions.value = [];
  }
}

async function syncCascade({ country, region, city }) {
  await loadCountries();
  const regRes = country
    ? await listLocationRegions(country).catch(() => ({ regions: [], schema: null }))
    : { regions: [], schema: createDefaultLocationSchema() };
  if (regRes?.schema) {
    locationSchema.value = regRes.schema;
    emit('schema-change', regRes.schema);
  }
  regionOptions.value = regRes?.regions || [];

  const canFetchCities = country && (!locationSchema.value.hasRegion || region);
  const canFetchDistricts = country && locationSchema.value.hasDistrict && city;

  const [cityRes, distRes] = await Promise.all([
    canFetchCities ? listLocationCities(country, region || '').catch(() => ({ cities: [] })) : Promise.resolve({ cities: [] }),
    canFetchDistricts ? listLocationDistricts(country, city).catch(() => ({ districts: [] })) : Promise.resolve({ districts: [] })
  ]);

  cityOptions.value = cityRes?.cities || [];
  districtOptions.value = distRes?.districts || [];
}

async function onCountryChange(val) {
  const nextCountry = val || '';
  patch({ country: nextCountry, region: '', city: '', district: '', postalCode: '' });
  regionOptions.value = [];
  cityOptions.value = [];
  districtOptions.value = [];
  if (!nextCountry) {
    locationSchema.value = createDefaultLocationSchema();
    emit('schema-change', locationSchema.value);
    return;
  }
  const res = await listLocationRegions(nextCountry).catch(() => ({ regions: [], schema: null }));
  regionOptions.value = res?.regions || [];
  if (res?.schema) {
    locationSchema.value = res.schema;
    emit('schema-change', res.schema);
  }
  if (!locationSchema.value.hasRegion) {
    const cityRes = await listLocationCities(nextCountry, '').catch(() => ({ cities: [] }));
    cityOptions.value = cityRes?.cities || [];
  }
}

async function onRegionChange(val) {
  const nextRegion = val || '';
  patch({ region: nextRegion, city: '', district: '' });
  cityOptions.value = [];
  districtOptions.value = [];
  if (!nextRegion || !props.modelValue?.country) return;
  const res = await listLocationCities(props.modelValue.country, nextRegion).catch(() => ({ cities: [] }));
  cityOptions.value = res?.cities || [];
}

async function onCityChange(val) {
  const nextCity = val || '';
  patch({ city: nextCity, district: '' });
  districtOptions.value = [];
  if (!nextCity || !props.modelValue?.country || !locationSchema.value.hasDistrict) return;
  const res = await listLocationDistricts(props.modelValue.country, nextCity).catch(() => ({ districts: [] }));
  districtOptions.value = res?.districts || [];
}

function onDistrictChange(val) {
  patch({ district: val || '' });
}

function onPostalCodeInput(event) {
  const raw = event.target.value;
  const cleaned = props.modelValue?.country === 'Türkiye'
    ? raw.replace(/\D/g, '').slice(0, 5)
    : raw.slice(0, 20);
  patch({ postalCode: cleaned });
}

onMounted(() => {
  syncCascade(props.modelValue || {});
});

watch(
  () => [props.modelValue?.country, props.modelValue?.region, props.modelValue?.city],
  ([country, region, city], [prevCountry, prevRegion, prevCity]) => {
    if (country !== prevCountry || region !== prevRegion || city !== prevCity) {
      syncCascade({ country, region, city });
    }
  }
);
</script>

<template>
  <div class="stack">
    <div class="field-grid">
      <div class="field">
        <span class="field__label">Ülke</span>
        <el-select-v2
          :model-value="modelValue?.country || ''"
          :options="countrySelectOptions"
          :disabled="disabled"
          filterable
          clearable
          placeholder="Ülke seçin"
          no-match-text="Sonuç bulunamadı"
          style="width: 100%"
          @change="onCountryChange"
        />
      </div>

      <div v-if="!modelValue?.country || locationSchema.hasRegion" class="field">
        <span class="field__label">{{ locationSchema.regionLabel || 'Bölge' }}</span>
        <el-select-v2
          :model-value="modelValue?.region || ''"
          :options="regionSelectOptions"
          :disabled="disabled || !modelValue?.country"
          filterable
          clearable
          :placeholder="modelValue?.country ? `${locationSchema.regionLabel || 'Bölge'} seçin` : 'Önce ülke seçin'"
          no-match-text="Sonuç bulunamadı"
          style="width: 100%"
          @change="onRegionChange"
        />
      </div>

      <div class="field">
        <span class="field__label">{{ locationSchema.cityLabel || 'Şehir' }}</span>
        <el-select-v2
          :model-value="modelValue?.city || ''"
          :options="citySelectOptions"
          :disabled="disabled || !modelValue?.country || (locationSchema.hasRegion && !modelValue?.region)"
          filterable
          clearable
          :placeholder="!modelValue?.country ? 'Önce ülke seçin' : locationSchema.hasRegion && !modelValue?.region ? `Önce ${(locationSchema.regionLabel || 'bölge').toLowerCase()} seçin` : `${locationSchema.cityLabel || 'Şehir'} seçin`"
          no-match-text="Sonuç bulunamadı"
          style="width: 100%"
          @change="onCityChange"
        />
      </div>

      <div v-if="locationSchema.hasDistrict" class="field">
        <span class="field__label">{{ locationSchema.districtLabel || 'İlçe' }}</span>
        <el-select-v2
          :model-value="modelValue?.district || ''"
          :options="districtSelectOptions"
          :disabled="disabled || !modelValue?.city"
          filterable
          clearable
          :placeholder="modelValue?.city ? `${locationSchema.districtLabel || 'İlçe'} seçin` : `Önce ${(locationSchema.cityLabel || 'il').toLowerCase()} seçin`"
          no-match-text="Sonuç bulunamadı"
          style="width: 100%"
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
      <span class="field__label">Açık Adres</span>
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
