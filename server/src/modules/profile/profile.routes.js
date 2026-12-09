import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import { AppError } from '../../lib/errors.js';
import { profileUpdateSchema } from './profile.schemas.js';
import { profileService } from './profile.service.js';
import { profilePhotoUpload } from './profile.storage.js';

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
  profilePhotoUpload.single('photo'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError('PHOTO_REQUIRED', 'Fotoğraf gerekli (field: photo)', 400);
    const profile = await profileService.setPhoto(
      req.user.sub,
      `uploads/profile/${req.file.filename}`
    );
    res.status(201).json({ data: profile });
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

export default router;
