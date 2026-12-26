import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requireVerifiedEmail } from '../../middleware/requireVerifiedEmail.js';
import { asyncHandler } from '../../lib/async-handler.js';
import { messageCreateSchema, startConversationSchema } from './messages.schemas.js';
import * as messagesService from './messages.service.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const conversations = await messagesService.listConversations(req.user.sub);
    res.json({ data: conversations });
  })
);

router.post(
  '/preview',
  asyncHandler(async (req, res) => {
    const input = startConversationSchema.parse(req.body ?? {});
    const result = await messagesService.previewConversationTarget(req.user, input);
    res.json({ data: result });
  })
);

router.post(
  '/',
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const input = startConversationSchema.parse(req.body ?? {});
    const conversation = await messagesService.startConversation(req.user, input);
    res.status(conversation.created ? 201 : 200).json({ data: conversation });
  })
);

router.get(
  '/:id/messages',
  asyncHandler(async (req, res) => {
    const messages = await messagesService.listMessages(req.user.sub, req.params.id);
    res.json({ data: messages });
  })
);

router.post(
  '/:id/messages',
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const input = messageCreateSchema.parse(req.body ?? {});
    const message = await messagesService.sendMessage(req.user, req.params.id, input.body);
    res.status(201).json({ data: message });
  })
);

router.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const result = await messagesService.markConversationRead(req.user.sub, req.params.id);
    res.json({ data: result });
  })
);

router.get(
  '/:id/candidate-profile',
  asyncHandler(async (req, res) => {
    const profile = await messagesService.getConversationCandidateProfile(req.user, req.params.id);
    res.json({ data: profile });
  })
);

router.post(
  '/:id/block',
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const result = await messagesService.blockConversationCandidate(req.user, req.params.id);
    res.json({ data: result });
  })
);

router.delete(
  '/:id/block',
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const result = await messagesService.unblockConversationCandidate(req.user, req.params.id);
    res.json({ data: result });
  })
);

router.delete(
  '/:id/messages/:messageId',
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const result = await messagesService.deleteMessage(
      req.user,
      req.params.id,
      req.params.messageId
    );
    res.json({ data: result });
  })
);

router.delete(
  '/:id',
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const result = await messagesService.deleteConversation(req.user, req.params.id);
    res.json({ data: result });
  })
);

export default router;
