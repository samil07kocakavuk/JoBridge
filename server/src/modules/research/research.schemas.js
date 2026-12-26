import { z } from 'zod';
import { optionalHttpUrlSchema } from '../../lib/validators.js';

const optionalHttpUrl = (max = 500) =>
  z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() : value),
    optionalHttpUrlSchema({ max, schemeMessage: 'Yalnızca http:// veya https:// URL kabul edilir' })
  );

export const researchOpportunityQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  field: z.string().trim().max(150).optional(),
  country: z.string().trim().max(100).optional(),
  type: z.string().trim().max(60).optional(),
  remote: z.union([z.boolean(), z.enum(['true', 'false', '1', '0', ''])]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

export const academicSearchQuerySchema = z.object({
  name: z.string().trim().max(200).optional().default(''),
  orcid: z.string().trim().max(80).optional().default('')
});

export const academicWorksQuerySchema = z.object({
  authorId: z.string().trim().max(200).optional()
});

export const academicImportSchema = z.object({
  authorId: z.string().trim().max(200).optional().default(''),
  workIds: z.array(z.string().trim().min(1).max(200)).max(100).optional().default([])
});

export const researchProfileSchema = z.object({
  academicTitle: z.string().trim().max(100).optional(),
  institution: z.string().trim().max(200).optional(),
  department: z.string().trim().max(200).optional(),
  biography: z.string().trim().max(4000).optional(),
  field: z.string().trim().max(150).optional(),
  degreeLevel: z.string().trim().max(60).optional(),
  researchInterests: z.string().trim().max(4000).optional(),
  methods: z.string().trim().max(2000).optional(),
  publications: z.string().trim().max(4000).optional(),
  languages: z.string().trim().max(255).optional(),
  orcid: z.string().trim().max(50).optional(),
  scholarUrl: optionalHttpUrl(300)
});

export const researchApplicationSchema = z.object({
  note: z.string().trim().max(2000).optional()
});

const optionalDeadline = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih YYYY-MM-DD olmalı').optional()
);

export const researchOpportunitySchema = z.object({
  institutionName: z.string().trim().min(2).max(200),
  institutionCountry: z.string().trim().min(2).max(100),
  institutionCity: z.string().trim().max(100).optional(),
  institutionWebsite: optionalHttpUrl(300),
  institutionAbout: z.string().trim().max(4000).optional(),
  labName: z.string().trim().max(200).optional(),
  labField: z.string().trim().max(150).optional(),
  labPiName: z.string().trim().max(150).optional(),
  labWebsite: optionalHttpUrl(300),
  labAbout: z.string().trim().max(4000).optional(),
  title: z.string().trim().min(3).max(250),
  type: z.string().trim().min(2).max(60),
  field: z.string().trim().min(2).max(150),
  remote: z.boolean().optional().default(false),
  description: z.string().trim().min(20).max(10000),
  degreeLevel: z.string().trim().max(60).optional(),
  language: z.string().trim().max(100).optional(),
  funding: z.string().trim().max(200).optional(),
  deadline: optionalDeadline,
  officialUrl: optionalHttpUrl(500)
});

export const researchOpportunityUpdateSchema = researchOpportunitySchema.partial().extend({
  deadline: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih YYYY-MM-DD olmalı').nullable().optional()
  ),
  status: z.enum(['open', 'closed']).optional()
});
