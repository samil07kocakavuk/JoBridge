import { config } from '../src/config.js';
import { sendVerificationCode } from '../src/integrations/mail/mailer.js';

const to = process.argv[2] || process.env.TEST_MAIL_TO;
if (!to || !to.includes('@')) {
  console.error('Kullanım: node scripts/test-mail.js alici@example.com');
  process.exit(1);
}
if (config.mail.mode !== 'smtp') {
  console.error('MAIL_MODE=smtp olmalı. Şu an:', config.mail.mode);
  process.exit(1);
}
try {
  const result = await sendVerificationCode({ to, code: '123456', expiresMinutes: 10 });
  console.log('Test maili gönderildi:', result.mode, to);
  process.exit(0);
} catch (error) {
  console.error('Test maili gönderilemedi:', error.message);
  process.exit(1);
}
