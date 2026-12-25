export function createDefaultLocationSchema() {
  return {
    hasRegion: true,
    regionLabel: 'Bölge',
    cityLabel: 'Şehir',
    hasDistrict: false,
    districtLabel: '',
    postalLabel: 'Posta Kodu',
    postalPlaceholder: 'Posta kodu',
    addressFormat: 'default'
  };
}

export function formatAddressByCountry(source, format = 'default') {
  const country = source?.country?.trim() || '';
  const region = source?.region?.trim() || '';
  const city = source?.city?.trim() || '';
  const district = source?.district?.trim() || '';
  const postal = source?.postalCode?.trim() || '';
  const street = source?.address?.trim() || '';

  if (format === 'tr') {
    const cityPart = [district, city].filter(Boolean).join(' / ');
    const line2 = [postal, cityPart].filter(Boolean).join(' ');
    return [street, line2, country].filter(Boolean).join(', ');
  }
  if (format === 'us') {
    const stateZip = [region, postal].filter(Boolean).join(' ');
    return [street, city, stateZip, country].filter(Boolean).join(', ');
  }
  if (format === 'uk') {
    return [street, city, postal, region, country].filter(Boolean).join(', ');
  }
  if (format === 'eu') {
    const postalCity = [postal, city].filter(Boolean).join(' ');
    return [street, postalCity, region, country].filter(Boolean).join(', ');
  }
  if (format === 'jp') {
    const jpPostal = postal ? `〒${postal}` : '';
    const line = [jpPostal, region, city, street].filter(Boolean).join(' ');
    return [line, country].filter(Boolean).join(', ');
  }
  return [street, city, region, postal, country].filter(Boolean).join(', ');
}
