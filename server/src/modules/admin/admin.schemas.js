import { z } from 'zod';

const roleSchema = z.enum(['candidate', 'employer', 'admin']);

export const adminUserUpdateSchema = z.object({
  role: roleSchema.optional(),
  isActive: z.boolean().optional()
}).refine((value) => value.role !== undefined || value.isActive !== undefined, {
  message: 'Güncellenecek alan yok'
});

export const adminJobUpdateSchema = z.object({
  status: z.enum(['open', 'closed'])
});
