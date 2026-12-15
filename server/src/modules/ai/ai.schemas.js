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

export const cvAssistSchema = z.object({
  cvId: z.string().uuid().optional(),
  prompt: z.string().trim().min(3).max(3000)
});

export const cvTailorSchema = z.object({
  jobId: z.string().uuid(),
  cvId: z.string().uuid().optional()
});

export const messageRewriteSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  tone: z.enum(['profesyonel', 'samimi', 'kısa', 'resmi']).optional().default('profesyonel')
});

export const assistantSchema = z.object({
  message: z.string().trim().min(2).max(3000),
  context: z
    .object({
      route: z.string().max(300).optional(),
      jobId: z.string().uuid().optional().nullable(),
      cvId: z.string().uuid().optional().nullable(),
      applicationId: z.string().uuid().optional().nullable(),
      conversationId: z.string().uuid().optional().nullable()
    })
    .optional()
    .default({}),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().trim().max(3000)
      })
    )
    .max(20)
    .optional()
    .default([])
});

export const assistantStepSchema = z.object({
  tool: z.string().trim().min(1).max(80),
  args: z.record(z.string(), z.unknown()).optional().default({}),
  label: z.string().trim().max(300).optional()
});

export const executePlanSchema = z.object({
  planId: z.string().uuid(),
  stepIndexes: z.array(z.coerce.number().int().min(0).max(7)).max(8).optional().default([])
});

export const updatePlanSchema = z.object({
  steps: z.array(assistantStepSchema).min(1).max(8)
});
