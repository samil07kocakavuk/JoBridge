import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { AppError } from '../../lib/errors.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '../../..');
const uploadDir = path.resolve(serverRoot, 'uploads/cv');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}.pdf`)
});

export const cvUpload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype !== 'application/pdf') {
      return cb(new AppError('INVALID_FILE_TYPE', 'Only PDF files are allowed', 400));
    }
    return cb(null, true);
  }
});

const importExtensions = new Set(['.pdf', '.docx', '.txt', '.md']);
const importMimeTypes = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain'
]);

import { decodeUploadFilename } from '../../lib/formatters.js';

export const cvImportUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8_000_000, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname ?? '').toLowerCase();
    if (!importExtensions.has(ext) && !importMimeTypes.has(file.mimetype)) {
      return cb(new AppError('INVALID_FILE_TYPE', 'Desteklenen dosyalar: PDF, DOCX, TXT', 415));
    }
    return cb(null, true);
  }
});

export async function describeFile(file) {
  const bytes = await fs.promises.readFile(file.path);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');

  return {
    originalName: decodeUploadFilename(file.originalname),
    storedName: file.filename,
    path: path.relative(serverRoot, file.path).replaceAll('\\', '/'),
    mimeType: file.mimetype,
    size: file.size,
    sha256
  };
}

export async function removeFile(file) {
  if (!file?.path) return;
  await fs.promises.unlink(file.path).catch(() => {});
}
