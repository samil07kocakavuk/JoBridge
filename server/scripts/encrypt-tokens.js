import { pool } from '../src/db.js';
import { encryptToken, isEncryptedToken } from '../src/lib/token-cipher.js';

const [rows] = await pool.execute(
  'SELECT user_id, refresh_token, access_token FROM user_google_tokens'
);
let updated = 0;

for (const row of rows) {
  if (isEncryptedToken(row.refresh_token) && (!row.access_token || isEncryptedToken(row.access_token))) {
    continue;
  }
  await pool.execute(
    'UPDATE user_google_tokens SET refresh_token = ?, access_token = ? WHERE user_id = ?',
    [
      encryptToken(row.refresh_token),
      row.access_token == null ? null : encryptToken(row.access_token),
      row.user_id
    ]
  );
  updated += 1;
}

await pool.end();
console.log(`Encrypted ${updated} token row(s); ${rows.length} total.`);
