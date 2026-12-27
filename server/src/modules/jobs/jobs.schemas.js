import { z } from 'zod';

export const workplaceAddressSchema = z.object({
  id: z.string().trim().max(80).optional(),
  label: z.string().trim().max(80).optional().default(''),
  isRemote: z.boolean().optional().default(false),
  country: z.string().trim().max(100).optional().default(''),
  region: z.string().trim().max(100).optional().default(''),
  city: z.string().trim().max(100).optional().default(''),
  district: z.string().trim().max(100).optional().default(''),
  postalCode: z.string().trim().max(30).optional().default(''),
  address: z.string().trim().max(300).optional().default('')
});

export const jobCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  company: z.string().trim().min(1).max(200).optional(),
  city: z.string().trim().max(100).optional(),
  workplaceAddress: workplaceAddressSchema.nullable().optional(),
  description: z.string().max(10000).optional(),
  salary: z.string().trim().max(100).optional(),
  employmentType: z.string().trim().max(100).optional(),
  openings: z.coerce.number().int().min(1).max(999).optional().default(1),
  skills: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
  status: z.enum(['open', 'closed']).optional()
});

export const jobTextParseSchema = z.object({
  text: z.string().trim().min(10, 'Analiz için daha uzun bir ilan metni yazın').max(50000)
});

// `.partial()` keeps the create-time default, which would reset `openings` to 1 on every
// update that omits it (e.g. closing a job). Updates must leave omitted fields untouched.
export const jobUpdateSchema = jobCreateSchema.partial().extend({
  openings: z.coerce.number().int().min(1).max(999).optional()
});

export const jobListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  source: z.enum(['internal', 'jooble', 'lever']).optional(),
  includeClosed: z.enum(['0', '1', 'true', 'false']).optional()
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

export const atsCvOverrideSchema = z.object({
  headline: z.string().trim().max(200, 'Başlık çok uzun').nullish(),
  summary: z.string().trim().max(4000, 'Özet çok uzun').nullish(),
  skills: z.array(z.string().trim().min(1).max(100)).max(100).nullish()
});
