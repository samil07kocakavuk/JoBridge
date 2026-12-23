import { Router } from 'express';
import { Country, State, City } from 'country-state-city';
import { TURKEY_DISTRICTS, TURKEY_REGIONS } from './turkeyData.js';

const router = Router();
const trDisplayNames = new Intl.DisplayNames(['tr'], { type: 'region' });
const sortTr = (items) => [...new Set(items)].sort((a, b) => a.localeCompare(b, 'tr'));

const allCountries = Country.getAllCountries().map((country) => {
  let localizedName = country.name;
  try {
    localizedName = trDisplayNames.of(country.isoCode) || country.name;
  } catch {
    localizedName = country.name;
  }
  const rawCode = String(country.phonecode || '').trim();
  const dial = rawCode ? (rawCode.startsWith('+') ? rawCode : `+${rawCode}`) : '';
  return {
    isoCode: country.isoCode,
    name: localizedName,
    englishName: country.name,
    dial
  };
});

const countryListSorted = sortTr(allCountries.map((c) => c.name));
const phoneCodesSorted = [...allCountries]
  .filter((c) => c.dial)
  .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
  .map((c) => ({
    isoCode: c.isoCode,
    name: c.name,
    dial: c.dial
  }));

const STATE_COUNTRIES = new Set(['US', 'DE', 'AU', 'AT', 'BR', 'IN', 'MX', 'MY', 'NG', 'VE', 'AR']);
const PREFECTURE_COUNTRIES = new Set(['JP', 'KR']);
const REGION_COUNTRIES = new Set(['GB', 'FR', 'ES', 'IT', 'NL', 'BE', 'PL', 'PT', 'SE', 'NO', 'DK', 'FI', 'GR']);

const US_FORMAT_COUNTRIES = new Set(['US', 'CA', 'AU']);
const EU_FORMAT_COUNTRIES = new Set(['DE', 'AT', 'CH', 'FR', 'IT', 'ES', 'NL', 'BE', 'PL', 'PT', 'SE', 'NO', 'DK', 'FI', 'GR']);

function getPostalMeta(isoCode) {
  if (isoCode === 'US') return { postalLabel: 'ZIP Kodu', postalPlaceholder: '10001', addressFormat: 'us' };
  if (isoCode === 'CA') return { postalLabel: 'Posta Kodu', postalPlaceholder: 'M5V 2T6', addressFormat: 'us' };
  if (isoCode === 'AU') return { postalLabel: 'Posta Kodu', postalPlaceholder: '2000', addressFormat: 'us' };
  if (isoCode === 'GB') return { postalLabel: 'Posta Kodu', postalPlaceholder: 'SW1A 1AA', addressFormat: 'uk' };
  if (isoCode === 'DE' || isoCode === 'FR' || isoCode === 'IT' || isoCode === 'ES' || isoCode === 'PL' || isoCode === 'FI') {
    return { postalLabel: 'Posta Kodu', postalPlaceholder: '10115', addressFormat: 'eu' };
  }
  if (isoCode === 'NL') return { postalLabel: 'Posta Kodu', postalPlaceholder: '1012 JS', addressFormat: 'eu' };
  if (isoCode === 'CH' || isoCode === 'AT' || isoCode === 'BE' || isoCode === 'NO' || isoCode === 'DK') {
    return { postalLabel: 'Posta Kodu', postalPlaceholder: '8001', addressFormat: 'eu' };
  }
  if (isoCode === 'JP') return { postalLabel: 'Posta Kodu', postalPlaceholder: '100-0001', addressFormat: 'jp' };
  if (isoCode === 'KR') return { postalLabel: 'Posta Kodu', postalPlaceholder: '04524', addressFormat: 'jp' };
  if (US_FORMAT_COUNTRIES.has(isoCode)) return { postalLabel: 'Posta Kodu', postalPlaceholder: '10001', addressFormat: 'us' };
  if (EU_FORMAT_COUNTRIES.has(isoCode)) return { postalLabel: 'Posta Kodu', postalPlaceholder: '10000', addressFormat: 'eu' };
  return { postalLabel: 'Posta Kodu', postalPlaceholder: 'Posta kodu', addressFormat: 'default' };
}

function getLocationSchema(isoCode, statesCount) {
  if (isoCode === 'TR') {
    return {
      hasRegion: true,
      regionLabel: 'Bölge',
      cityLabel: 'İl',
      hasDistrict: true,
      districtLabel: 'İlçe',
      postalLabel: 'Posta Kodu',
      postalPlaceholder: '34000',
      addressFormat: 'tr'
    };
  }
  const postal = getPostalMeta(isoCode);
  if (statesCount === 0) {
    return {
      hasRegion: false,
      regionLabel: '',
      cityLabel: 'Şehir',
      hasDistrict: false,
      districtLabel: '',
      ...postal
    };
  }
  let regionLabel = 'Bölge / Eyalet';
  if (STATE_COUNTRIES.has(isoCode)) regionLabel = 'Eyalet';
  else if (isoCode === 'CA') regionLabel = 'Eyalet / Bölge';
  else if (isoCode === 'CH') regionLabel = 'Kanton';
  else if (PREFECTURE_COUNTRIES.has(isoCode)) regionLabel = 'Prefektörlük';
  else if (REGION_COUNTRIES.has(isoCode)) regionLabel = 'Bölge';

  return {
    hasRegion: true,
    regionLabel,
    cityLabel: 'Şehir',
    hasDistrict: false,
    districtLabel: '',
    ...postal
  };
}

