import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import { AppError } from '../../lib/errors.js';
import {
  certificateSchema,
  drivePhotoSchema,
  educationSchema,
  experienceSchema,
  languageSchema,
  profileUpdateSchema,
  projectSchema,
  skillsUpdateSchema
} from './profile.schemas.js';
import { profileService } from './profile.service.js';
import { profilePhotoUpload, removePhotoFile, savePhotoFromDrive } from './profile.storage.js';
import { buildAtsCvFromProfile, syncProfileToDefaultCv } from '../cv/cv.profile-sync.js';
import { renderAtsCvPdfBuffer } from '../cv/cv.ats-pdf.js';
import { cvImportUpload, cvUpload, describeFile, removeFile } from '../cv/cv.storage.js';
import { extractCvTextFromBuffer, extractPdfText } from '../cv/cv.parser.js';
import { prefillCvFromText } from '../cv/cv.prefill.js';
import { previewCvWithGemini } from '../cv/cv.ai.service.js';
import * as cvService from '../cv/cv.service.js';
import { isGeminiConfigured } from '../../integrations/gemini/client.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '../../..');

const router = Router();

router.get(
  '/',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const profile = await profileService.getProfile(req.user.sub);
    if (!profile) throw new AppError('PROFILE_NOT_FOUND', 'Aday profili bulunamadı', 404);
    res.json({ data: profile });
  })
);

router.post(
  '/photo',
  requireAuth,
  requireRole('candidate'),
  profilePhotoUpload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'original', maxCount: 1 }
  ]),
  asyncHandler(async (req, res) => {
    const photoFile = req.files?.photo?.[0] ?? req.file;
    const originalFile = req.files?.original?.[0] ?? null;
    if (!photoFile) throw new AppError('PHOTO_REQUIRED', 'Fotoğraf gerekli (field: photo)', 400);

    const current = await profileService.getProfile(req.user.sub);
    const nextPhoto = `uploads/profile/${photoFile.filename}`;
    const nextOriginal = originalFile ? `uploads/profile/${originalFile.filename}` : undefined;
    const profile = await profileService.setPhoto(req.user.sub, nextPhoto, nextOriginal);

    if (current?.photoUrl && current.photoUrl !== current.photoOriginalUrl) {
      removePhotoFile(current.photoUrl);
    }
    if (originalFile && current?.photoOriginalUrl) {
      removePhotoFile(current.photoOriginalUrl);
    }
    res.status(201).json({ data: profile });
  })
);

router.post(
  '/photo/drive',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const { url } = drivePhotoSchema.parse(req.body ?? {});
    const relativePath = await savePhotoFromDrive(url);
    const current = await profileService.getProfile(req.user.sub);
    const profile = await profileService.setPhoto(req.user.sub, relativePath, relativePath);
    if (current?.photoUrl) removePhotoFile(current.photoUrl);
    if (current?.photoOriginalUrl && current.photoOriginalUrl !== current.photoUrl) {
      removePhotoFile(current.photoOriginalUrl);
    }
    res.status(201).json({ data: profile });
  })
);

router.delete(
  '/photo',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const current = await profileService.getProfile(req.user.sub);
    if (current?.photoUrl) removePhotoFile(current.photoUrl);
    if (current?.photoOriginalUrl && current.photoOriginalUrl !== current.photoUrl) {
      removePhotoFile(current.photoOriginalUrl);
    }
    const profile = await profileService.setPhoto(req.user.sub, null);
    res.json({ data: profile });
  })
);

router.patch(
  '/',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = profileUpdateSchema.parse(req.body ?? {});
    const profile = await profileService.updateProfile(req.user.sub, input);
    if (!profile) throw new AppError('PROFILE_NOT_FOUND', 'Aday profili bulunamadı', 404);
    res.json({ data: profile });
  })
);

router.post(
  '/experiences',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = experienceSchema.parse(req.body ?? {});
    const profile = await profileService.createExperience(req.user.sub, input);
    res.status(201).json({ data: profile });
  })
);

