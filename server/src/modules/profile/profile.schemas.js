import { z } from 'zod';

const optionalUrl = z
  .union([z.string().trim().url('Geçerli bir URL gir'), z.literal(''), z.null()])
  .optional();

export const profileUpdateSchema = z.object({
  headline: z.string().trim().max(200, 'Başlık çok uzun').optional(),
  summary: z.string().trim().max(4000, 'Özet çok uzun').optional(),
  city: z.string().trim().max(100, 'Şehir adı çok uzun').optional(),
  linkedinUrl: optionalUrl,
  githubUrl: optionalUrl,
  portfolioUrl: optionalUrl,
  isSeeking: z.boolean().optional()
});
