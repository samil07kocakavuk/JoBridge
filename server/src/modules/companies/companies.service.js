import crypto from 'node:crypto';
import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { toIso } from '../../lib/formatters.js';
import { logoUrlFor, removeLogoFile } from './companies.storage.js';

function nullIfEmpty(value) {
  if (value === undefined) return undefined;
  const text = String(value ?? '').trim();
  return text || null;
}

function parseCustomLinks(raw) {
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((item) => ({
      label: String(item?.label ?? '').trim().slice(0, 60),
      url: String(item?.url ?? '').trim().slice(0, 500)
    }))
    .filter((item) => item.label && item.url);
}

function normalizeAddresses(raw, fallbackRow = null) {
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = [];
    }
  }
  const items = Array.isArray(parsed)
    ? parsed
        .map((item, idx) => ({
          id: String(item?.id ?? '').trim().slice(0, 80) || `addr-${idx + 1}`,
          label: String(item?.label ?? '').trim().slice(0, 80),
          country: String(item?.country ?? '').trim().slice(0, 100),
          region: String(item?.region ?? '').trim().slice(0, 100),
          city: String(item?.city ?? '').trim().slice(0, 100),
          district: String(item?.district ?? '').trim().slice(0, 100),
          postalCode: String(item?.postalCode ?? '').trim().slice(0, 30),
          address: String(item?.address ?? '').trim().slice(0, 300),
          isPrimary: Boolean(item?.isPrimary)
        }))
        .filter((item) => item.country || item.region || item.city || item.district || item.postalCode || item.address)
    : [];

  if (!items.length && fallbackRow && (fallbackRow.country || fallbackRow.region || fallbackRow.city || fallbackRow.district || fallbackRow.postal_code || fallbackRow.address)) {
    items.push({
      id: 'primary',
      label: '',
      country: String(fallbackRow.country ?? '').trim(),
      region: String(fallbackRow.region ?? '').trim(),
      city: String(fallbackRow.city ?? '').trim(),
      district: String(fallbackRow.district ?? '').trim(),
      postalCode: String(fallbackRow.postal_code ?? '').trim(),
      address: String(fallbackRow.address ?? '').trim(),
      isPrimary: true
    });
  }

  if (items.length) {
    const primaryIndex = Math.max(0, items.findIndex((item) => item.isPrimary));
    items.forEach((item, idx) => {
      item.isPrimary = idx === primaryIndex;
    });
  }

  return items;
}

function mapCompany(row, jobs = []) {
  const customLinks = parseCustomLinks(row.custom_links);
  const addresses = normalizeAddresses(row.addresses, row);
  const primaryAddress = addresses.find((item) => item.isPrimary) || addresses[0] || null;
  const resolvedCountry = primaryAddress?.country ?? row.country ?? '';
  const resolvedRegion = primaryAddress?.region ?? row.region ?? '';
  const resolvedCity = primaryAddress?.city ?? row.city ?? '';
  const resolvedDistrict = primaryAddress?.district ?? row.district ?? '';
  const resolvedPostal = primaryAddress?.postalCode ?? row.postal_code ?? '';
  const resolvedAddress = primaryAddress?.address ?? row.address ?? '';

  const fields = [
    row.logo_path,
    row.industry,
    row.tagline,
    row.about,
    resolvedCity || resolvedAddress,
    row.website || row.linkedin_url || row.github_url || customLinks.length
  ];
  const filled = fields.filter(Boolean).length;
  const completeness = Math.round((filled / fields.length) * 100);

  return {
    id: row.id,
    name: row.name,
    tagline: row.tagline ?? '',
    logoUrl: logoUrlFor(row.logo_path),
    country: resolvedCountry,
    region: resolvedRegion,
    city: resolvedCity,
    district: resolvedDistrict,
    postalCode: resolvedPostal,
    address: resolvedAddress,
    addresses,
    companySize: row.company_size ?? '',
    foundedYear: row.founded_year ?? null,
    email: row.email ?? '',
    phone: row.phone ?? '',
    website: row.website ?? '',
    linkedinUrl: row.linkedin_url ?? '',
    githubUrl: row.github_url ?? '',
    customLinks,
    about: row.about ?? '',
    industry: row.industry ?? '',
    completeness,
    jobs: jobs.map((job) => ({
      id: job.id,
      title: job.title,
      city: job.city ?? '',
      salary: job.salary ?? '',
      employmentType: job.employment_type ?? '',
      postedAt: toIso(job.posted_at)
    }))
  };
}

