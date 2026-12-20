import { z } from 'zod';

const isoDateTimeSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Geçerli bir ISO tarih/saat girin'
  });

export const joinStatusSchema = z.object({
  joinStatus: z.enum(['approved', 'rejected'])
});

export const createMeetSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Toplantı başlığı gerekli')
      .max(200, 'Başlık en fazla 200 karakter olabilir'),
    description: z
      .string()
      .trim()
      .max(2000, 'Açıklama en fazla 2000 karakter olabilir')
      .optional()
      .default(''),
    startAt: isoDateTimeSchema,
    endAt: isoDateTimeSchema,
    attendees: z
      .array(z.string().trim().email('Geçerli bir katılımcı e-postası girin'))
      .max(20, 'En fazla 20 katılımcı eklenebilir')
      .optional()
      .default([]),
    applicationId: z.string().uuid().optional()
  })
  .refine((data) => Date.parse(data.endAt) > Date.parse(data.startAt), {
    message: 'Bitiş zamanı başlangıç zamanından sonra olmalı',
    path: ['endAt']
  });
