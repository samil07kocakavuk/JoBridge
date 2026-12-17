import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import * as notificationsService from './notifications.service.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const unreadOnly = req.query.unread === 'true';
    const notifications = await notificationsService.listNotifications(req.user.sub, { unreadOnly });
    res.json({ data: notifications });
  })
);

router.get(
  '/unread-count',
  asyncHandler(async (req, res) => {
    const count = await notificationsService.unreadNotificationCount(req.user.sub);
    res.json({ data: { count } });
  })
);

router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    const result = await notificationsService.markAllNotificationsRead(req.user.sub);
    res.json({ data: result });
  })
);

router.delete(
  '/',
  asyncHandler(async (req, res) => {
    const result = await notificationsService.clearNotifications(req.user.sub);
    res.json({ data: result });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const result = await notificationsService.markNotificationRead(req.user.sub, req.params.id);
    res.json({ data: result });
  })
);

export default router;
