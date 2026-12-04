import { z } from 'zod';

export const startConversationSchema = z.object({
  applicationId: z.string().uuid('Geçerli başvuru gerekli')
});

export const messageCreateSchema = z.object({
  body: z.string().trim().min(1, 'Mesaj boş olamaz').max(4000, 'Mesaj çok uzun')
});
