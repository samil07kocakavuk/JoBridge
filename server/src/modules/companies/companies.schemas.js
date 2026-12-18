import { z } from 'zod';

export const companyUpdateSchema = z.object({
  about: z.string().trim().max(4000).optional(),
  industry: z.string().trim().max(120).optional(),
  website: z.string().trim().max(300).optional()
});
