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

const countryNameByIso = new Map(allCountries.map((c) => [c.isoCode, c.name]));

const trRegionNames = sortTr(Object.keys(TURKEY_REGIONS));
const trCityToRegion = new Map();
for (const [regionName, cities] of Object.entries(TURKEY_REGIONS)) {
  for (const cityName of cities) {
    trCityToRegion.set(cityName.toLocaleLowerCase('tr'), { city: cityName, region: regionName });
  }
}

const trDistrictToLocations = new Map();
for (const [cityName, districts] of Object.entries(TURKEY_DISTRICTS)) {
  const trInfo = trCityToRegion.get(cityName.toLocaleLowerCase('tr'));
  const regionName = trInfo?.region || '';
  for (const districtName of districts) {
    const key = districtName.toLocaleLowerCase('tr');
    if (!trDistrictToLocations.has(key)) trDistrictToLocations.set(key, []);
    trDistrictToLocations.get(key).push({
      district: districtName,
      city: cityName,
      region: regionName,
      country: 'Türkiye'
    });
  }
}

const allTrDistrictNames = sortTr(Object.values(TURKEY_DISTRICTS).flat());

let cachedGlobalRegions = null;
function getGlobalRegionList() {
  if (cachedGlobalRegions) return cachedGlobalRegions;
  const seen = new Set(trRegionNames.map((r) => r.toLocaleLowerCase('tr')));
  const otherStates = [];
  for (const state of State.getAllStates()) {
    const name = String(state.name || '').trim();
    if (!name) continue;
    const key = name.toLocaleLowerCase('tr');
    if (!seen.has(key)) {
      seen.add(key);
      otherStates.push(name);
    }
  }
  cachedGlobalRegions = [...trRegionNames, ...sortTr(otherStates)];
  return cachedGlobalRegions;
}

function filterTextList(items, q, limit = 150) {
  const query = String(q || '').trim().toLocaleLowerCase('tr');
  if (!query) return items.slice(0, limit);
  const prefix = [];
  const contains = [];
  for (const item of items) {
    const lower = item.toLocaleLowerCase('tr');
    if (lower.startsWith(query)) {
      prefix.push(item);
      if (prefix.length >= limit) break;
    } else if (lower.includes(query) && contains.length < limit) {
      contains.push(item);
    }
  }
  return [...prefix, ...contains].slice(0, limit);
}

router.get('/regions', (req, res) => {
  const country = resolveCountry(req.query.country);
  const q = String(req.query.q || '').trim();
  if (!country) {
    const list = filterTextList(getGlobalRegionList(), q, 250);
    return res.json({
      regions: list,
      schema: { hasRegion: true, regionLabel: 'Bölge', cityLabel: 'Şehir', hasDistrict: true, districtLabel: 'İlçe' }
    });
  }
  if (country.isoCode === 'TR') {
    const regions = q ? filterTextList(trRegionNames, q, 50) : trRegionNames;
    return res.json({ regions, schema: getLocationSchema('TR', trRegionNames.length) });
  }
  const states = sortTr(State.getStatesOfCountry(country.isoCode).map((s) => s.name));
  return res.json({
    regions: q ? filterTextList(states, q, 250) : states,
    schema: getLocationSchema(country.isoCode, states.length)
  });
});

