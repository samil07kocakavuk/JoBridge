import { z } from 'zod';

export const promptSchema = z.object({
  prompt: z.string().trim().min(3, 'İstek çok kısa').max(3000)
});

export const jobPromptSchema = promptSchema;
export const recommendPromptSchema = promptSchema;

export const rankSchema = z.object({
  jobId: z.string().uuid(),
  prompt: z.string().trim().max(2000).optional().default(''),
  limit: z.coerce.number().int().min(1).max(10).optional().default(5)
});

export const interviewPlanSchema = z.object({
  jobId: z.string().uuid(),
  prompt: z.string().trim().min(3).max(2000)
});

export const cvAssistSchema = z.object({
  cvId: z.string().uuid().optional(),
  prompt: z.string().trim().min(3).max(3000)
});

export const messageRewriteSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  tone: z.enum(['profesyonel', 'samimi', 'kısa', 'resmi']).optional().default('profesyonel')
});
