import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { config } from '../src/config.js';

const optional = process.argv.includes('--optional');
const here = path.dirname(fileURLToPath(import.meta.url));
const rolesPath = path.resolve(here, '../../db/security/roles.sql');
const ROLES = ['role_candidate', 'role_employer', 'role_bi'];

if (!/^[a-zA-Z0-9_]+$/.test(config.db.database)) {
  console.error(`Invalid database name: ${config.db.database}`);
  process.exit(1);
}

let connection;

try {
  const rawSql = await fs.readFile(rolesPath, 'utf8');
  const sql = rawSql.replaceAll('employment_oltp.', `${config.db.database}.`);

  connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: process.env.DB_ADMIN_USER || 'root',
    password: process.env.DB_ADMIN_PASSWORD ?? process.env.MYSQL_ROOT_PASSWORD ?? '',
    database: config.db.database,
    multipleStatements: true
  });

  await connection.query(sql);

  for (const role of ROLES) {
    const [grants] = await connection.query(`SHOW GRANTS FOR '${role}'`);
    console.log(`Applied ${role} (${grants.length} grant row(s))`);
  }
} catch (error) {
  if (optional) {
    console.warn('Skipping DB roles setup (--optional):', error.message);
    process.exit(0);
  }
  console.error('Failed to apply DB roles:', error.message);
  process.exit(1);
} finally {
  if (connection) {
    await connection.end().catch(() => {});
  }
}
