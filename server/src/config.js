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

function parseOrigins(raw) {
  const list = (raw ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  for (const origin of [...list]) {
    if (origin.includes('localhost')) {
      const alt = origin.replace('localhost', '127.0.0.1');
      if (!list.includes(alt)) list.push(alt);
    } else if (origin.includes('127.0.0.1')) {
      const alt = origin.replace('127.0.0.1', 'localhost');
      if (!list.includes(alt)) list.push(alt);
    }
  }

  return list;
}

export const config = {
  port: Number(process.env.PORT ?? 3100),
  corsOrigin: parseOrigins(process.env.CORS_ORIGIN),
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
  google: {
    clientId: (process.env.GOOGLE_CLIENT_ID ?? '').trim(),
    clientSecret: (process.env.GOOGLE_CLIENT_SECRET ?? '').trim(),
    redirectUri: (
      process.env.GOOGLE_REDIRECT_URI ?? 'http://localhost:3100/auth/google/callback'
    ).trim()
  },
  mail: {
    mode: (process.env.MAIL_MODE ?? 'console').trim().toLowerCase(),
    from: (process.env.MAIL_FROM ?? 'JoBridge <no-reply@jobbridge.local>').trim(),
    host: (process.env.SMTP_HOST ?? '').trim(),
    port: Number(process.env.SMTP_PORT ?? 587),
    user: (process.env.SMTP_USER ?? '').trim(),
    pass: (process.env.SMTP_PASS ?? '').trim()
  },
  security: {
    tokenEncryptionKey: (process.env.TOKEN_ENCRYPTION_KEY ?? '').trim()
  },
  gemini: {
    apiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
    model: (process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite').trim(),
    fallbackModel: (process.env.GEMINI_FALLBACK_MODEL ?? 'gemini-flash-lite-latest').trim(),
    baseUrl: (process.env.GEMINI_BASE_URL ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '')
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
