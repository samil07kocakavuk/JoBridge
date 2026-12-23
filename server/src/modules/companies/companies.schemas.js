import { z } from 'zod';

const optionalUrl = z
  .union([z.string().trim().url('Geçerli bir URL gir').max(500), z.literal(''), z.null()])
  .optional();

export const companyUpdateSchema = z.object({
  name: z.string().trim().min(1, 'Şirket adı gerekli').max(200).optional(),
  tagline: z.string().trim().max(200).optional(),
  about: z.string().trim().max(4000).optional(),
  industry: z.string().trim().max(120).optional(),
  companySize: z.string().trim().max(60).optional(),
  foundedYear: z
    .union([
      z.coerce.number().int().min(1800, 'Geçerli bir kuruluş yılı gir').max(2100),
      z.literal(''),
      z.null()
    ])
    .optional(),
  city: z.string().trim().max(100).optional(),
  district: z.string().trim().max(100).optional(),
  address: z.string().trim().max(300).optional(),
  email: z
    .union([z.string().trim().email('Geçerli bir e-posta gir').max(255), z.literal(''), z.null()])
    .optional(),
  phone: z.string().trim().max(40).optional(),
  website: optionalUrl,
  linkedinUrl: optionalUrl,
  githubUrl: optionalUrl,
  customLinks: z
    .array(
      z.object({
        label: z.string().trim().min(1, 'Platform adı gerekli').max(60),
        url: z.string().trim().url('Geçerli bir URL gir').max(500)
      })
    )
    .max(20)
    .optional()
});
