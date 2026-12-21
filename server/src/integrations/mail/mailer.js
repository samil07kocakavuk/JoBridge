import nodemailer from 'nodemailer';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (config.mail.mode !== 'smtp') return null;
  if (!config.mail.host || !config.mail.user || !config.mail.pass) {
    throw new AppError('MAIL_NOT_CONFIGURED', 'SMTP ayarları eksik', 503);
  }
  transporter = nodemailer.createTransport({
    host: config.mail.host,
    port: config.mail.port,
    secure: config.mail.port === 465,
    auth: { user: config.mail.user, pass: config.mail.pass }
  });
  return transporter;
}

export async function sendVerificationCode({ to, code, expiresMinutes = 10 }) {
  const subject = 'JoBridge e-posta doğrulama kodunuz';
  const text = `JoBridge e-posta doğrulama kodunuz: ${code}\n\nKod ${expiresMinutes} dakika geçerlidir. Bu kodu kimseyle paylaşmayın.`;
  const html = `<p>JoBridge e-posta doğrulama kodunuz:</p><p style="font-size:28px;letter-spacing:6px;font-weight:bold">${code}</p><p>Kod ${expiresMinutes} dakika geçerlidir. Bu kodu kimseyle paylaşmayın.</p>`;

  if (config.mail.mode === 'console') {
    console.log(`[mail:console] ${to} doğrulama kodu: ${code}`);
    return { sent: true, mode: 'console' };
  }

  const transport = getTransporter();
  try {
    await transport.sendMail({
      from: config.mail.from,
      to,
      subject,
      text,
      html
    });
    return { sent: true, mode: 'smtp' };
  } catch (error) {
    throw new AppError('MAIL_SEND_FAILED', 'Doğrulama e-postası gönderilemedi', 502);
  }
}

export async function sendDataExportEmail({ to, name, pdfBuffer, filename = 'jobridge-verilerim.pdf' }) {
  const subject = 'JoBridge kişisel veri raporunuz (PDF)';
  const greeting = name ? `Merhaba ${name},` : 'Merhaba,';
  const text = `${greeting}\n\nTalebiniz üzerine JoBridge hesabınıza ait veriler PDF olarak hazırlanıp ekte gönderilmiştir.\n\nİyi günler,\nJoBridge`;
  const html = `<p>${greeting}</p><p>Talebiniz üzerine JoBridge hesabınıza ait veriler PDF olarak hazırlanıp ekte gönderilmiştir.</p><p>İyi günler,<br/>JoBridge</p>`;

  if (config.mail.mode === 'console') {
    console.log(`[mail:console] ${to} veri raporu PDF hazırlandı: ${filename} (${pdfBuffer.length} bytes)`);
    return { sent: true, mode: 'console' };
  }

  const transport = getTransporter();
  try {
    await transport.sendMail({
      from: config.mail.from,
      to,
      subject,
      text,
      html,
      attachments: [
        {
          filename,
          content: pdfBuffer,
          contentType: 'application/pdf'
        }
      ]
    });
    return { sent: true, mode: 'smtp' };
  } catch (error) {
    throw new AppError('MAIL_SEND_FAILED', 'Veri raporu e-postası gönderilemedi', 502);
  }
}
