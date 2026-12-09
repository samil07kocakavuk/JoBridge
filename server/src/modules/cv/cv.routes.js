import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import { AppError } from '../../lib/errors.js';
import { cvCreateSchema, cvUpdateSchema } from './cv.schemas.js';
import * as cvService from './cv.service.js';
import { cvImportUpload, cvUpload, describeFile, removeFile } from './cv.storage.js';
import { extractPdfText } from './cv.parser.js';
import { prefillCvFromText } from './cv.prefill.js';
import { previewCvWithGemini } from './cv.ai.service.js';
import { getSoapClient } from '../../soap/cv-soap-client.js';
import { analyzeCvGrpc } from '../../grpc/cv-grpc-client.js';

const router = Router();

router.use(requireAuth, requireRole('candidate'));

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = cvCreateSchema.parse(req.body);
    const cv = await cvService.createCv(req.user.sub, input);
    res.status(201).json({ data: cv });
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const cvs = await cvService.listCvs(req.user.sub);
    res.json({ data: cvs });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const cv = await cvService.getCv(req.user.sub, req.params.id);
    res.json({ data: cv });
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const patch = cvUpdateSchema.parse(req.body);
    const cv = await cvService.updateCv(req.user.sub, req.params.id, patch);
    res.json({ data: cv });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await cvService.deleteCv(req.user.sub, req.params.id);
    res.status(204).end();
  })
);

router.post(
  '/:id/activate',
  asyncHandler(async (req, res) => {
    const cv = await cvService.activateCv(req.user.sub, req.params.id);
    res.json({ data: cv });
  })
);

router.get(
  '/:id/soap-summary',
  asyncHandler(async (req, res) => {
    await cvService.getCv(req.user.sub, req.params.id);
    const client = await getSoapClient();
    const [result] = await client.GetCvSummaryAsync({ cvId: req.params.id });
    res.json({ data: result });
  })
);

router.get(
  '/:id/soap-validation',
  asyncHandler(async (req, res) => {
    await cvService.getCv(req.user.sub, req.params.id);
    const client = await getSoapClient();
    const [result] = await client.ValidateCvAsync({ cvId: req.params.id });
    res.json({ data: result });
  })
);

router.get(
  '/:id/grpc-analysis',
  asyncHandler(async (req, res) => {
    await cvService.getCv(req.user.sub, req.params.id);
    const result = await analyzeCvGrpc(req.params.id);
    res.json({ data: result });
  })
);

router.post(
  '/import/preview',
  cvUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('FILE_REQUIRED', 'PDF file is required (field: file)', 400);
    }

    try {
      const extracted = await extractPdfText(req.file.path);
      const suggestions = prefillCvFromText(extracted.text);
      res.json({ data: suggestions });
    } finally {
      await removeFile(req.file);
    }
  })
);

router.post(
  '/import/ai',
  cvImportUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('FILE_REQUIRED', 'Dosya gerekli (field: file)', 400);
    }
    const result = await previewCvWithGemini(req.file);
    res.json({ data: result });
  })
);

router.post(
  '/:id/file',
  cvUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('FILE_REQUIRED', 'PDF file is required (field: file)', 400);
    }

    try {
      const file = await describeFile(req.file);

      let rawText = null;
      try {
        const extracted = await extractPdfText(req.file.path);
        rawText = extracted.text;
      } catch (error) {
        console.warn('PDF text extraction failed:', error.message);
      }

      const cv = await cvService.attachFile(req.user.sub, req.params.id, file, { rawText });
      res.status(201).json({ data: cv, meta: { textExtracted: Boolean(rawText) } });
    } catch (error) {
      await removeFile(req.file);
      throw error;
    }
  })
);

export default router;
