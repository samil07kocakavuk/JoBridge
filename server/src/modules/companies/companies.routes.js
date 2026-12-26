import path from 'node:path';
import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import { AppError } from '../../lib/errors.js';
import { companyUpdateSchema } from './companies.schemas.js';
import * as companiesService from './companies.service.js';
import * as workspacesService from './workspaces.service.js';
import { companyLogoUpload, removeLogoFile } from './companies.storage.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/workspaces',
  asyncHandler(async (req, res) => {
    const companies = await workspacesService.listUserCompanies(req.user.sub);
    res.json({
      data: {
        activeWorkspace: req.user.workspace ?? req.user.role,
        activeCompanyId: req.user.activeCompanyId ?? null,
        activeCompanyRole: req.user.activeCompanyRole ?? null,
        candidate: ['candidate', 'employer'].includes(req.user.role),
        companies
      }
    });
  })
);

router.post(
  '/workspaces',
  asyncHandler(async (req, res) => {
    const workspace = await workspacesService.createCompanyWorkspace(req.user.sub, req.body ?? {});
    res.status(201).json({ data: workspace });
  })
);

router.post(
  '/invites/accept',
  asyncHandler(async (req, res) => {
    const workspace = await workspacesService.acceptCompanyInvite(req.user.sub, req.user.email, req.body?.token);
    res.json({ data: workspace });
  })
);

router.get(
  '/:companyId/members',
  asyncHandler(async (req, res) => {
    const members = await workspacesService.listCompanyMembers(req.user.sub, req.params.companyId);
    res.json({ data: members });
  })
);

router.post(
  '/:companyId/invites',
  asyncHandler(async (req, res) => {
    const invite = await workspacesService.createCompanyInvite(req.user.sub, req.params.companyId, req.body ?? {});
    res.status(201).json({ data: invite });
  })
);

router.delete(
  '/:companyId/members/:userId',
  asyncHandler(async (req, res) => {
    const result = await workspacesService.revokeCompanyMember(req.user.sub, req.params.companyId, req.params.userId);
    res.json({ data: result });
  })
);

router.get(
  '/mine',
  requireRole('employer', 'admin'),
  asyncHandler(async (req, res) => {
    const company = await companiesService.getMyCompany(req.user.sub);
    res.json({ data: company });
  })
);

router.patch(
  '/mine',
  requireRole('employer', 'admin'),
  asyncHandler(async (req, res) => {
    const patch = companyUpdateSchema.parse(req.body ?? {});
    const company = await companiesService.updateMyCompany(req.user.sub, patch);
    res.json({ data: company });
  })
);

router.post(
  '/mine/logo',
  requireRole('employer', 'admin'),
  companyLogoUpload.single('logo'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('LOGO_REQUIRED', 'Logo dosyası gerekli (field: logo)', 400);
    }
    try {
      const relPath = `uploads/company/${path.basename(req.file.path)}`;
      const company = await companiesService.setCompanyLogo(req.user.sub, relPath);
      res.status(201).json({ data: company });
    } catch (error) {
      await removeLogoFile(req.file);
      throw error;
    }
  })
);

router.delete(
  '/mine/logo',
  requireRole('employer', 'admin'),
  asyncHandler(async (req, res) => {
    const company = await companiesService.deleteCompanyLogo(req.user.sub);
    res.json({ data: company });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: { code: 'INVALID_COMPANY_ID', message: 'Geçersiz şirket kimliği' } });
      return;
    }
    res.json({ data: await companiesService.getCompany(id) });
  })
);

export default router;
