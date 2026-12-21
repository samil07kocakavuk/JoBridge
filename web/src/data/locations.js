import { TURKEY_DISTRICTS } from './turkeyDistricts';

export const TURKEY_REGIONS = {
  Marmara: [
    'Balıkesir', 'Bilecik', 'Bursa', 'Çanakkale', 'Edirne', 'İstanbul',
    'Kırklareli', 'Kocaeli', 'Sakarya', 'Tekirdağ', 'Yalova'
  ],
  'İç Anadolu': [
    'Aksaray', 'Ankara', 'Çankırı', 'Eskişehir', 'Karaman', 'Kayseri',
    'Kırıkkale', 'Kırşehir', 'Konya', 'Nevşehir', 'Niğde', 'Sivas', 'Yozgat'
  ],
  Ege: [
    'Afyonkarahisar', 'Aydın', 'Denizli', 'İzmir', 'Kütahya', 'Manisa',
    'Muğla', 'Uşak'
  ],
  Akdeniz: [
    'Adana', 'Antalya', 'Burdur', 'Hatay', 'Isparta', 'Kahramanmaraş',
    'Mersin', 'Osmaniye'
  ],
  Karadeniz: [
    'Amasya', 'Artvin', 'Bartın', 'Bayburt', 'Bolu', 'Çorum', 'Düzce',
    'Giresun', 'Gümüşhane', 'Karabük', 'Kastamonu', 'Ordu', 'Rize',
    'Samsun', 'Sinop', 'Tokat', 'Trabzon', 'Zonguldak'
  ],
  'Doğu Anadolu': [
    'Ağrı', 'Ardahan', 'Bingöl', 'Bitlis', 'Elazığ', 'Erzincan', 'Erzurum',
    'Hakkâri', 'Iğdır', 'Kars', 'Malatya', 'Muş', 'Tunceli', 'Van'
  ],
  'Güneydoğu Anadolu': [
    'Adıyaman', 'Batman', 'Diyarbakır', 'Gaziantep', 'Kilis', 'Mardin',
    'Siirt', 'Şanlıurfa', 'Şırnak'
  ]
};

export const COUNTRY_LOCATIONS = {
  Türkiye: TURKEY_REGIONS,
  Almanya: {
    Berlin: ['Berlin'],
    Bavyera: ['Münih', 'Nürnberg', 'Augsburg'],
    'Kuzey Ren-Vestfalya': ['Köln', 'Düsseldorf', 'Dortmund', 'Essen', 'Bonn'],
    'Baden-Württemberg': ['Stuttgart', 'Karlsruhe', 'Mannheim', 'Heidelberg'],
    Hessen: ['Frankfurt', 'Wiesbaden', 'Darmstadt'],
    Hamburg: ['Hamburg']
  },
  'Birleşik Krallık': {
    İngiltere: ['Londra', 'Manchester', 'Birmingham', 'Bristol', 'Leeds', 'Cambridge', 'Oxford'],
    İskoçya: ['Edinburgh', 'Glasgow', 'Aberdeen'],
    Galler: ['Cardiff', 'Swansea'],
    'Kuzey İrlanda': ['Belfast']
  },
  'Amerika Birleşik Devletleri': {
    Kaliforniya: ['San Francisco', 'Los Angeles', 'San Diego', 'San Jose'],
    'New York': ['New York', 'Buffalo', 'Albany'],
    Teksas: ['Austin', 'Dallas', 'Houston'],
    Washington: ['Seattle', 'Bellevue'],
    Massachusetts: ['Boston', 'Cambridge'],
    Illinois: ['Chicago'],
    Florida: ['Miami', 'Orlando', 'Tampa']
  },
  Hollanda: {
    'Kuzey Hollanda': ['Amsterdam', 'Haarlem'],
    'Güney Hollanda': ['Rotterdam', 'Lahey', 'Delft', 'Leiden'],
    Utrecht: ['Utrecht'],
    'Kuzey Brabant': ['Eindhoven', 'Tilburg']
  },
  Fransa: {
    'Île-de-France': ['Paris', 'Versailles'],
    'Auvergne-Rhône-Alpes': ['Lyon', 'Grenoble'],
    Occitanie: ['Toulouse', 'Montpellier'],
    'Provence-Alpes-Côte d\'Azur': ['Marsilya', 'Nice']
  },
  Kanada: {
    Ontario: ['Toronto', 'Ottawa', 'Waterloo'],
    'Britanya Kolumbiyası': ['Vancouver', 'Victoria'],
    Quebec: ['Montreal', 'Quebec City'],
    Alberta: ['Calgary', 'Edmonton']
  },
  İsviçre: {
    Zürih: ['Zürih'],
    Cenevre: ['Cenevre'],
    Basel: ['Basel'],
    Bern: ['Bern'],
    Vaud: ['Lozan']
  },
  İrlanda: {
    Leinster: ['Dublin'],
    Munster: ['Cork', 'Limerick'],
    Connacht: ['Galway']
  },
  İsveç: {
    Stockholm: ['Stockholm'],
    'Västra Götaland': ['Göteborg'],
    Skåne: ['Malmö', 'Lund']
  },
  Norveç: {
    Oslo: ['Oslo'],
    Vestland: ['Bergen'],
    Trøndelag: ['Trondheim']
  },
  Danimarka: {
    Başkent: ['Kopenhag'],
    'Orta Danimarka': ['Aarhus'],
    'Güney Danimarka': ['Odense']
  },
  Avusturya: {
    Viyana: ['Viyana'],
    Steiermark: ['Graz'],
    'Yukarı Avusturya': ['Linz'],
    Salzburg: ['Salzburg']
  },
  Belçika: {
    Brüksel: ['Brüksel'],
    Flanders: ['Anvers', 'Gent', 'Leuven'],
    Valonya: ['Liège', 'Namur']
  },
  İspanya: {
    Madrid: ['Madrid'],
    Katalonya: ['Barselona'],
    Valensiya: ['Valensiya'],
    Endülüs: ['Sevilla', 'Malaga']
  },
  İtalya: {
    Lombardiya: ['Milano'],
    Lazio: ['Roma'],
    Piyemonte: ['Torino'],
    'Emilia-Romagna': ['Bolonya']
  },
  Polonya: {
    Mazovya: ['Varşova'],
    'Küçük Polonya': ['Krakow'],
    'Aşağı Silezya': ['Wrocław'],
    Pomeranya: ['Gdańsk']
  },
  Avustralya: {
    'Yeni Güney Galler': ['Sidney'],
    Victoria: ['Melbourne'],
    Queensland: ['Brisbane'],
    'Batı Avustralya': ['Perth']
  },
  Japonya: {
    Kanto: ['Tokyo', 'Yokohama'],
    Kansai: ['Osaka', 'Kyoto'],
    Chubu: ['Nagoya']
  },
  Singapur: {
    Singapur: ['Singapur']
  },
  'Birleşik Arap Emirlikleri': {
    Dubai: ['Dubai'],
    'Abu Dabi': ['Abu Dabi'],
    Şarika: ['Şarika']
  },
  Azerbaycan: {
    Bakü: ['Bakü'],
    Gence: ['Gence'],
    Sumgayıt: ['Sumgayıt']
  },
  'Güney Kore': {
    Seul: ['Seul'],
    Gyeonggi: ['Suwon', 'Seongnam'],
    Busan: ['Busan']
  },
  Finlandiya: {
    Uusimaa: ['Helsinki', 'Espoo'],
    Pirkanmaa: ['Tampere']
  },
  Portekiz: {
    Lizbon: ['Lizbon'],
    Norte: ['Porto']
  }
};

