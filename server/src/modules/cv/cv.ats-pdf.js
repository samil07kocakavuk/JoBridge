import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const here = path.dirname(fileURLToPath(import.meta.url));
const fontsDir = path.resolve(here, '../../../assets/fonts');
const REGULAR_FONT = path.join(fontsDir, 'DejaVuSans.ttf');
const BOLD_FONT = path.join(fontsDir, 'DejaVuSans-Bold.ttf');

const PROFICIENCY_LABELS = {
  native: 'Ana dil',
  fluent: 'Akıcı',
  advanced: 'İleri',
  intermediate: 'Orta',
  beginner: 'Başlangıç'
};

function formatMonthRange(start, end, isCurrent) {
  if (!start && !end) return '';
  const right = isCurrent || end === null ? 'Devam ediyor' : end || '';
  if (start && right) return `${start} - ${right}`;
  return start || right;
}

function drawSectionHeading(doc, title) {
  doc.moveDown(0.55);
  const y = doc.y;
  doc.font('BodyBold').fontSize(10.5).fillColor('#111827').text(title.toLocaleUpperCase('tr'), {
    paragraphGap: 2
  });
  const lineY = doc.y + 1;
  doc
    .moveTo(doc.page.margins.left, lineY)
    .lineTo(doc.page.width - doc.page.margins.right, lineY)
    .lineWidth(0.75)
    .strokeColor('#CBD5E1')
    .stroke();
  doc.y = lineY + 6;
  if (y > doc.page.height - doc.page.margins.bottom - 40) {
    doc.addPage();
  }
}

export function renderAtsCvPdfBuffer(atsCv) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 44, bottom: 44, left: 46, right: 46 },
      info: {
        Title: atsCv?.title || atsCv?.name || 'ATS CV',
        Author: atsCv?.name || 'JoBridge'
      }
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    if (fs.existsSync(REGULAR_FONT) && fs.existsSync(BOLD_FONT)) {
      doc.registerFont('Body', REGULAR_FONT);
      doc.registerFont('BodyBold', BOLD_FONT);
    } else {
      doc.registerFont('Body', 'Helvetica');
      doc.registerFont('BodyBold', 'Helvetica-Bold');
    }

    const name = atsCv?.name || 'Aday';
    doc.font('BodyBold').fontSize(18).fillColor('#0F172A').text(name);

    if (atsCv?.headline) {
      doc.moveDown(0.15);
      doc.font('Body').fontSize(11).fillColor('#334155').text(atsCv.headline);
    }

    const contact = atsCv?.contact || {};
    const contactParts = [
      contact.email,
      contact.phone,
      contact.location,
      contact.linkedin,
      contact.github,
      contact.website
    ].filter(Boolean);

    if (contactParts.length) {
      doc.moveDown(0.25);
      doc.font('Body').fontSize(8.8).fillColor('#475569').text(contactParts.join('  |  '));
    }

    if (atsCv?.summary) {
      drawSectionHeading(doc, atsCv.academicSections ? 'Akademik biyografi' : 'Profesyonel Özet');
      doc.font('Body').fontSize(9.5).fillColor('#1E293B').text(atsCv.summary, {
        lineGap: 2.5
      });
    }

    for (const [label, value] of atsCv.academicSections ?? []) {
      if (!value) continue;
      drawSectionHeading(doc, label);
      doc.font('Body').fontSize(9.5).fillColor('#1E293B').text(value, { lineGap: 2.5 });
    }

    if (Array.isArray(atsCv?.skills) && atsCv.skills.length) {
      drawSectionHeading(doc, 'Yetkinlikler');
      doc.font('Body').fontSize(9.5).fillColor('#1E293B').text(atsCv.skills.join(' • '), {
        lineGap: 2.5
      });
    }

    if (Array.isArray(atsCv?.experiences) && atsCv.experiences.length) {
      drawSectionHeading(doc, 'İş Deneyimi');
      for (const exp of atsCv.experiences) {
        const range = formatMonthRange(exp.startDate, exp.endDate, exp.isCurrent);
        const headerLeft = [exp.role, exp.company].filter(Boolean).join(' — ');
        doc.font('BodyBold').fontSize(10).fillColor('#0F172A').text(headerLeft);
        const subParts = [range, exp.location].filter(Boolean);
        if (subParts.length) {
          doc.font('Body').fontSize(8.8).fillColor('#64748B').text(subParts.join('  |  '));
        }
        if (exp.description) {
          doc.moveDown(0.15);
          doc.font('Body').fontSize(9.2).fillColor('#1E293B').text(exp.description, {
            lineGap: 2
          });
        }
        doc.moveDown(0.45);
      }
    }

    if (Array.isArray(atsCv?.education) && atsCv.education.length) {
      drawSectionHeading(doc, 'Eğitim');
      for (const edu of atsCv.education) {
        const range = formatMonthRange(edu.startDate, edu.endDate, edu.isCurrent);
        doc.font('BodyBold').fontSize(10).fillColor('#0F172A').text(edu.school);
        const subParts = [
          [edu.degree, edu.field].filter(Boolean).join(' · '),
          range,
          edu.grade ? `Not: ${edu.grade}` : ''
        ].filter(Boolean);
        if (subParts.length) {
          doc.font('Body').fontSize(8.8).fillColor('#64748B').text(subParts.join('  |  '));
        }
        if (edu.description) {
          doc.moveDown(0.15);
          doc.font('Body').fontSize(9.2).fillColor('#1E293B').text(edu.description, {
            lineGap: 2
          });
        }
        doc.moveDown(0.4);
      }
    }

    if (Array.isArray(atsCv?.projects) && atsCv.projects.length) {
      drawSectionHeading(doc, 'Projeler');
      for (const proj of atsCv.projects) {
        const title = proj.url ? `${proj.name} (${proj.url})` : proj.name;
        doc.font('BodyBold').fontSize(10).fillColor('#0F172A').text(title);
        if (Array.isArray(proj.technologies) && proj.technologies.length) {
          doc.font('Body').fontSize(8.6).fillColor('#64748B').text(`Teknolojiler: ${proj.technologies.join(', ')}`);
        }
        if (proj.description) {
          doc.moveDown(0.15);
          doc.font('Body').fontSize(9.2).fillColor('#1E293B').text(proj.description, {
            lineGap: 2
          });
        }
        doc.moveDown(0.4);
      }
    }

    if (Array.isArray(atsCv?.certificates) && atsCv.certificates.length) {
      drawSectionHeading(doc, 'Sertifikalar');
      for (const cert of atsCv.certificates) {
        const line = [cert.name, cert.issuer, cert.issueDate].filter(Boolean).join(' — ');
        doc.font('Body').fontSize(9.3).fillColor('#1E293B').text(`• ${line}`);
      }
    }

    if (Array.isArray(atsCv?.languages) && atsCv.languages.length) {
      drawSectionHeading(doc, 'Diller');
      const items = atsCv.languages.map(
        (lang) => `${lang.language} (${PROFICIENCY_LABELS[lang.proficiency] ?? lang.proficiency})`
      );
      doc.font('Body').fontSize(9.3).fillColor('#1E293B').text(items.join(' • '));
    }

    doc.end();
  });
}
