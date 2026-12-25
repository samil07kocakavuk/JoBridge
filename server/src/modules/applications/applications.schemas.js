import { z } from 'zod';

export const applySchema = z.object({
  cvId: z.string().uuid().optional()
});

export const matchQuerySchema = z.object({
  cvId: z.string().uuid().optional()
});

const isoDateTimeSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Geçerli bir ISO tarih/saat girin'
  });

export const interviewScheduleSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(2000).optional().default(''),
    startAt: isoDateTimeSchema,
    endAt: isoDateTimeSchema,
    attendees: z
      .array(z.string().trim().email('Geçerli bir katılımcı e-postası girin'))
      .max(20)
      .optional()
      .default([])
  })
  .refine((data) => Date.parse(data.endAt) > Date.parse(data.startAt), {
    message: 'Bitiş zamanı başlangıç zamanından sonra olmalı',
    path: ['endAt']
  });

export const applicationStatusSchema = z.object({
  status: z.enum(['reviewing', 'shortlisted', 'rejected', 'interview']),
  interview: interviewScheduleSchema.optional(),
  rejectionReason: z.string().trim().max(1000, 'Açıklama çok uzun').nullable().optional()
});

export const applicationMetaSchema = z.object({
  employerNote: z.string().trim().max(4000, 'Not çok uzun').nullable().optional(),
  employerRating: z.coerce.number().int().min(1).max(5).nullable().optional()
});

export const testSubmitSchema = z.object({
  answers: z.array(z.object({
    questionId: z.coerce.number().int().positive(),
    answer: z.string().max(2000).optional().default('')
  })).max(50).default([])
});
