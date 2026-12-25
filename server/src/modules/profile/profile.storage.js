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

const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

const extensions = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

async function readResponseBufferWithLimit(response, maxBytes = MAX_PHOTO_BYTES) {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      await response.body?.cancel?.().catch(() => {});
      throw new AppError('PHOTO_TOO_LARGE', 'Fotoğraf en fazla 3 MB olabilir', 413);
    }
  }

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || !value.byteLength) continue;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new AppError('PHOTO_TOO_LARGE', 'Fotoğraf en fazla 3 MB olabilir', 413);
        }
        chunks.push(Buffer.from(value));
      }
    } finally {
      reader.releaseLock?.();
    }

    return Buffer.concat(chunks, totalBytes);
  }

  const arrayBuffer = await response.arrayBuffer();
  if (arrayBuffer.byteLength > maxBytes) {
    throw new AppError('PHOTO_TOO_LARGE', 'Fotoğraf en fazla 3 MB olabilir', 413);
  }
  return Buffer.from(arrayBuffer);
}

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

export function extractDriveFileId(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl ?? '').trim());
  } catch {
    throw new AppError('INVALID_DRIVE_URL', 'Geçerli bir Google Drive bağlantısı gir', 400);
  }
  if (parsed.protocol !== 'https:' || !['drive.google.com', 'docs.google.com'].includes(parsed.hostname)) {
    throw new AppError('INVALID_DRIVE_URL', 'Yalnızca drive.google.com bağlantıları desteklenir', 400);
  }
  const pathMatch = parsed.pathname.match(/\/(?:file\/d|uc)\/([a-zA-Z0-9_-]{10,120})/);
  const id = pathMatch?.[1] || parsed.searchParams.get('id') || '';
  if (!/^[a-zA-Z0-9_-]{10,120}$/.test(id)) {
    throw new AppError('INVALID_DRIVE_URL', 'Google Drive dosya kimliği okunamadı', 400);
  }
  return id;
}

export async function savePhotoFromDrive(rawUrl) {
  const fileId = extractDriveFileId(rawUrl);
  const downloadUrl = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
  const response = await fetch(downloadUrl, {
    redirect: 'follow',
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) {
    throw new AppError('DRIVE_FETCH_FAILED', 'Google Drive dosyası indirilemedi', 502);
  }
  const contentType = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const ext = extensions[contentType];
  if (!ext) {
    throw new AppError(
      'DRIVE_NOT_IMAGE',
      'Dosya herkese açık bir JPG, PNG veya WEBP görseli değil (Drive paylaşımını "Bağlantıya sahip olan herkes" yapın)',
      400
    );
  }
  const buffer = await readResponseBufferWithLimit(response, MAX_PHOTO_BYTES);
  if (!buffer.byteLength) {
    throw new AppError(
      'DRIVE_NOT_IMAGE',
      'Dosya herkese açık bir JPG, PNG veya WEBP görseli değil (Drive paylaşımını "Bağlantıya sahip olan herkes" yapın)',
      400
    );
  }
  const filename = `${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(uploadDir, filename), buffer);
  return `uploads/profile/${filename}`;
}

export async function savePhotoFromUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl ?? '').trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;

  try {
    const response = await fetch(parsed.toString(), {
      redirect: 'follow',
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return null;

    const contentType = String(response.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!contentType.startsWith('image/')) return null;
    const ext = extensions[contentType];
    if (!ext) return null;

    const buffer = await readResponseBufferWithLimit(response, MAX_PHOTO_BYTES);
    if (!buffer.byteLength) {
      return null;
    }

    const filename = `${crypto.randomUUID()}${ext}`;
    fs.writeFileSync(path.join(uploadDir, filename), buffer);
    return `uploads/profile/${filename}`;
  } catch {
    return null;
  }
}

export function removePhotoFile(pathValue) {
  if (!pathValue) return;
  const target = path.join(uploadDir, path.basename(pathValue));
  try {
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch {
    // Ignore file unlink errors if already removed.
  }
}
