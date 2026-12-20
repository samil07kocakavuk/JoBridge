import crypto from 'node:crypto';
import { pool } from '../src/db.js';

const SOURCE = 'nature';
const FEED = process.env.RESEARCH_RSS_URL || 'https://www.nature.com/naturecareers/jobsrss';

function decode(text) {
  return String(text ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fieldFor(text) {
  const value = text.toLocaleLowerCase('tr-TR');
  if (/artificial intelligence|machine learning|\bai\b|data science/.test(value)) return 'Yapay Zeka';
  if (/robot/.test(value)) return 'Robotik';
  if (/bio|medical|health|clinical|immunolog|genetic/.test(value)) return 'Biyomedikal';
  if (/physic|quantum|astronom/.test(value)) return 'Fizik';
  if (/chemistr/.test(value)) return 'Kimya';
  if (/neuro|brain|cognit/.test(value)) return 'Sinir Bilimi';
  if (/climate|environment|earth|sustain/.test(value)) return 'Çevre Bilimi';
  return 'Genel Araştırma';
}

function typeFor(text) {
  const value = text.toLocaleLowerCase('tr-TR');
  if (/postdoc/.test(value)) return 'Postdoctoral';
  if (/phd|doctoral/.test(value)) return 'PhD Position';
  if (/research assistant|research associate/.test(value)) return 'Research Assistant';
  if (/faculty|professor|lecturer/.test(value)) return 'Faculty';
  return 'Research Position';
}

function countryFor(text) {
  const value = text.toLocaleLowerCase('tr-TR');
  const countries = [
    ['united states', 'ABD'], ['usa', 'ABD'], ['u.s.', 'ABD'],
    ['united kingdom', 'İngiltere'], ['uk', 'İngiltere'], ['england', 'İngiltere'],
    ['germany', 'Almanya'], ['netherlands', 'Hollanda'], ['france', 'Fransa'],
    ['china', 'Çin'], ['japan', 'Japonya'], ['switzerland', 'İsviçre'],
    ['sweden', 'İsveç'], ['denmark', 'Danimarka'], ['norway', 'Norveç'],
    ['canada', 'Kanada'], ['australia', 'Avustralya'], ['singapore', 'Singapur'],
    ['belgium', 'Belçika'], ['austria', 'Avusturya'], ['italy', 'İtalya'],
    ['spain', 'İspanya'], ['finland', 'Finlandiya'], ['ireland', 'İrlanda']
  ];
  const found = countries.find(([needle]) => value.includes(needle));
  return found ? found[1] : 'Uluslararası';
}

function parseItems(xml) {
  const items = [];
  const matches = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  for (const raw of matches) {
    const tag = (name) => raw.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1] ?? '';
    const title = decode(tag('title'));
    const description = decode(tag('description'));
    const link = decode(tag('link'));
    const pubDate = tag('pubDate').trim();
    if (!title || !link) continue;

    const splitAt = title.indexOf(':');
    const institutionName = splitAt > 0 ? title.slice(0, splitAt).trim() : 'Nature Careers';
    const jobTitle = splitAt > 0 ? title.slice(splitAt + 1).trim() : title;
    const published = pubDate ? new Date(pubDate) : new Date();
    items.push({
      title: jobTitle.slice(0, 250),
      institutionName: institutionName.slice(0, 200),
      description: description.slice(0, 10000),
      link,
      published: Number.isNaN(published.getTime()) ? new Date() : published,
      type: typeFor(`${title} ${description}`),
      field: fieldFor(`${title} ${description}`),
      country: countryFor(`${title} ${description}`)
    });
  }
  return items;
}

async function ensureInstitution(connection, item) {
  const [existing] = await connection.execute(
    'SELECT id FROM research_institutions WHERE name = ? LIMIT 1',
    [item.institutionName]
  );
  if (existing[0]) return existing[0].id;

  const id = crypto.randomUUID();
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  await connection.execute(
    `INSERT INTO research_institutions
     (id, name, country, city, website, about, verified, created_by, created_at, updated_at)
     VALUES (?, ?, ?, NULL, NULL, NULL, 1, NULL, ?, ?)`,
    [id, item.institutionName, item.country, timestamp, timestamp]
  );
  return id;
}

async function main() {
  const response = await fetch(FEED, { headers: { 'User-Agent': 'JoBridge-Research-Importer/1.0' } });
  if (!response.ok) throw new Error(`RSS HTTP ${response.status}`);
  const xml = await response.text();
  const items = parseItems(xml);
  if (!items.length) throw new Error('RSS içinde item bulunamadı');

  const connection = await pool.getConnection();
  let created = 0;
  let updated = 0;
  try {
    await connection.beginTransaction();
    for (const item of items) {
      const institutionId = await ensureInstitution(connection, item);
      const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
      const [existing] = await connection.execute(
        "SELECT id FROM research_opportunities WHERE official_url = ? AND source = 'nature' LIMIT 1",
        [item.link]
      );
      if (existing[0]) {
        await connection.execute(
          `UPDATE research_opportunities
           SET title = ?, type = ?, field = ?, country = ?, description = ?, verified = 1,
               status = 'open', updated_at = ?
           WHERE id = ?`,
          [item.title, item.type, item.field, item.country, item.description, timestamp, existing[0].id]
        );
        updated += 1;
      } else {
        await connection.execute(
          `INSERT INTO research_opportunities
           (id, institution_id, lab_id, created_by, title, type, field, country, city, remote,
            description, degree_level, language, funding, deadline, official_url, source, verified,
            status, created_at, updated_at)
           VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, NULL, 0, ?, NULL, NULL, NULL, NULL, ?, 'nature', 1, 'open', ?, ?)`,
          [
            crypto.randomUUID(), institutionId, item.title, item.type, item.field, item.country,
            item.description, item.link, timestamp, timestamp
          ]
        );
        created += 1;
      }
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  console.log(JSON.stringify({ source: SOURCE, fetched: items.length, created, updated }, null, 2));
  await pool.end();
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