router.get('/cities', (req, res) => {
  const country = resolveCountry(req.query.country);
  const regionName = String(req.query.region || '').trim();
  const q = String(req.query.q || '').trim();
  if (!country) {
    if (regionName) {
      const trRegionKey = Object.keys(TURKEY_REGIONS).find(
        (r) => r.toLocaleLowerCase('tr') === regionName.toLocaleLowerCase('tr')
      );
      if (trRegionKey) {
        const list = sortTr(TURKEY_REGIONS[trRegionKey]);
        return res.json({ cities: q ? filterTextList(list, q, 150) : list });
      }
      const matchingStates = State.getAllStates().filter(
        (s) => s.name.toLocaleLowerCase('tr') === regionName.toLocaleLowerCase('tr')
      );
      const stateCities = sortTr(
        matchingStates.flatMap((st) => {
          const cs = City.getCitiesOfState(st.countryCode, st.isoCode).map((c) => c.name);
          return cs.length ? cs : [st.name];
        })
      );
      return res.json({ cities: q ? filterTextList(stateCities, q, 150) : stateCities.slice(0, 200) });
    }
    const baseCities = sortTr([
      ...Object.values(TURKEY_REGIONS).flat(),
      ...FEATURED_CITIES.map((label) => label.split(',')[0].trim())
    ]);
    if (!q) {
      return res.json({ cities: baseCities });
    }
    const trMatches = filterTextList(sortTr(Object.values(TURKEY_REGIONS).flat()), q, 100);
    const seen = new Set(trMatches.map((c) => c.toLocaleLowerCase('tr')));
    const lowerQ = q.toLocaleLowerCase('tr');
    const prefix = [];
    const contains = [];
    for (const c of City.getAllCities()) {
      const name = String(c.name || '').trim();
      if (!name) continue;
      const lower = name.toLocaleLowerCase('tr');
      if (seen.has(lower)) continue;
      if (lower.startsWith(lowerQ)) {
        seen.add(lower);
        prefix.push(name);
        if (prefix.length >= 120) break;
      } else if (lower.includes(lowerQ) && contains.length < 120) {
        seen.add(lower);
        contains.push(name);
      }
    }
    return res.json({ cities: [...trMatches, ...prefix, ...contains].slice(0, 150) });
  }
  if (country.isoCode === 'TR') {
    const trRegionKey = regionName
      ? Object.keys(TURKEY_REGIONS).find((r) => r.toLocaleLowerCase('tr') === regionName.toLocaleLowerCase('tr'))
      : '';
    const cities = trRegionKey
      ? TURKEY_REGIONS[trRegionKey] || []
      : Object.values(TURKEY_REGIONS).flat();
    return res.json({ cities: sortTr(cities) });
  }
  const states = State.getStatesOfCountry(country.isoCode);
  if (!states.length) {
    const countryCities = City.getCitiesOfCountry(country.isoCode).map((c) => c.name);
    return res.json({ cities: countryCities.length ? sortTr(countryCities) : [country.name] });
  }
  if (!regionName) {
    const allCountryCities = sortTr(City.getCitiesOfCountry(country.isoCode).map((c) => c.name));
    return res.json({ cities: q ? filterTextList(allCountryCities, q, 200) : allCountryCities.slice(0, 300) });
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
  const q = String(req.query.q || '').trim();
  if (!country) {
    if (cityName) {
      const trCityKey = Object.keys(TURKEY_DISTRICTS).find(
        (c) => c.toLocaleLowerCase('tr') === cityName.toLocaleLowerCase('tr')
      );
      if (trCityKey) {
        const list = sortTr(TURKEY_DISTRICTS[trCityKey]);
        return res.json({ districts: q ? filterTextList(list, q, 150) : list });
      }
      return res.json({ districts: [] });
    }
    return res.json({ districts: filterTextList(allTrDistrictNames, q, 150) });
  }
  if (!cityName) {
    if (country.isoCode === 'TR') {
      return res.json({ districts: filterTextList(allTrDistrictNames, q, 150) });
    }
    return res.json({ districts: [] });
  }
  if (country.isoCode === 'TR') {
    const trCityKey = Object.keys(TURKEY_DISTRICTS).find(
      (c) => c.toLocaleLowerCase('tr') === cityName.toLocaleLowerCase('tr')
    );
    const districts = trCityKey ? TURKEY_DISTRICTS[trCityKey] || [] : [];
    return res.json({ districts: sortTr(districts) });
  }
  return res.json({ districts: [] });
});

router.get('/resolve', (req, res) => {
  const countryParam = String(req.query.country || '').trim();
  const regionParam = String(req.query.region || '').trim();
  const cityParam = String(req.query.city || '').trim();
  const districtParam = String(req.query.district || '').trim();

  let countryObj = resolveCountry(countryParam);
  let country = countryObj?.name || countryParam;
  let region = regionParam;
  let city = cityParam;
  const district = districtParam;

  if (district && !city) {
    const matches = trDistrictToLocations.get(district.toLocaleLowerCase('tr')) || [];
    const filtered = matches.filter((m) =>
      (!countryObj || countryObj.isoCode === 'TR') &&
      (!region || m.region.toLocaleLowerCase('tr') === region.toLocaleLowerCase('tr'))
    );
    if (filtered.length === 1) {
      countryObj = resolveCountry('TR');
      country = 'Türkiye';
      region = filtered[0].region;
      city = filtered[0].city;
    }
  }

  if (city && (!countryObj || !region)) {
    const trInfo = trCityToRegion.get(city.toLocaleLowerCase('tr'));
    if (trInfo && (!countryObj || countryObj.isoCode === 'TR')) {
      countryObj = resolveCountry('TR');
      country = 'Türkiye';
      city = trInfo.city;
      if (!region) region = trInfo.region;
    } else {
      const lowerCity = city.toLocaleLowerCase('tr');
      const cityMatches = City.getAllCities().filter((c) => {
        if (String(c.name || '').trim().toLocaleLowerCase('tr') !== lowerCity) return false;
        if (countryObj && c.countryCode !== countryObj.isoCode) return false;
        return true;
      });
      const distinctCountries = [...new Set(cityMatches.map((c) => c.countryCode))];
      if (distinctCountries.length === 1) {
        const matchedCode = distinctCountries[0];
        countryObj = resolveCountry(matchedCode);
        country = countryObj?.name || country;
        const distinctStates = [...new Set(cityMatches.map((c) => c.stateCode).filter(Boolean))];
        if (!region && distinctStates.length === 1) {
          const st = State.getStateByCodeAndCountry(distinctStates[0], matchedCode);
          if (st?.name) region = st.name;
        }
      }
    }
  }

  if (region && !countryObj) {
    const trRegionKey = trRegionNames.find((r) => r.toLocaleLowerCase('tr') === region.toLocaleLowerCase('tr'));
    if (trRegionKey) {
      countryObj = resolveCountry('TR');
      country = 'Türkiye';
      region = trRegionKey;
    } else {
      const lowerReg = region.toLocaleLowerCase('tr');
      const stateMatches = State.getAllStates().filter(
        (s) => String(s.name || '').trim().toLocaleLowerCase('tr') === lowerReg
      );
      const distinctCountries = [...new Set(stateMatches.map((s) => s.countryCode))];
      if (distinctCountries.length === 1) {
        countryObj = resolveCountry(distinctCountries[0]);
        country = countryObj?.name || country;
        region = stateMatches[0].name;
      }
    }
  }

  let schema = { hasRegion: true, regionLabel: 'Bölge', cityLabel: 'Şehir', hasDistrict: false, districtLabel: '' };
  if (countryObj) {
    const stateCount = countryObj.isoCode === 'TR'
      ? trRegionNames.length
      : State.getStatesOfCountry(countryObj.isoCode).length;
    schema = getLocationSchema(countryObj.isoCode, stateCount);
  }

  return res.json({ country, region, city, district, schema });
});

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