router.patch(
  '/experiences/:expId',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = experienceSchema.parse(req.body ?? {});
    const profile = await profileService.updateExperience(req.user.sub, req.params.expId, input);
    res.json({ data: profile });
  })
);

router.delete(
  '/experiences/:expId',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const profile = await profileService.deleteExperience(req.user.sub, req.params.expId);
    res.json({ data: profile });
  })
);

router.post(
  '/educations',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = educationSchema.parse(req.body ?? {});
    const profile = await profileService.createEducation(req.user.sub, input);
    res.status(201).json({ data: profile });
  })
);

router.patch(
  '/educations/:eduId',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = educationSchema.parse(req.body ?? {});
    const profile = await profileService.updateEducation(req.user.sub, req.params.eduId, input);
    res.json({ data: profile });
  })
);

router.delete(
  '/educations/:eduId',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const profile = await profileService.deleteEducation(req.user.sub, req.params.eduId);
    res.json({ data: profile });
  })
);

router.put(
  '/skills',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = skillsUpdateSchema.parse(req.body ?? {});
    const profile = await profileService.updateSkills(req.user.sub, input.skills);
    res.json({ data: profile });
  })
);

router.post(
  '/projects',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = projectSchema.parse(req.body ?? {});
    const profile = await profileService.createProject(req.user.sub, input);
    res.status(201).json({ data: profile });
  })
);

router.patch(
  '/projects/:projectId',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = projectSchema.parse(req.body ?? {});
    const profile = await profileService.updateProject(req.user.sub, req.params.projectId, input);
    res.json({ data: profile });
  })
);

router.delete(
  '/projects/:projectId',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const profile = await profileService.deleteProject(req.user.sub, req.params.projectId);
    res.json({ data: profile });
  })
);

router.post(
  '/certificates',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = certificateSchema.parse(req.body ?? {});
    const profile = await profileService.createCertificate(req.user.sub, input);
    res.status(201).json({ data: profile });
  })
);

router.patch(
  '/certificates/:certId',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = certificateSchema.parse(req.body ?? {});
    const profile = await profileService.updateCertificate(req.user.sub, req.params.certId, input);
    res.json({ data: profile });
  })
);

router.delete(
  '/certificates/:certId',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const profile = await profileService.deleteCertificate(req.user.sub, req.params.certId);
    res.json({ data: profile });
  })
);

router.post(
  '/languages',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = languageSchema.parse(req.body ?? {});
    const profile = await profileService.createLanguage(req.user.sub, input);
    res.status(201).json({ data: profile });
  })
);

router.patch(
  '/languages/:langId',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = languageSchema.parse(req.body ?? {});
    const profile = await profileService.updateLanguage(req.user.sub, req.params.langId, input);
    res.json({ data: profile });
  })
);

router.delete(
  '/languages/:langId',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const profile = await profileService.deleteLanguage(req.user.sub, req.params.langId);
    res.json({ data: profile });
  })
);

router.get(
  '/cv',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const profile = await profileService.getProfile(req.user.sub);
    if (!profile) throw new AppError('PROFILE_NOT_FOUND', 'Aday profili bulunamadı', 404);
    const cvRecord = await syncProfileToDefaultCv(req.user.sub, profile);
    const atsCv = buildAtsCvFromProfile(profile);
    res.json({ data: { cvId: cvRecord?.id ?? null, cv: cvRecord, atsCv } });
  })
);

router.get(
  '/cv/pdf',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const profile = await profileService.getProfile(req.user.sub);
    if (!profile) throw new AppError('PROFILE_NOT_FOUND', 'Aday profili bulunamadı', 404);
    const customTitle = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 120) : '';
    const customHeadline = typeof req.query.headline === 'string' ? req.query.headline.trim().slice(0, 200) : undefined;
    const atsCv = buildAtsCvFromProfile(profile, {
      ...(customTitle ? { title: customTitle } : {}),
      ...(customHeadline !== undefined ? { headline: customHeadline } : {})
    });
    const pdf = await renderAtsCvPdfBuffer(atsCv);
    const baseName = customTitle || profile.profileSlug || 'jobridge-cv';
    const safeName = baseName.replace(/[^a-zA-Z0-9_-]/g, '-');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${safeName}.pdf"`);
    res.send(pdf);
  })
);

