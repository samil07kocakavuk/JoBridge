import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { AppError } from '../../lib/errors.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '../../..');
const uploadDir = path.resolve(serverRoot, 'uploads/profile');
fs.mkdirSync(uploadDir, { recursive: true });

const extensions = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = extensions[file.mimetype] || path.extname(file.originalname || '').toLowerCase();
    cb(null, `${crypto.randomUUID()}${ext}`);
  }
});

export const profilePhotoUpload = multer({
  storage,
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!extensions[file.mimetype]) {
      return cb(new AppError('INVALID_PHOTO_TYPE', 'Sadece JPG, PNG veya WEBP yükle', 415));
    }
    return cb(null, true);
  }
});

export function photoUrlFor(pathValue) {
  if (!pathValue) return '';
  return `/uploads/profile/${path.basename(pathValue)}`;
}

export async function removePhotoFile(pathValue) {
  if (!pathValue) return;
  await fs.promises.unlink(path.resolve(serverRoot, pathValue)).catch(() => {});
}