const sortTr = (list) => [...list].sort((a, b) => a.localeCompare(b, 'tr'));

export const COUNTRY_OPTIONS = sortTr(Object.keys(COUNTRY_LOCATIONS));

export function getRegionsForCountry(country) {
  const map = COUNTRY_LOCATIONS[country];
  return map ? sortTr(Object.keys(map)) : [];
}

export function getCitiesForLocation(country, region) {
  const map = COUNTRY_LOCATIONS[country];
  if (!map || !region || !map[region]) return [];
  return sortTr(map[region]);
}

const INTERNATIONAL_DISTRICTS = {
  Berlin: ['Charlottenburg-Wilmersdorf', 'Friedrichshain-Kreuzberg', 'Mitte', 'Neukölln', 'Pankow', 'Tempelhof-Schöneberg'],
  Münih: ['Altstadt-Lehel', 'Bogenhausen', 'Maxvorstadt', 'Schwabing', 'Sendling'],
  Hamburg: ['Altona', 'Eimsbüttel', 'Hamburg-Mitte', 'Hamburg-Nord', 'Wandsbek'],
  Frankfurt: ['Bornheim', 'Innenstadt', 'Nordend', 'Sachsenhausen', 'Westend'],
  Londra: ['Camden', 'Greenwich', 'Hackney', 'Islington', 'Kensington and Chelsea', 'Tower Hamlets', 'Westminster'],
  'New York': ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island'],
  'San Francisco': ['Downtown', 'Mission District', 'Nob Hill', 'SoMa', 'Sunset District'],
  Amsterdam: ['Centrum', 'Noord', 'Oost', 'West', 'Zuid'],
  Paris: ['1er Arrondissement', 'Bastille', 'La Défense', 'Le Marais', 'Montmartre'],
  Toronto: ['Downtown', 'Etobicoke', 'North York', 'Scarborough', 'York']
};

export function getDistrictsForCity(country, city) {
  if (!country || !city) return [];
  if (country === 'Türkiye') {
    return TURKEY_DISTRICTS[city] || [];
  }
  const list = INTERNATIONAL_DISTRICTS[city];
  return list ? sortTr(list) : ['Merkez'];
}

export function findRegionForCity(country, city) {
  const map = COUNTRY_LOCATIONS[country];
  if (!map || !city) return '';
  for (const [regionName, cities] of Object.entries(map)) {
    if (cities.includes(city)) return regionName;
  }
  return '';
}