router.post(
  '/cv/import',
  requireAuth,
  requireRole('candidate'),
  cvImportUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('FILE_REQUIRED', 'Dosya gerekli (field: file)', 400);
    }

    let parsed;
    if (isGeminiConfigured()) {
      try {
        parsed = await previewCvWithGemini(req.file);
      } catch (err) {
        if (err?.code === 'CV_TEXT_TOO_SHORT') throw err;
        const extracted = await extractCvTextFromBuffer(req.file);
        if (extracted.text.length < 20) {
          throw new AppError('CV_TEXT_TOO_SHORT', 'CV metni ayrıştırmak için çok kısa', 422);
        }
        parsed = {
          ...prefillCvFromText(extracted.text),
          meta: { source: 'heuristic', format: extracted.format, fallbackFrom: err?.code ?? 'gemini_error' }
        };
      }
    } else {
      const extracted = await extractCvTextFromBuffer(req.file);
      if (extracted.text.length < 20) {
        throw new AppError('CV_TEXT_TOO_SHORT', 'CV metni ayrıştırmak için çok kısa', 422);
      }
      parsed = {
        ...prefillCvFromText(extracted.text),
        meta: { source: 'heuristic', format: extracted.format }
      };
    }

    const profile = await profileService.importFromParsedCv(req.user.sub, parsed);
    res.json({ data: { profile, imported: parsed, meta: parsed.meta } });
  })
);

router.post(
  '/cv/file',
  requireAuth,
  requireRole('candidate'),
  cvUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('FILE_REQUIRED', 'PDF dosyası gerekli (field: file)', 400);
    }

    try {
      const profile = await profileService.getProfile(req.user.sub);
      if (!profile) throw new AppError('PROFILE_NOT_FOUND', 'Aday profili bulunamadı', 404);
      const cvRecord = await syncProfileToDefaultCv(req.user.sub, profile);
      if (!cvRecord?.id) {
        throw new AppError('CV_NOT_FOUND', 'Varsayılan CV kaydı oluşturulamadı', 500);
      }

      const file = await describeFile(req.file);
      let rawText = null;
      try {
        const extracted = await extractPdfText(req.file.path);
        rawText = extracted.text;
      } catch (error) {
        console.warn('PDF text extraction failed:', error.message);
      }

      const cv = await cvService.attachFile(req.user.sub, cvRecord.id, file, { rawText });
      res.status(201).json({ data: { cv, file: cv.file }, meta: { textExtracted: Boolean(rawText) } });
    } catch (error) {
      await removeFile(req.file);
      throw error;
    }
  })
);

router.get(
  '/cv/file',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const profile = await profileService.getProfile(req.user.sub);
    if (!profile) throw new AppError('PROFILE_NOT_FOUND', 'Aday profili bulunamadı', 404);
    const cvRecord = await syncProfileToDefaultCv(req.user.sub, profile);
    const filePath = cvRecord?.file?.path;
    if (!filePath) {
      throw new AppError('CV_FILE_NOT_FOUND', 'Yüklenmiş PDF CV bulunamadı', 404);
    }

    const absPath = path.resolve(serverRoot, filePath);
    if (!absPath.startsWith(path.resolve(serverRoot, 'uploads')) || !fs.existsSync(absPath)) {
      throw new AppError('CV_FILE_NOT_FOUND', 'Yüklenmiş PDF dosyası diskte bulunamadı', 404);
    }

    const safeName = String(cvRecord.file.originalName || 'profile-cv.pdf').replace(/[^a-zA-Z0-9._-]/g, '-');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.sendFile(absPath);
  })
);

export default router;
