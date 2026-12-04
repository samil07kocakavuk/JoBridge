import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../.env') });

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 3100),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  jwtSecret: required('JWT_SECRET'),
  soap: {
    port: Number(process.env.SOAP_PORT ?? 8081),
    url: process.env.SOAP_URL ?? 'http://127.0.0.1:8081/cv'
  },
  grpc: {
    port: Number(process.env.GRPC_PORT ?? 50051),
    url: process.env.GRPC_URL ?? '127.0.0.1:50051'
  },
  jooble: {
    baseUrl: process.env.JOOBLE_BASE_URL ?? 'https://tr.jooble.org',
    apiKey: process.env.JOOBLE_API_KEY ?? '',
    dailyLimit: Number(process.env.JOOBLE_DAILY_LIMIT ?? 100)
  },
  db: {
    driver: process.env.DB_DRIVER ?? 'mysql',
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: required('DB_USER'),
    password: process.env.DB_PASSWORD ?? '',
    database: required('DB_NAME'),
    connectionLimit: Number(process.env.DB_POOL_SIZE ?? 10)
  }
};
