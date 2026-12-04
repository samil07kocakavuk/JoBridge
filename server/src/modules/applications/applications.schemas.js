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