async function ensureCity(name) {
  const city = nullIfEmpty(name);
  if (!city || city.toLocaleLowerCase('tr-TR') === 'uzaktan') return null;
  await pool.execute('INSERT IGNORE INTO cities (name) VALUES (?)', [city]);
  const [rows] = await pool.execute('SELECT id FROM cities WHERE name = ? LIMIT 1', [city]);
  return rows[0]?.id ?? null;
}

export async function findOrCreateEmployerCompanyId(employerId, preferredName = '') {
  const [ownedRows] = await pool.execute(
    'SELECT id FROM companies WHERE owner_user_id = ? LIMIT 1',
    [employerId]
  );
  if (ownedRows[0]?.id) return ownedRows[0].id;

  const [userRows] = await pool.execute(
    'SELECT name, email FROM users WHERE id = ? LIMIT 1',
    [employerId]
  );
  const user = userRows[0];
  if (!user) return null;

  const baseName = String(preferredName ?? '').trim().slice(0, 180) || 'Şirketim';
  const suffix =
    String(employerId).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) ||
    crypto.randomUUID().slice(0, 8);
  const now = new Date().toISOString().slice(0, 23).replace('T', ' ');

  const [byName] = await pool.execute('SELECT id FROM companies WHERE name = ? LIMIT 1', [baseName]);
  let candidateName = byName[0] ? `${baseName} (${suffix})` : baseName;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const [inserted] = await pool.execute(
        `INSERT INTO companies (name, email, owner_user_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        [candidateName.slice(0, 200), user.email || null, employerId, now, now]
      );
      return inserted.insertId;
    } catch (error) {
      if (error?.code !== 'ER_DUP_ENTRY') throw error;

      const [racedOwned] = await pool.execute(
        'SELECT id FROM companies WHERE owner_user_id = ? LIMIT 1',
        [employerId]
      );
      if (racedOwned[0]?.id) return racedOwned[0].id;

      const salt = crypto.randomBytes(2).toString('hex');
      candidateName = `${baseName.slice(0, 180)} (${suffix}-${salt})`;
    }
  }

  throw new AppError('COMPANY_CREATE_CONFLICT', 'Şirket kaydı oluşturulamadı', 409);
}

export async function getCompany(id) {
  const [rows] = await pool.execute(
    `SELECT c.*, ci.name AS city
     FROM companies c
     LEFT JOIN cities ci ON ci.id = c.city_id
     WHERE c.id = ?
     LIMIT 1`,
    [id]
  );
  if (!rows[0]) throw new AppError('COMPANY_NOT_FOUND', 'Şirket bulunamadı', 404);
  const [jobs] = await pool.execute(
    `SELECT id, title, city, salary, employment_type, posted_at
     FROM job_postings
     WHERE company_id = ? AND status = 'open'
     ORDER BY posted_at DESC
     LIMIT 20`,
    [id]
  );
  return mapCompany(rows[0], jobs);
}

export async function getMyCompany(employerId) {
  const companyId = await findOrCreateEmployerCompanyId(employerId);
  if (!companyId) return null;
  return getCompany(companyId);
}

export async function updateMyCompany(employerId, patch) {
  const companyId = await findOrCreateEmployerCompanyId(employerId);
  if (!companyId) {
    throw new AppError('COMPANY_NOT_FOUND', 'Şirket bulunamadı', 404);
  }

  const normalizedPatchAddresses = Array.isArray(patch.addresses)
    ? normalizeAddresses(
        patch.addresses.map((item) => ({
          ...item,
          id: item.id || crypto.randomUUID()
        }))
      )
    : null;
  const primaryPatchAddress = normalizedPatchAddresses?.[0]
    ? normalizedPatchAddresses.find((item) => item.isPrimary) || normalizedPatchAddresses[0]
    : null;

  const countryPatch = normalizedPatchAddresses ? (primaryPatchAddress?.country ?? '') : patch.country;
  const regionPatch = normalizedPatchAddresses ? (primaryPatchAddress?.region ?? '') : patch.region;
  const cityPatch = normalizedPatchAddresses ? (primaryPatchAddress?.city ?? '') : patch.city;
  const districtPatch = normalizedPatchAddresses ? (primaryPatchAddress?.district ?? '') : patch.district;
  const postalPatch = normalizedPatchAddresses ? (primaryPatchAddress?.postalCode ?? '') : patch.postalCode;
  const addressPatch = normalizedPatchAddresses ? (primaryPatchAddress?.address ?? '') : patch.address;

  const sets = [];
  const values = [];
  const fields = {
    name: nullIfEmpty(patch.name),
    tagline: nullIfEmpty(patch.tagline),
    about: nullIfEmpty(patch.about),
    industry: nullIfEmpty(patch.industry),
    company_size: nullIfEmpty(patch.companySize),
    founded_year:
      patch.foundedYear === undefined
        ? undefined
        : patch.foundedYear === '' || patch.foundedYear === null
          ? null
          : Number(patch.foundedYear),
    email: nullIfEmpty(patch.email),
    phone: nullIfEmpty(patch.phone),
    country: nullIfEmpty(countryPatch),
    region: nullIfEmpty(regionPatch),
    district: nullIfEmpty(districtPatch),
    postal_code: nullIfEmpty(postalPatch),
    address: nullIfEmpty(addressPatch),
    website: nullIfEmpty(patch.website),
    linkedin_url: nullIfEmpty(patch.linkedinUrl),
    github_url: nullIfEmpty(patch.githubUrl)
  };
  for (const [column, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    sets.push(`${column} = ?`);
    values.push(value);
  }

  if (cityPatch !== undefined) {
    const cityId = await ensureCity(cityPatch);
    sets.push('city_id = ?');
    values.push(cityId);
  }

  if (normalizedPatchAddresses !== null) {
    sets.push('addresses = ?');
    values.push(JSON.stringify(normalizedPatchAddresses));
  } else if (
    patch.country !== undefined ||
    patch.region !== undefined ||
    patch.city !== undefined ||
    patch.district !== undefined ||
    patch.postalCode !== undefined ||
    patch.address !== undefined
  ) {
    const current = await getCompany(companyId);
    const currentAddresses = current?.addresses ?? [];
    const primaryIndex = currentAddresses.findIndex((item) => item.isPrimary);
    const targetIndex = primaryIndex >= 0 ? primaryIndex : 0;
    const target = currentAddresses[targetIndex] ?? null;

    const updatedPrimaryItem = {
      id: target?.id || 'primary',
      label: target?.label || '',
      country: countryPatch ?? target?.country ?? current?.country ?? '',
      region: regionPatch ?? target?.region ?? current?.region ?? '',
      city: cityPatch ?? target?.city ?? current?.city ?? '',
      district: districtPatch ?? target?.district ?? current?.district ?? '',
      postalCode: postalPatch ?? target?.postalCode ?? current?.postalCode ?? '',
      address: addressPatch ?? target?.address ?? current?.address ?? '',
      isPrimary: true
    };

    const nextAddresses = currentAddresses.length
      ? currentAddresses.map((item, idx) =>
          idx === targetIndex ? updatedPrimaryItem : { ...item, isPrimary: false }
        )
      : [updatedPrimaryItem];

    sets.push('addresses = ?');
    values.push(JSON.stringify(normalizeAddresses(nextAddresses)));
  }

  if (patch.customLinks !== undefined) {
    sets.push('custom_links = ?');
    values.push(JSON.stringify(patch.customLinks));
  }

  if (sets.length) {
    sets.push('updated_at = ?');
    values.push(new Date().toISOString().slice(0, 23).replace('T', ' '));
    values.push(companyId);
    try {
      await pool.execute(`UPDATE companies SET ${sets.join(', ')} WHERE id = ?`, values);
    } catch (error) {
      if (error?.code === 'ER_DUP_ENTRY') {
        throw new AppError('COMPANY_NAME_TAKEN', 'Bu şirket adı zaten kullanımda', 409);
      }
      throw error;
    }
  }
  return getCompany(companyId);
}

export async function setCompanyLogo(employerId, logoPath) {
  const companyId = await findOrCreateEmployerCompanyId(employerId);
  if (!companyId) throw new AppError('COMPANY_NOT_FOUND', 'Şirket bulunamadı', 404);

  const [rows] = await pool.execute('SELECT logo_path FROM companies WHERE id = ? LIMIT 1', [companyId]);
  const oldPath = rows[0]?.logo_path ?? null;

  await pool.execute('UPDATE companies SET logo_path = ?, updated_at = ? WHERE id = ?', [
    logoPath,
    new Date().toISOString().slice(0, 23).replace('T', ' '),
    companyId
  ]);

  if (oldPath && oldPath !== logoPath) {
    await removeLogoFile(oldPath);
  }
  return getCompany(companyId);
}

export async function deleteCompanyLogo(employerId) {
  const companyId = await findOrCreateEmployerCompanyId(employerId);
  if (!companyId) throw new AppError('COMPANY_NOT_FOUND', 'Şirket bulunamadı', 404);

  const [rows] = await pool.execute('SELECT logo_path FROM companies WHERE id = ? LIMIT 1', [companyId]);
  const oldPath = rows[0]?.logo_path ?? null;

  await pool.execute('UPDATE companies SET logo_path = NULL, updated_at = ? WHERE id = ?', [
    new Date().toISOString().slice(0, 23).replace('T', ' '),
    companyId
  ]);

  if (oldPath) {
    await removeLogoFile(oldPath);
  }
  return getCompany(companyId);
}
