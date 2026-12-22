import { z } from 'zod';

export const startConversationSchema = z
  .object({
    applicationId: z.string().uuid('Geçerli başvuru gerekli').optional(),
    jobId: z.string().uuid('Geçerli ilan gerekli').optional()
  })
  .refine((value) => Boolean(value.applicationId || value.jobId), {
    message: 'Başvuru veya ilan bilgisi gerekli'
  });

export const messageCreateSchema = z.object({
  body: z.string().trim().min(1, 'Mesaj boş olamaz').max(2000, 'Mesaj 2000 karakteri aşamaz')
});