function resolveCountry(query) {
  const value = String(query || '').trim();
  if (!value) return null;
  const lower = value.toLocaleLowerCase('tr');
  return (
    allCountries.find(
      (c) =>
        c.isoCode.toLowerCase() === value.toLowerCase() ||
        c.name.toLocaleLowerCase('tr') === lower ||
        c.englishName.toLowerCase() === value.toLowerCase()
    ) || null
  );
}

router.get('/countries', (_req, res) => {
  res.json({ countries: countryListSorted, phoneCodes: phoneCodesSorted });
});

router.get('/regions', (req, res) => {
  const country = resolveCountry(req.query.country);
  if (!country) {
    return res.json({
      regions: [],
      schema: { hasRegion: true, regionLabel: 'Bölge', cityLabel: 'Şehir', hasDistrict: false, districtLabel: '' }
    });
  }
  if (country.isoCode === 'TR') {
    const regions = sortTr(Object.keys(TURKEY_REGIONS));
    return res.json({ regions, schema: getLocationSchema('TR', regions.length) });
  }
  const states = State.getStatesOfCountry(country.isoCode).map((s) => s.name);
  const sorted = sortTr(states);
  return res.json({
    regions: sorted,
    schema: getLocationSchema(country.isoCode, sorted.length)
  });
});

router.get('/cities', (req, res) => {
  const country = resolveCountry(req.query.country);
  const regionName = String(req.query.region || '').trim();
  if (!country) {
    return res.json({ cities: [] });
  }
  if (country.isoCode === 'TR') {
    const cities = regionName
      ? TURKEY_REGIONS[regionName] || []
      : Object.values(TURKEY_REGIONS).flat();
    return res.json({ cities: sortTr(cities) });
  }
  const states = State.getStatesOfCountry(country.isoCode);
  if (!states.length) {
    const countryCities = City.getCitiesOfCountry(country.isoCode).map((c) => c.name);
    return res.json({ cities: countryCities.length ? sortTr(countryCities) : [country.name] });
  }
  if (!regionName) {
    return res.json({ cities: [] });
  }
  const matchedState = states.find(
    (s) => s.name.toLocaleLowerCase('tr') === regionName.toLocaleLowerCase('tr')
  );
  if (!matchedState) {
    return res.json({ cities: [] });
  }
  const cities = City.getCitiesOfState(country.isoCode, matchedState.isoCode).map((c) => c.name);
  return res.json({ cities: cities.length ? sortTr(cities) : [matchedState.name] });
});

router.get('/districts', (req, res) => {
  const country = resolveCountry(req.query.country);
  const cityName = String(req.query.city || '').trim();
  if (!country || !cityName) {
    return res.json({ districts: [] });
  }
  if (country.isoCode === 'TR') {
    const districts = TURKEY_DISTRICTS[cityName] || [];
    return res.json({ districts: sortTr(districts) });
  }
  return res.json({ districts: [] });
});

const countryNameByIso = new Map(allCountries.map((c) => [c.isoCode, c.name]));
const FEATURED_CITIES = [
  'İstanbul, Türkiye',
  'Ankara, Türkiye',
  'İzmir, Türkiye',
  'Kocaeli, Türkiye',
  'Bursa, Türkiye',
  'Antalya, Türkiye',
  'London, Birleşik Krallık',
  'Berlin, Almanya',
  'Munich, Almanya',
  'Amsterdam, Hollanda',
  'Paris, Fransa',
  'Zurich, İsviçre',
  'New York, Amerika Birleşik Devletleri',
  'San Francisco, Amerika Birleşik Devletleri',
  'Toronto, Kanada',
  'Dubai, Birleşik Arap Emirlikleri',
  'Tokyo, Japonya',
  'Singapore, Singapur'
];

let cachedAllCities = null;
function getGlobalCityIndex() {
  if (cachedAllCities) return cachedAllCities;
  const seen = new Set();
  const list = [];
  for (const province of Object.keys(TURKEY_DISTRICTS)) {
    const label = `${province}, Türkiye`;
    if (!seen.has(label)) {
      seen.add(label);
      list.push({ label, search: label.toLocaleLowerCase('tr') });
    }
  }
  for (const c of City.getAllCities()) {
    const countryName = countryNameByIso.get(c.countryCode) || c.countryCode;
    const label = `${c.name}, ${countryName}`;
    if (!seen.has(label)) {
      seen.add(label);
      list.push({ label, search: label.toLocaleLowerCase('tr') });
    }
  }
  cachedAllCities = list;
  return cachedAllCities;
}

router.get('/search-cities', (req, res) => {
  const q = String(req.query.q || '').trim().toLocaleLowerCase('tr');
  if (!q) {
    return res.json({ cities: FEATURED_CITIES });
  }
  const index = getGlobalCityIndex();
  const prefixMatches = [];
  const containsMatches = [];
  for (const item of index) {
    if (item.search.startsWith(q)) {
      prefixMatches.push(item.label);
      if (prefixMatches.length >= 80) break;
    } else if (item.search.includes(q) && containsMatches.length < 80) {
      containsMatches.push(item.label);
    }
  }
  const results = [...prefixMatches, ...containsMatches].slice(0, 80);
  return res.json({ cities: results });
});

export default router;
