import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { usersRepository } from '../src/modules/users/users.repository.js';
import { pool } from '../src/db.js';

function readFlag(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const email = String(readFlag('email') ?? process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
const password = String(readFlag('password') ?? process.env.ADMIN_PASSWORD ?? '');
const name = String(readFlag('name') ?? process.env.ADMIN_NAME ?? 'Masa Yöneticisi').trim();

if (!email || !email.includes('@')) {
  console.error('Kullanım: npm run create-admin -- --email admin@example.com --password "GucluSifre123" [--name "Admin"]');
  process.exit(1);
}
if (password.length < 8 || !/\p{L}/u.test(password) || !/\d/.test(password)) {
  console.error('Şifre en az 8 karakter, bir harf ve bir rakam içermeli.');
  process.exit(1);
}

const existing = await usersRepository.findByEmailWithPassword(email);
if (existing) {
  console.error(`Bu e-posta zaten kayıtlı: ${existing.email} (${existing.role})`);
  process.exit(1);
}

const passwordHash = await bcrypt.hash(password, 12);
const user = await usersRepository.createWithPassword({
  id: crypto.randomUUID(),
  email,
  role: 'admin',
  name: name || 'Masa Yöneticisi',
  passwordHash
});

console.log(`Admin oluşturuldu: ${user.email} (${user.id})`);
await pool.end();
