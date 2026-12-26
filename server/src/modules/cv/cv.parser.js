import fs from 'node:fs';
import path from 'node:path';
import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';
import { AppError } from '../../lib/errors.js';
import { decodeUploadFilename } from '../../lib/formatters.js';

const MAX_TEXT_LENGTH = 100_000;

function cleanText(value) {
  return String(value ?? '')
    .replaceAll('\u0000', '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

function finish(text, format, pages = null) {
  const cleaned = cleanText(text);
  if (!cleaned) {
    throw new AppError('CV_TEXT_EMPTY', 'Dosyadan okunabilir metin çıkarılamadı', 422);
  }
  return {
    text: cleaned.slice(0, MAX_TEXT_LENGTH),
    truncated: cleaned.length > MAX_TEXT_LENGTH,
    pages,
    format
  };
}

async function parsePdf(data) {
  const parser = new PDFParse({ data });
  try {
    const result = await parser.getText();
    return finish(result.text, 'pdf', Array.isArray(result.pages) ? result.pages.length : null);
  } finally {
    await parser.destroy();
  }
}

export async function extractPdfText(filePath) {
  const data = await fs.promises.readFile(filePath);
  return parsePdf(data);
}

export async function extractCvTextFromBuffer(file) {
  const filename = decodeUploadFilename(file?.originalname);
  const ext = path.extname(filename).toLowerCase();
  const mime = String(file?.mimetype ?? '').toLowerCase();
  const buffer = file?.buffer;
  if (!buffer) {
    throw new AppError('FILE_REQUIRED', 'Dosya gerekli (field: file)', 400);
  }

  try {
    if (mime === 'application/pdf' || ext === '.pdf') {
      return await parsePdf(buffer);
    }
    if (
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      ext === '.docx'
    ) {
      const result = await mammoth.extractRawText({ buffer });
      return finish(result.value, 'docx');
    }
    if (mime === 'text/plain' || ext === '.txt' || ext === '.md') {
      return finish(buffer.toString('utf8'), ext === '.md' ? 'md' : 'txt');
    }
    if (ext === '.doc' || mime === 'application/msword') {
      throw new AppError(
        'UNSUPPORTED_DOC',
        'Eski .doc formatı desteklenmiyor; lütfen PDF veya DOCX yükle',
        415
      );
    }
    throw new AppError('INVALID_FILE_TYPE', 'Desteklenen dosyalar: PDF, DOCX, TXT', 415);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      'CV_PARSE_FAILED',
      'CV dosyası okunamadı. Dosyanın bozuk veya şifreli olmadığından emin olun.',
      422
    );
  }
}
