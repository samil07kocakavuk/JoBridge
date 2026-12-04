import { z } from 'zod';

export const applySchema = z.object({
  cvId: z.string().uuid().optional()
});

export const matchQuerySchema = z.object({
  cvId: z.string().uuid().optional()
});

export const applicationStatusSchema = z.object({
  status: z.enum(['shortlisted', 'rejected', 'interview'])
});

export const applicationMetaSchema = z.object({
  employerNote: z.string().trim().max(4000, 'Not çok uzun').nullable().optional(),
  employerRating: z.coerce.number().int().min(1).max(5).nullable().optional()
});
