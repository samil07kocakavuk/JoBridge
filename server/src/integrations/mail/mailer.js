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

function buildCodeEmailHtml({ lead, codeLabel, code, expiresMinutes, securityNote }) {
  return `
<!DOCTYPE html>
<html lang="tr">
<body style="margin:0;padding:20px 12px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;padding:20px;border:1px solid #e2e8f0;">
    <tr>
      <td>
        <div style="background:#2563eb;border-radius:10px;padding:18px 24px;text-align:center;">
          <span style="color:#ffffff;font-size:24px;font-weight:800;letter-spacing:-0.02em;">JoBridge</span>
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding:26px 12px 10px;font-size:15px;line-height:1.6;color:#0f172a;">
        <p style="margin:0 0 14px;">Merhaba,</p>
        <p style="margin:0 0 22px;">${lead}</p>
        <div style="text-align:center;margin:0 0 22px;">
          <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto;background:#f1f5f9;border:1.5px dashed #2563eb;border-radius:10px;">
            <tr>
              <td style="padding:14px 36px 4px;text-align:center;color:#2563eb;font-size:15px;font-weight:700;">
                ${codeLabel}
              </td>
            </tr>
            <tr>
              <td style="padding:0 36px 14px;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:28px;font-weight:800;letter-spacing:4px;color:#0f172a;">
                ${code}
              </td>
            </tr>
          </table>
        </div>
        <p style="margin:0 0 20px;text-align:center;font-size:12px;color:#64748b;">
          Kod ${expiresMinutes} dakika geçerlidir.
        </p>
      </td>
    </tr>
    <tr>
      <td>
        <div style="background:#0f172a;border-radius:10px;padding:18px 20px;text-align:center;color:#cbd5e1;font-size:12px;line-height:1.6;">
          <div style="color:#ffffff;font-weight:700;font-size:13px;margin-bottom:4px;">JoBridge — Akıllı İstihdam Platformu</div>
          <div>${securityNote}</div>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}

export async function sendVerificationCode({ to, code, expiresMinutes = 10 }) {
  const subject = 'JoBridge e-posta doğrulama kodunuz';
  const text = `JoBridge e-posta doğrulama kodunuz: ${code}\n\nKod ${expiresMinutes} dakika geçerlidir. Bu kodu kimseyle paylaşmayın.`;
  const html = buildCodeEmailHtml({
    lead: 'Aşağıdaki <strong>kodu</strong> kullanarak e-posta adresini doğrulayabilirsin.',
    codeLabel: 'Doğrulama Kodu:',
    code,
    expiresMinutes,
    securityNote: 'Bu kodu kimseyle paylaşmayın.'
  });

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
  } catch {
    throw new AppError('MAIL_SEND_FAILED', 'Doğrulama e-postası gönderilemedi', 502);
  }
}

export async function sendPasswordResetCode({ to, code, expiresMinutes = 10 }) {
  const subject = 'JoBridge şifre sıfırlama kodunuz';
  const text = `JoBridge şifre sıfırlama kodunuz: ${code}\n\nKod ${expiresMinutes} dakika geçerlidir. Bu talebi siz yapmadıysanız bu e-postayı yok sayabilirsiniz.`;
  const html = buildCodeEmailHtml({
    lead: 'Aşağıdaki <strong>kodu</strong> kullanarak şifreni sıfırlayabilirsin.',
    codeLabel: 'Şifre Sıfırlama Kodu:',
    code,
    expiresMinutes,
    securityNote: 'Bu talebi siz yapmadıysanız bu e-postayı yok sayabilirsiniz.'
  });

  if (config.mail.mode === 'console') {
    console.log(`[mail:console] ${to} şifre sıfırlama kodu: ${code}`);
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
  } catch {
    throw new AppError('MAIL_SEND_FAILED', 'Şifre sıfırlama e-postası gönderilemedi', 502);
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
