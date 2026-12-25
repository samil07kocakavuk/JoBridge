import { computed, onBeforeUnmount, ref } from 'vue';
import {
  listLocationCities,
  listLocationCountries,
  listLocationDistricts,
  listLocationRegions,
  resolveLocation
} from '../api';
import { createDefaultLocationSchema } from '../utils/addressFormat';

let cachedCountries = [];
let countriesPromise = null;

/**
 * Shared cascading & reverse-resolving location state for Candidate and Employer address forms.
 */
export function useLocationCascade({ getLocation, patchLocation, onSchemaChange } = {}) {
  const countryOptions = ref([...cachedCountries]);
  const regionOptions = ref([]);
  const cityOptions = ref([]);
  const districtOptions = ref([]);
  const locationSchema = ref(createDefaultLocationSchema());

  const countrySelectOptions = computed(() => countryOptions.value.map((v) => ({ value: v, label: v })));
  const regionSelectOptions = computed(() => regionOptions.value.map((v) => ({ value: v, label: v })));
  const citySelectOptions = computed(() => cityOptions.value.map((v) => ({ value: v, label: v })));
  const districtSelectOptions = computed(() => districtOptions.value.map((v) => ({ value: v, label: v })));

  let cascadeSeq = 0;
  let lastCascadeKey = '';
  let searchTimer = null;

  function buildCascadeKey({ country, region, city }) {
    return `${country || ''}|${region || ''}|${city || ''}`;
  }

  function applySchema(schema) {
    if (!schema) return;
    locationSchema.value = schema;
    onSchemaChange?.(schema);
  }

  async function loadCountries() {
    if (cachedCountries.length) {
      countryOptions.value = [...cachedCountries];
      return cachedCountries;
    }
    if (!countriesPromise) {
      countriesPromise = listLocationCountries()
        .then((res) => {
          cachedCountries = res?.countries || [];
          countryOptions.value = [...cachedCountries];
          return cachedCountries;
        })
        .catch(() => {
          countryOptions.value = [];
          return [];
        })
        .finally(() => {
          countriesPromise = null;
        });
    }
    return countriesPromise;
  }

  async function syncCascade(raw = getLocation?.() || {}) {
    const country = raw.country || '';
    const region = raw.region || '';
    const city = raw.city || '';
    const seq = ++cascadeSeq;
    lastCascadeKey = buildCascadeKey({ country, region, city });

    await loadCountries();
    if (seq !== cascadeSeq) return;

    const regRes = await listLocationRegions(country).catch(() => ({ regions: [], schema: null }));
    if (seq !== cascadeSeq) return;

    if (regRes?.schema) {
      applySchema(regRes.schema);
    } else if (!country) {
      applySchema(createDefaultLocationSchema());
    }
    regionOptions.value = regRes?.regions || [];

    const canFetchDistricts = Boolean(city || !country || country === 'Türkiye');
    const [cityRes, distRes] = await Promise.all([
      listLocationCities(country, region || '').catch(() => ({ cities: [] })),
      canFetchDistricts ? listLocationDistricts(country, city || '').catch(() => ({ districts: [] })) : Promise.resolve({ districts: [] })
    ]);
    if (seq !== cascadeSeq) return;

    cityOptions.value = cityRes?.cities || [];
    districtOptions.value = distRes?.districts || [];

    const current = getLocation?.() || {};
    const staleUpdates = {};
    if (
      country &&
      locationSchema.value.hasRegion &&
      region &&
      city &&
      cityOptions.value.length > 0 &&
      !cityOptions.value.includes(city)
    ) {
      const healed = await resolveLocation({ country, city }).catch(() => null);
      if (seq !== cascadeSeq) return;
      if (healed?.region) {
        staleUpdates.region = healed.region;
        const healedCities = await listLocationCities(country, healed.region).catch(() => null);
        if (seq !== cascadeSeq) return;
        if (healedCities?.cities) cityOptions.value = healedCities.cities;
      } else {
        staleUpdates.region = '';
        staleUpdates.district = '';
        districtOptions.value = [];
      }
    } else if (
      current.district &&
      city &&
      districtOptions.value.length > 0 &&
      !districtOptions.value.includes(current.district)
    ) {
      staleUpdates.district = '';
    }

    if (Object.keys(staleUpdates).length > 0) {
      lastCascadeKey = buildCascadeKey({
        country,
        region: staleUpdates.region !== undefined ? staleUpdates.region : region,
        city
      });
      patchLocation?.(staleUpdates);
    }
  }

  async function onCountryChange(val) {
    const nextCountry = val || '';
    const seq = ++cascadeSeq;
    lastCascadeKey = buildCascadeKey({ country: nextCountry, region: '', city: '' });
    patchLocation?.({ country: nextCountry, region: '', city: '', district: '', postalCode: '' });

    const regRes = await listLocationRegions(nextCountry).catch(() => ({ regions: [], schema: null }));
    if (seq !== cascadeSeq) return;

    regionOptions.value = regRes?.regions || [];
    if (regRes?.schema) {
      applySchema(regRes.schema);
    } else if (!nextCountry) {
      applySchema(createDefaultLocationSchema());
    }

    const [cityRes, distRes] = await Promise.all([
      listLocationCities(nextCountry, '').catch(() => ({ cities: [] })),
      !nextCountry || nextCountry === 'Türkiye'
        ? listLocationDistricts(nextCountry, '').catch(() => ({ districts: [] }))
        : Promise.resolve({ districts: [] })
    ]);
    if (seq !== cascadeSeq) return;
    cityOptions.value = cityRes?.cities || [];
    districtOptions.value = distRes?.districts || [];
  }

  async function onRegionChange(val) {
    const nextRegion = val || '';
    const current = getLocation?.() || {};
    let country = current.country || '';
    const seq = ++cascadeSeq;

    let updates = { region: nextRegion, city: '', district: '' };
    if (nextRegion && !country) {
      const resolved = await resolveLocation({ region: nextRegion }).catch(() => null);
      if (seq !== cascadeSeq) return;
      if (resolved?.country) {
        country = resolved.country;
        updates = { country: resolved.country, region: resolved.region || nextRegion, city: '', district: '' };
        if (resolved.schema) applySchema(resolved.schema);
        const regRes = await listLocationRegions(country).catch(() => null);
        if (seq !== cascadeSeq) return;
        if (regRes?.regions) regionOptions.value = regRes.regions;
      }
    }

    lastCascadeKey = buildCascadeKey({ country, region: updates.region, city: '' });
    patchLocation?.(updates);
    districtOptions.value = [];

    const [cityRes, distRes] = await Promise.all([
      listLocationCities(country, updates.region).catch(() => ({ cities: [] })),
      !country || country === 'Türkiye'
        ? listLocationDistricts(country, '').catch(() => ({ districts: [] }))
        : Promise.resolve({ districts: [] })
    ]);
    if (seq !== cascadeSeq) return;
    cityOptions.value = cityRes?.cities || [];
    districtOptions.value = distRes?.districts || [];
  }

  async function onCityChange(val) {
    const nextCity = val || '';
    const current = getLocation?.() || {};
    let country = current.country || '';
    let region = current.region || '';
    const seq = ++cascadeSeq;

    let updates = { city: nextCity, district: '' };
    if (nextCity && (!country || !region)) {
      const resolved = await resolveLocation({ country, region, city: nextCity }).catch(() => null);
      if (seq !== cascadeSeq) return;
      if (resolved) {
        country = resolved.country || country;
        region = resolved.region || region;
        updates = {
          ...(country ? { country } : {}),
          ...(region ? { region } : {}),
          city: resolved.city || nextCity,
          district: ''
        };
        if (resolved.schema) applySchema(resolved.schema);
      }
    }

    lastCascadeKey = buildCascadeKey({ country, region, city: updates.city });
    patchLocation?.(updates);

    const [regRes, cityRes, distRes] = await Promise.all([
      country ? listLocationRegions(country).catch(() => null) : Promise.resolve(null),
      country && region ? listLocationCities(country, region).catch(() => null) : Promise.resolve(null),
      updates.city && (!country || locationSchema.value.hasDistrict)
        ? listLocationDistricts(country, updates.city).catch(() => ({ districts: [] }))
        : Promise.resolve({ districts: [] })
    ]);
    if (seq !== cascadeSeq) return;
    if (regRes?.regions) regionOptions.value = regRes.regions;
    if (cityRes?.cities) cityOptions.value = cityRes.cities;
    districtOptions.value = distRes?.districts || [];
  }

  async function onDistrictChange(val) {
    const nextDistrict = val || '';
    const current = getLocation?.() || {};
    let country = current.country || '';
    let region = current.region || '';
    let city = current.city || '';
    const seq = ++cascadeSeq;

    let updates = { district: nextDistrict };
    if (nextDistrict && (!country || !region || !city)) {
      const resolved = await resolveLocation({ country, region, city, district: nextDistrict }).catch(() => null);
      if (seq !== cascadeSeq) return;
      if (resolved) {
        country = resolved.country || country;
        region = resolved.region || region;
        city = resolved.city || city;
        updates = {
          ...(country ? { country } : {}),
          ...(region ? { region } : {}),
          ...(city ? { city } : {}),
          district: resolved.district || nextDistrict
        };
        if (resolved.schema) applySchema(resolved.schema);
      }
    }

    lastCascadeKey = buildCascadeKey({ country, region, city });
    patchLocation?.(updates);

    if (country && city) {
      const [regRes, cityRes, distRes] = await Promise.all([
        listLocationRegions(country).catch(() => null),
        listLocationCities(country, region).catch(() => null),
        listLocationDistricts(country, city).catch(() => null)
      ]);
      if (seq !== cascadeSeq) return;
      if (regRes?.regions) regionOptions.value = regRes.regions;
      if (cityRes?.cities) cityOptions.value = cityRes.cities;
      if (distRes?.districts) districtOptions.value = distRes.districts;
    }
  }

  function scheduleSearch(kind, query) {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      const current = getLocation?.() || {};
      const country = current.country || '';
      const region = current.region || '';
      const city = current.city || '';
      if (kind === 'region' && !country) {
        const res = await listLocationRegions('', query).catch(() => null);
        if (res?.regions) regionOptions.value = res.regions;
      } else if (kind === 'city' && (!country || !region)) {
        const res = await listLocationCities(country, region, query).catch(() => null);
        if (res?.cities) cityOptions.value = res.cities;
      } else if (kind === 'district' && !city) {
        const res = await listLocationDistricts(country, '', query).catch(() => null);
        if (res?.districts) districtOptions.value = res.districts;
      }
    }, 150);
  }

  onBeforeUnmount(() => {
    if (searchTimer) clearTimeout(searchTimer);
  });

  return {
    countryOptions,
    regionOptions,
    cityOptions,
    districtOptions,
    countrySelectOptions,
    regionSelectOptions,
    citySelectOptions,
    districtSelectOptions,
    locationSchema,
    getLastCascadeKey: () => lastCascadeKey,
    buildCascadeKey,
    loadCountries,
    syncCascade,
    onCountryChange,
    onRegionChange,
    onCityChange,
    onDistrictChange,
    onRegionSearch: (q) => scheduleSearch('region', q),
    onCitySearch: (q) => scheduleSearch('city', q),
    onDistrictSearch: (q) => scheduleSearch('district', q)
  };
}
