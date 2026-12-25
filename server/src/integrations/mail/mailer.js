import nodemailer from 'nodemailer';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { BRAND_LOGO_CID, BRAND_LOGO_PNG } from './brandLogoPng.js';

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

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildCodeBoxHtml(code) {
  const cleanCode = String(code ?? '').trim();

  // Keep the verification code as one isolated, uninterrupted text node with zero sibling digits.
  return `
    <table role="presentation" border="0" cellspacing="0" cellpadding="0" align="center" style="margin:0 auto;">
      <tr>
        <td align="center" valign="middle" style="padding:14px 24px;background-color:#ffffff;border:1.5px solid #bfdbfe;border-radius:12px;text-align:center;">
          <p style="margin:0;padding:0;text-align:center;"><span style="display:inline-block;padding-left:10px;font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:30px;font-weight:800;line-height:1.25;letter-spacing:10px;color:#0f172a;white-space:nowrap;">${escapeHtml(cleanCode)}</span></p>
        </td>
      </tr>
    </table>`;
}

export function buildBrandedEmailHtml({
  preheader,
  title,
  lead,
  bodyRowsHtml = '',
  securityNote
}) {
  const safePreheader = escapeHtml(preheader || title);
  const safeTitle = escapeHtml(title);
  const safeLead = escapeHtml(lead);
  const safeSecurityNote = escapeHtml(securityNote);

  return `
<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} · JoBridge</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${safePreheader}</div>
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="width:100%;background-color:#f1f5f9;">
    <tr>
      <td align="center" style="padding:36px 14px;">
        <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width:520px;width:100%;margin:0 auto;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;box-shadow:0 6px 24px rgba(15,23,42,0.06);">
          <tr>
            <td align="center" style="padding:32px 28px 14px;">
              <table role="presentation" border="0" cellspacing="0" cellpadding="0" align="center" style="margin:0 auto;">
                <tr>
                  <td width="30" height="30" align="center" valign="middle" style="width:30px;height:30px;background-color:transparent;line-height:0;font-size:0;padding:0;">
                    <img src="cid:${BRAND_LOGO_CID}" width="30" height="30" alt="" style="display:block;width:30px;height:30px;border:0;outline:none;text-decoration:none;background-color:transparent;" />
                  </td>
                  <td width="9" style="width:9px;font-size:0;line-height:0;">&nbsp;</td>
                  <td valign="middle" style="font-size:21px;font-weight:800;line-height:1.1;letter-spacing:-0.03em;color:#0f172a;">
                    Jo<span style="color:#2563eb;">Bridge</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:8px 28px 6px;">
              <h1 style="margin:0;font-size:22px;font-weight:800;line-height:1.3;letter-spacing:-0.02em;color:#0f172a;text-align:center;">
                ${safeTitle}
              </h1>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:4px 32px 22px;">
              <p style="margin:0;font-size:15px;line-height:1.6;color:#334155;text-align:center;">
                ${safeLead}
              </p>
            </td>
          </tr>${bodyRowsHtml}
          ${
            safeSecurityNote
              ? `<tr>
            <td align="center" style="padding:0 32px 24px;">
              <p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;text-align:center;">
                ${safeSecurityNote}
              </p>
            </td>
          </tr>`
              : ''
          }
          <tr>
            <td style="padding:0 28px;">
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="border-top:1px solid #e2e8f0;font-size:0;line-height:0;height:1px;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:18px 28px 26px;font-size:12px;line-height:1.6;color:#94a3b8;text-align:center;">
              <div style="font-weight:700;color:#475569;margin-bottom:2px;">JoBridge · Yetenek ve Kariyer Köprüsü</div>
              <div>Bu e-posta otomatik olarak gönderildi, lütfen yanıtlama.</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}

export function buildCodeEmailHtml({
  preheader,
  title,
  lead,
  codeLabel,
  code,
  expiresMinutes = 10,
  securityNote
}) {
  const safeCodeLabel = escapeHtml(codeLabel);
  const codeBox = buildCodeBoxHtml(code);
  const expiryText = `Bu kod ${expiresMinutes} dakika geçerlidir.`;
  const combinedNote = [expiryText, securityNote].filter(Boolean).join(' ');

  const bodyRowsHtml = `
          <tr>
            <td align="center" style="padding:0 24px 20px;">
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="width:100%;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;">
                <tr>
                  <td align="center" style="padding:18px 14px 12px;font-size:12px;font-weight:700;letter-spacing:0.04em;color:#2563eb;text-align:center;">
                    ${safeCodeLabel}
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:0 12px;">
                    ${codeBox}
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:14px 16px 18px;font-size:13px;line-height:1.5;color:#64748b;text-align:center;">
                    Tek kullanımlık doğrulama kodu
                  </td>
                </tr>
              </table>
            </td>
          </tr>`;

  return buildBrandedEmailHtml({
    preheader: preheader || `${codeLabel}: ${code}`,
    title,
    lead,
    bodyRowsHtml,
    securityNote: combinedNote
  });
}

export function buildDataExportEmailHtml({ name, filename = 'jobridge-verilerim.pdf' }) {
  const greeting = name ? `Merhaba ${name},` : 'Merhaba,';
  const bodyRowsHtml = `
          <tr>
            <td align="center" style="padding:0 24px 20px;">
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="width:100%;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;">
                <tr>
                  <td align="center" style="padding:18px 16px 10px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#2563eb;text-align:center;">
                    Ek Dosya
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:0 16px;">
                    <table role="presentation" border="0" cellspacing="0" cellpadding="0" align="center" style="margin:0 auto;">
                      <tr>
                        <td align="center" style="padding:10px 18px;background-color:#ffffff;border:1.5px solid #bfdbfe;border-radius:10px;font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:13px;font-weight:700;color:#0f172a;text-align:center;">
                          ${escapeHtml(filename)}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:12px 16px 18px;font-size:13px;line-height:1.5;color:#64748b;text-align:center;">
                    Raporu e-posta ekinden indirip güvenli biçimde görüntüleyebilirsin.
                  </td>
                </tr>
              </table>
            </td>
          </tr>`;

  return buildBrandedEmailHtml({
    preheader: `JoBridge kişisel veri raporun (${filename}) hazır ve ekte yer alıyor.`,
    title: 'Kişisel veri raporun hazır',
    lead: `${greeting} Talebin üzerine JoBridge hesabına ait veriler PDF olarak hazırlanıp ekte gönderildi.`,
    bodyRowsHtml,
    securityNote: 'Bu talebi sen yapmadıysan hesap güvenliğini kontrol etmeni ve şifreni güncellemeni öneririz.'
  });
}

export async function deliverEmail({
  to,
  subject,
  text,
  html,
  headers,
  attachments,
  consoleMessage,
  failureMessage = 'E-posta gönderilemedi'
}) {
  if (config.mail.mode === 'console') {
    console.log(consoleMessage || `[mail:console] ${to}: ${subject}`);
    return { sent: true, mode: 'console' };
  }

  const transport = getTransporter();
  const hasBrandLogo = typeof html === 'string' && html.includes(`cid:${BRAND_LOGO_CID}`);
  const mergedAttachments = [
    ...(attachments?.length ? attachments : []),
    ...(hasBrandLogo
      ? [
          {
            filename: 'jobridge-logo.png',
            content: BRAND_LOGO_PNG,
            contentType: 'image/png',
            cid: BRAND_LOGO_CID,
            contentDisposition: 'inline'
          }
        ]
      : [])
  ];

  try {
    await transport.sendMail({
      from: config.mail.from,
      to,
      subject,
      text,
      html,
      ...(headers ? { headers } : {}),
      ...(mergedAttachments.length ? { attachments: mergedAttachments } : {})
    });
    return { sent: true, mode: 'smtp' };
  } catch {
    throw new AppError('MAIL_SEND_FAILED', failureMessage, 502);
  }
}

async function sendCodeEmail({
  to,
  subject,
  preheader,
  title,
  lead,
  codeLabel,
  code,
  expiresMinutes,
  textSummary,
  securityNote,
  consoleMessage,
  failureMessage
}) {
  const cleanCode = String(code ?? '').trim();
  const text = [
    title,
    '',
    `${textSummary}:`,
    '',
    cleanCode,
    '',
    lead,
    `Bu kod ${expiresMinutes} dakika geçerlidir.`,
    '',
    securityNote
  ].join('\n');
  const html = buildCodeEmailHtml({
    preheader,
    title,
    lead,
    codeLabel,
    code: cleanCode,
    expiresMinutes,
    securityNote
  });

  return deliverEmail({
    to,
    subject,
    text,
    html,
    headers: {
      'Auto-Submitted': 'auto-generated',
      'X-Auto-Response-Suppress': 'OOF, DR, RN, NRN, AutoReply'
    },
    consoleMessage,
    failureMessage
  });
}

export async function sendVerificationCode({ to, code, expiresMinutes = 10 }) {
  return sendCodeEmail({
    to,
    subject: `Doğrulama kodun: ${code} — JoBridge`,
    preheader: `Doğrulama kodun: ${code}`,
    title: 'E-postanı doğrula',
    lead: 'Hesabını doğrulamak ve platformdaki etkileşimlerini açmak için aşağıdaki doğrulama kodunu kullan.',
    codeLabel: 'Doğrulama kodun:',
    code,
    expiresMinutes,
    textSummary: 'Doğrulama kodun',
    securityNote: 'Bu talebi sen yapmadıysan bu e-postayı yok sayabilirsin. Kodunu kimseyle paylaşma.',
    consoleMessage: `[mail:console] ${to} doğrulama kodu: ${code}`,
    failureMessage: 'Doğrulama e-postası gönderilemedi'
  });
}

export async function sendPasswordResetCode({ to, code, expiresMinutes = 10 }) {
  return sendCodeEmail({
    to,
    subject: `Şifre sıfırlama kodun: ${code} — JoBridge`,
    preheader: `Şifre sıfırlama kodun: ${code}`,
    title: 'Şifreni sıfırla',
    lead: 'Şifreni yenilemek için aşağıdaki şifre sıfırlama kodunu kullan.',
    codeLabel: 'Şifre sıfırlama kodun:',
    code,
    expiresMinutes,
    textSummary: 'Şifre sıfırlama kodun',
    securityNote: 'Bu talebi sen yapmadıysan bu e-postayı yok sayabilirsin; mevcut şifren değişmeyecektir.',
    consoleMessage: `[mail:console] ${to} şifre sıfırlama kodu: ${code}`,
    failureMessage: 'Şifre sıfırlama e-postası gönderilemedi'
  });
}

export async function sendAccountDeleteCode({ to, code, expiresMinutes = 10 }) {
  return sendCodeEmail({
    to,
    subject: `Hesap silme kodun: ${code} — JoBridge`,
    preheader: `Hesap silme kodun: ${code}`,
    title: 'Hesap silme doğrulaması',
    lead: 'Hesabını kalıcı olarak silme işlemini onaylamak için aşağıdaki doğrulama kodunu kullan.',
    codeLabel: 'Hesap silme kodun:',
    code,
    expiresMinutes,
    textSummary: 'Hesap silme kodun',
    securityNote: 'Bu talebi sen yapmadıysan şifreni değiştirmeni ve oturumunu kontrol etmeni öneririz.',
    consoleMessage: `[mail:console] ${to} hesap silme kodu: ${code}`,
    failureMessage: 'Hesap silme doğrulama e-postası gönderilemedi'
  });
}

export async function sendDataExportEmail({ to, name, pdfBuffer, filename = 'jobridge-verilerim.pdf' }) {
  const subject = 'JoBridge kişisel veri raporunuz (PDF)';
  const greeting = name ? `Merhaba ${name},` : 'Merhaba,';
  const text = `${greeting}\n\nTalebiniz üzerine JoBridge hesabınıza ait veriler PDF olarak hazırlanıp ekte gönderilmiştir.\n\nİyi günler,\nJoBridge`;
  const html = buildDataExportEmailHtml({ name, filename });

  return deliverEmail({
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
    ],
    consoleMessage: `[mail:console] ${to} veri raporu PDF hazırlandı: ${filename} (${pdfBuffer.length} bytes)`,
    failureMessage: 'Veri raporu e-postası gönderilemedi'
  });
}
