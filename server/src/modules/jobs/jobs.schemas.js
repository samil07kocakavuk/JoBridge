import { z } from 'zod';

export const jobCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  company: z.string().trim().min(1).max(200),
  city: z.string().trim().max(100).optional(),
  description: z.string().max(10000).optional(),
  salary: z.string().trim().max(100).optional(),
  employmentType: z.string().trim().max(100).optional(),
  skills: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
  status: z.enum(['open', 'closed']).optional()
});

export const jobUpdateSchema = jobCreateSchema.partial();

export const jobListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  source: z.enum(['internal', 'jooble', 'lever']).optional()
});

export const recommendedQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  source: z.enum(['internal', 'jooble', 'lever']).optional(),
  cvId: z.string().trim().max(64).optional()
});

export const joobleImportSchema = z.object({
  keywords: z.string().trim().max(200).optional().default(''),
  location: z.string().trim().max(100).optional().default(''),
  page: z.coerce.number().int().min(1).max(10).optional(),
  resultOnPage: z.coerce.number().int().min(1).max(50).optional()
});

export const leverSearchSchema = z.object({
  q: z.string().trim().max(200).optional().default(''),
  city: z.string().trim().max(100).optional().default(''),
  page: z.coerce.number().int().min(1).max(10).optional().default(1),
  resultOnPage: z.coerce.number().int().min(1).max(50).optional().default(20)
});

export const joobleSearchSchema = z.object({
  q: z.string().trim().max(200).optional().default(''),
  city: z.string().trim().max(100).optional().default(''),
  page: z.coerce.number().int().min(1).max(10).optional().default(1),
  resultOnPage: z.coerce.number().int().min(1).max(50).optional().default(20)
});
