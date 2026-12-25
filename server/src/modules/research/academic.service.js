import crypto from 'node:crypto';
import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';

const OPENALEX = 'https://api.openalex.org';
const MAILTO = process.env.OPENALEX_MAILTO || undefined;

function nowSql() {
  return new Date().toISOString().slice(0, 23).replace('T', ' ');
}

async function openAlex(path) {
  const url = new URL(`${OPENALEX}${path}`);
  if (MAILTO) url.searchParams.set('mailto', MAILTO);
  let response;
  try {
    response = await fetch(url, {
      headers: { 'User-Agent': 'JoBridge-Academic-Import/1.0' },
      signal: AbortSignal.timeout(10_000)
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new AppError('OPENALEX_TIMEOUT', 'OpenAlex isteği zaman aşımına uğradı', 504);
    }
    throw new AppError('OPENALEX_UNAVAILABLE', 'OpenAlex servisine ulaşılamadı', 502);
  }
  if (!response.ok) {
    throw new AppError('OPENALEX_ERROR', `OpenAlex isteği başarısız (HTTP ${response.status})`, 502);
  }
  return response.json();
}

function mapAuthor(author) {
  const institutions = new Set();
  for (const item of author.last_known_institutions ?? []) {
    if (item?.display_name) institutions.add(item.display_name);
  }
  for (const item of author.affiliations ?? []) {
    const name = item?.institution?.display_name;
    if (name) institutions.add(name);
  }
  const topics = [
    ...(author.topics ?? []).map((item) => item?.display_name),
    ...(author.x_concepts ?? []).map((item) => item?.display_name)
  ].filter(Boolean);

  return {
    id: author.id,
    name: author.display_name ?? 'Bilinmeyen yazar',
    worksCount: Number(author.works_count ?? 0),
    citedByCount: Number(author.cited_by_count ?? 0),
    orcid: author.orcid ?? '',
    institutions: [...institutions].slice(0, 5),
    topics: [...new Set(topics)].slice(0, 8)
  };
}

function mapWork(work) {
  return {
    id: work.id,
    doi: work.doi ?? '',
    title: work.title || work.display_name || 'Başlıksız çalışma',
    type: work.type ?? '',
    venue: work.primary_location?.source?.display_name ?? '',
    year: work.publication_year ?? null,
    citations: Number(work.cited_by_count ?? 0),
    url: work.doi || work.id,
    authors: (work.authorships ?? [])
      .map((item) => item.author?.display_name)
      .filter(Boolean)
      .slice(0, 30)
  };
}

export async function searchAuthors(name, orcid = '') {
  const query = String(name ?? '').trim();
  const orcidValue = String(orcid ?? '').trim();
  if (query.length < 2 && !orcidValue) {
    throw new AppError('ACADEMIC_NAME_REQUIRED', 'Aramak için ad soyad gir', 400);
  }
  const data = orcidValue
    ? await openAlex(`/authors?filter=orcid:${encodeURIComponent(orcidValue)}&per-page=10`)
    : await openAlex(`/authors?search=${encodeURIComponent(query)}&per-page=10`);
  return (data.results ?? []).map(mapAuthor);
}

export async function previewWorks(authorId) {
  const normalizedAuthorId = String(authorId ?? '').trim();
  if (!/^https:\/\/openalex\.org\/A\d+$/.test(normalizedAuthorId)) {
    throw new AppError('ACADEMIC_AUTHOR_INVALID', 'Geçerli bir OpenAlex yazar kimliği gerekli', 422);
  }
  const author = mapAuthor(await openAlex(`/authors/${encodeURIComponent(normalizedAuthorId.replace('https://openalex.org/', ''))}`));
  const works = [];
  for (let page = 1; ; page++) {
    const data = await openAlex(`/works?filter=author.id:${encodeURIComponent(normalizedAuthorId)}&per-page=100&page=${page}&select=id,title,display_name,doi,type,primary_location,publication_year,authorships,cited_by_count`);
    const rows = data.results ?? [];
    works.push(...rows.map(mapWork));
    if (!rows.length || works.length >= data.meta.count) break;
  }
  return { author, works };
}

export async function importWorks(userId, { authorId, workIds = [] }) {
  const preview = await previewWorks(authorId);
  const selected = new Set((workIds ?? []).map(String));
  const works = preview.works.filter(work => selected.has(work.id));
  if (!works.length || works.length !== selected.size) {
    throw new AppError('ACADEMIC_WORK_EMPTY', 'İçe aktarılacak çalışma seçilmedi', 422);
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const identityId = crypto.randomUUID();
    const timestamp = nowSql();
    await connection.execute(
      `INSERT INTO academic_identities
       (id, user_id, source, external_id, display_name, institution, orcid, works_count, created_at, updated_at)
       VALUES (?, ?, 'openalex', ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         display_name = VALUES(display_name), institution = VALUES(institution),
         orcid = VALUES(orcid), works_count = VALUES(works_count), updated_at = VALUES(updated_at)`,
      [
        identityId, userId, preview.author.id, preview.author.name,
        preview.author.institutions.join(', ') || null, preview.author.orcid || null,
        preview.author.worksCount, timestamp, timestamp
      ]
    );
    let imported = 0;
    for (const work of works) {
      await connection.execute(
        `INSERT INTO academic_works
         (id, user_id, source, external_id, doi, title, type, venue, year, authors, citations, url, imported_at)
         VALUES (?, ?, 'openalex', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           doi = VALUES(doi), title = VALUES(title), type = VALUES(type), venue = VALUES(venue),
           year = VALUES(year), authors = VALUES(authors), citations = VALUES(citations),
           url = VALUES(url), imported_at = VALUES(imported_at)`,
        [
          crypto.randomUUID(), userId, work.id, work.doi || null, work.title, work.type || null,
          work.venue || null, work.year, JSON.stringify(work.authors), work.citations,
          work.url || null, timestamp
        ]
      );
      imported += 1;
    }
    await connection.commit();
    return { author: preview.author, imported };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function listWorks(userId) {
  const [rows] = await pool.execute(
    `SELECT id, source, external_id, doi, title, type, venue, year, authors, citations, url, imported_at
     FROM academic_works WHERE user_id = ? ORDER BY year DESC, citations DESC`,
    [userId]
  );
  return rows.map((row) => ({
    id: row.id,
    source: row.source,
    externalId: row.external_id,
    doi: row.doi ?? '',
    title: row.title,
    type: row.type ?? '',
    venue: row.venue ?? '',
    year: row.year,
    authors: typeof row.authors === 'string' ? JSON.parse(row.authors) : row.authors ?? [],
    citations: row.citations,
    url: row.url ?? '',
    importedAt: row.imported_at
  }));
}

export async function removeWork(userId, id) {
  await pool.execute('DELETE FROM academic_works WHERE user_id = ? AND id = ?', [userId, id]);
}

export async function resetAcademicProfile(userId) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute('DELETE FROM academic_works WHERE user_id = ?', [userId]);
    await connection.execute('DELETE FROM academic_identities WHERE user_id = ?', [userId]);
    await connection.execute('DELETE FROM student_research_profiles WHERE user_id = ?', [userId]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
