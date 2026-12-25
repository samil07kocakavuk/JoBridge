import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { usersRepository } from '../users/users.repository.js';
import { profileService } from '../profile/profile.service.js';
import { cvRepository } from '../cv/cv.repository.js';
import { applicationsRepository } from '../applications/applications.repository.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const bundledFontsDir = path.resolve(here, '../../../assets/fonts');

function resolveFontPath(bundledName, systemFallbacks) {
  const candidates = [path.join(bundledFontsDir, bundledName), ...systemFallbacks];
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

const FONT_REGULAR = resolveFontPath('DejaVuSans.ttf', [
  '/usr/share/fonts/TTF/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
]);
const FONT_BOLD = resolveFontPath('DejaVuSans-Bold.ttf', [
  '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
]);

function safeText(value) {
  if (value === null || value === undefined || value === '') return '—';
  return String(value);
}

function buildPdfBuffer(buildFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    if (FONT_REGULAR) doc.registerFont('Body', FONT_REGULAR);
    if (FONT_BOLD) doc.registerFont('Heading', FONT_BOLD);

    const regularFont = FONT_REGULAR ? 'Body' : 'Helvetica';
    const boldFont = FONT_BOLD ? 'Heading' : 'Helvetica-Bold';

    buildFn(doc, { regularFont, boldFont });
    doc.end();
  });
}

function writeSectionTitle(doc, title, boldFont) {
  doc.moveDown(0.8);
  doc.font(boldFont).fontSize(13).fillColor('#111827').text(title);
  const y = doc.y + 3;
  doc.moveTo(48, y).lineTo(547, y).strokeColor('#d1d5db').lineWidth(0.8).stroke();
  doc.moveDown(0.5);
}

function writeKeyValue(doc, label, value, { regularFont, boldFont }) {
  doc.font(boldFont).fontSize(9.5).fillColor('#374151').text(`${label}: `, { continued: true });
  doc.font(regularFont).fontSize(9.5).fillColor('#111827').text(safeText(value));
}

