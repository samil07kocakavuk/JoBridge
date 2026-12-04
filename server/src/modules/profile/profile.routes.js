import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import { AppError } from '../../lib/errors.js';
import { profileUpdateSchema } from './profile.schemas.js';
import { profileService } from './profile.service.js';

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
