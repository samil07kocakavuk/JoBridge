import mysql from 'mysql2/promise';
import { config } from './config.js';

export const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: config.db.connectionLimit,
  queueLimit: 0,
  charset: 'utf8mb4_0900_ai_ci',
  timezone: 'Z'
});

export async function pingDb() {
  const [rows] = await pool.query(
    'SELECT VERSION() AS version, DATABASE() AS database_name, NOW() AS server_time'
  );
  return rows[0];
}