export async function generateUserDataPdf(userId) {
  const user = await usersRepository.findById(userId);
  if (!user) return null;

  let profile = null;
  let cvs = [];
  let applications = [];

  if (user.role === 'candidate') {
    const [p, c, a] = await Promise.all([
      profileService.getProfile(userId).catch(() => null),
      cvRepository.listByCandidate(userId).catch(() => []),
      applicationsRepository.listByCandidate(userId).catch(() => [])
    ]);
    profile = p;
    cvs = Array.isArray(c) ? c : [];
    applications = Array.isArray(a) ? a : [];
  }

  const buffer = await buildPdfBuffer((doc, fonts) => {
    const { regularFont, boldFont } = fonts;

    doc.font(boldFont).fontSize(18).fillColor('#0f172a').text('JoBridge — Kişisel Veri Raporu');
    doc.moveDown(0.2);
    doc
      .font(regularFont)
      .fontSize(9)
      .fillColor('#6b7280')
      .text(`Oluşturulma Tarihi: ${new Date().toISOString()}`);

    writeSectionTitle(doc, 'Hesap Bilgileri', boldFont);
    writeKeyValue(doc, 'Ad Soyad', user.name, fonts);
    writeKeyValue(doc, 'E-posta', user.email, fonts);
    writeKeyValue(doc, 'Rol', user.role, fonts);
    writeKeyValue(doc, 'E-posta Doğrulama', user.emailVerified ? 'Doğrulandı' : 'Doğrulanmadı', fonts);
    writeKeyValue(doc, 'Giriş Yöntemi', user.authProvider === 'google' ? 'Google' : 'E-posta ve Şifre', fonts);
    writeKeyValue(doc, 'Kayıt Tarihi', user.createdAt, fonts);

    if (profile) {
      writeSectionTitle(doc, 'Profil & İletişim', boldFont);
      writeKeyValue(doc, 'Ad', profile.firstName, fonts);
      writeKeyValue(doc, 'İkinci Ad', profile.additionalName, fonts);
      writeKeyValue(doc, 'Soyad', profile.lastName, fonts);
      writeKeyValue(doc, 'Başlık', profile.headline, fonts);
      writeKeyValue(doc, 'Sektör', profile.industry, fonts);
      writeKeyValue(doc, 'Özet', profile.summary, fonts);
      writeKeyValue(doc, 'Telefon', profile.phone, fonts);
      writeKeyValue(doc, 'Doğum Tarihi', profile.birthday, fonts);
      writeKeyValue(doc, 'Ülke', profile.country, fonts);
      writeKeyValue(doc, 'Bölge', profile.region, fonts);
      writeKeyValue(doc, 'Şehir', profile.city, fonts);
      writeKeyValue(doc, 'İlçe', profile.district, fonts);
      writeKeyValue(doc, 'Posta Kodu', profile.postalCode, fonts);
      writeKeyValue(doc, 'Açık Adres', profile.address, fonts);
      writeKeyValue(doc, 'Web Sitesi', profile.websiteUrl, fonts);
      writeKeyValue(doc, 'GitHub', profile.githubUrl, fonts);
      writeKeyValue(doc, 'LinkedIn', profile.linkedinUrl, fonts);
      writeKeyValue(doc, 'Profil URL', profile.profileSlug ? `jobridge.com/${profile.profileSlug}` : '—', fonts);

      writeSectionTitle(doc, `Deneyimler (${profile.experiences?.length ?? 0})`, boldFont);
      if (!profile.experiences?.length) {
        doc.font(regularFont).fontSize(9.5).fillColor('#6b7280').text('Kayıtlı iş deneyimi yok.');
      } else {
        for (const exp of profile.experiences) {
          doc.font(boldFont).fontSize(10).fillColor('#111827').text(`${safeText(exp.title)} — ${safeText(exp.company)}`);
          doc
            .font(regularFont)
            .fontSize(9)
            .fillColor('#4b5563')
            .text(
              `${safeText(exp.startMonth)} / ${exp.isCurrent ? 'Devam ediyor' : safeText(exp.endMonth)} · ${safeText(exp.location)}`
            );
          if (exp.description) {
            doc.font(regularFont).fontSize(9).fillColor('#1f2937').text(exp.description);
          }
          doc.moveDown(0.4);
        }
      }

      writeSectionTitle(doc, `Eğitimler (${profile.educations?.length ?? 0})`, boldFont);
      if (!profile.educations?.length) {
        doc.font(regularFont).fontSize(9.5).fillColor('#6b7280').text('Kayıtlı eğitim bilgisi yok.');
      } else {
        for (const edu of profile.educations) {
          doc.font(boldFont).fontSize(10).fillColor('#111827').text(safeText(edu.school));
          doc
            .font(regularFont)
            .fontSize(9)
            .fillColor('#4b5563')
            .text(
              `${safeText(edu.degree)} · ${safeText(edu.fieldOfStudy)} · ${safeText(edu.startMonth)} / ${
                edu.isCurrent ? 'Devam ediyor' : safeText(edu.endMonth)
              }${edu.grade ? ` · Not: ${edu.grade}` : ''}`
            );
          if (edu.description) {
            doc.font(regularFont).fontSize(9).fillColor('#1f2937').text(edu.description);
          }
          doc.moveDown(0.4);
        }
      }
    }

    if (user.role === 'candidate') {
      writeSectionTitle(doc, `Özgeçmişler / CV'ler (${cvs.length})`, boldFont);
      if (!cvs.length) {
        doc.font(regularFont).fontSize(9.5).fillColor('#6b7280').text('Kayıtlı CV yok.');
      } else {
        for (const cv of cvs) {
          doc.font(boldFont).fontSize(10).fillColor('#111827').text(safeText(cv.title));
          doc
            .font(regularFont)
            .fontSize(9)
            .fillColor('#4b5563')
            .text(`Yetenekler: ${(cv.skills || []).join(', ') || '—'} · Güncelleme: ${safeText(cv.updatedAt)}`);
          doc.moveDown(0.35);
        }
      }

      writeSectionTitle(doc, `Başvurular (${applications.length})`, boldFont);
      if (!applications.length) {
        doc.font(regularFont).fontSize(9.5).fillColor('#6b7280').text('Kayıtlı iş başvurusu yok.');
      } else {
        for (const app of applications) {
          doc
            .font(boldFont)
            .fontSize(9.5)
            .fillColor('#111827')
            .text(`${safeText(app.jobTitle || app.jobId)} (${safeText(app.status)})`);
          doc
            .font(regularFont)
            .fontSize(9)
            .fillColor('#4b5563')
            .text(`Tarih: ${safeText(app.createdAt)}${app.matchScore != null ? ` · Uyum: %${app.matchScore}` : ''}`);
          doc.moveDown(0.3);
        }
      }
    }
  });

  return { user, buffer };
}
