import { z } from 'zod';
import { httpUrlSchema, optionalHttpUrlSchema } from '../../lib/validators.js';

const httpUrl = httpUrlSchema({ max: 500, schemeMessage: 'Yalnızca http:// veya https:// URL kabul edilir' });
const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim() : value),
  optionalHttpUrlSchema({ max: 500, schemeMessage: 'Yalnızca http:// veya https:// URL kabul edilir' })
);

const visibilityEnum = z.enum(['only_me', 'employers', 'everyone']);

export const profileUpdateSchema = z.object({
  firstName: z.string().trim().max(80, 'Ad çok uzun').optional(),
  lastName: z.string().trim().max(80, 'Soyad çok uzun').optional(),
  additionalName: z.string().trim().max(120, 'Ek ad çok uzun').optional(),
  headline: z.string().trim().max(200, 'Başlık çok uzun').optional(),
  summary: z.string().trim().max(4000, 'Özet çok uzun').optional(),
  country: z.string().trim().max(100, 'Ülke adı çok uzun').optional(),
  region: z.string().trim().max(100, 'Bölge adı çok uzun').optional(),
  city: z.string().trim().max(100, 'Şehir adı çok uzun').optional(),
  district: z.string().trim().max(100, 'İlçe adı çok uzun').optional(),
  postalCode: z.string().trim().max(20, 'Posta kodu çok uzun').optional(),
  industry: z.string().trim().max(120, 'Sektör adı çok uzun').optional(),
  profileSlug: z
    .union([
      z
        .string()
        .trim()
        .max(80, 'Profil URL çok uzun')
        .regex(/^[a-zA-Z0-9-]+$/, 'Profil URL yalnızca harf, rakam ve tire (-) içerebilir'),
      z.literal(''),
      z.null()
    ])
    .optional(),
  phone: z.string().trim().max(40, 'Telefon numarası çok uzun').optional(),
  phoneType: z.enum(['mobile', 'home', 'work']).optional(),
  address: z.string().trim().max(220, 'Adres en fazla 220 karakter olabilir').optional(),
  birthday: z
    .union([
      z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Geçerli bir doğum tarihi seç'),
      z.literal(''),
      z.null()
    ])
    .optional(),
  linkedinUrl: optionalUrl,
  githubUrl: optionalUrl,
  portfolioUrl: optionalUrl,
  customLinks: z
    .array(
      z.object({
        label: z.string().trim().min(1, 'Platform adı gerekli').max(60, 'Platform adı çok uzun'),
        url: httpUrl
      })
    )
    .max(20)
    .optional(),
  websiteType: z.enum(['blog', 'company', 'other', 'personal', 'portfolio']).optional(),
  isSeeking: z.boolean().optional(),
  privacy: z
    .object({
      email: visibilityEnum.optional(),
      phone: visibilityEnum.optional(),
      address: visibilityEnum.optional(),
      birthday: visibilityEnum.optional(),
      noExperience: z.boolean().optional()
    })
    .optional()
});

export const drivePhotoSchema = z.object({
  url: z.string().trim().min(1, 'Google Drive bağlantısı gerekli').max(1000)
});

const monthRegex = /^\d{4}-(0[1-9]|1[0-2])$/;

export const experienceSchema = z.object({
  title: z.string().trim().min(1, 'Pozisyon adı gerekli').max(140, 'Pozisyon adı çok uzun'),
  employmentType: z
    .enum(['full_time', 'part_time', 'self_employed', 'freelance', 'contract', 'internship', 'apprenticeship', 'seasonal'])
    .default('full_time'),
  company: z.string().trim().min(1, 'Şirket adı gerekli').max(140, 'Şirket adı çok uzun'),
  location: z.string().trim().max(140, 'Konum çok uzun').optional(),
  locationType: z.enum(['on_site', 'hybrid', 'remote']).default('on_site'),
  startMonth: z.string().trim().regex(monthRegex, 'Başlangıç ayı YYYY-AA formatında olmalı'),
  endMonth: z.union([z.string().trim().regex(monthRegex, 'Bitiş ayı YYYY-AA formatında olmalı'), z.literal(''), z.null()]).optional(),
  isCurrent: z.boolean().default(false),
  description: z.string().trim().max(2000, 'Açıklama çok uzun').optional()
});

export const educationSchema = z.object({
  school: z.string().trim().min(1, 'Okul / üniversite adı gerekli').max(140, 'Okul adı çok uzun'),
  degree: z.string().trim().max(120, 'Derece çok uzun').optional(),
  fieldOfStudy: z.string().trim().max(140, 'Bölüm adı çok uzun').optional(),
  startMonth: z.string().trim().regex(monthRegex, 'Başlangıç ayı YYYY-AA formatında olmalı'),
  endMonth: z.union([z.string().trim().regex(monthRegex, 'Bitiş ayı YYYY-AA formatında olmalı'), z.literal(''), z.null()]).optional(),
  isCurrent: z.boolean().default(false),
  grade: z.string().trim().max(40, 'Not ortalaması çok uzun').optional(),
  description: z.string().trim().max(2000, 'Açıklama çok uzun').optional()
});

export const skillsUpdateSchema = z.object({
  skills: z.array(z.string().trim().min(1).max(100)).max(100)
});

export const projectSchema = z.object({
  name: z.string().trim().min(1, 'Proje adı gerekli').max(160, 'Proje adı çok uzun'),
  description: z.string().trim().max(2000, 'Açıklama çok uzun').optional(),
  technologies: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  url: optionalUrl,
  startMonth: z.union([z.string().trim().regex(monthRegex, 'Başlangıç ayı YYYY-AA formatında olmalı'), z.literal(''), z.null()]).optional(),
  endMonth: z.union([z.string().trim().regex(monthRegex, 'Bitiş ayı YYYY-AA formatında olmalı'), z.literal(''), z.null()]).optional(),
  isCurrent: z.boolean().default(false)
});

export const certificateSchema = z.object({
  name: z.string().trim().min(1, 'Sertifika adı gerekli').max(160, 'Sertifika adı çok uzun'),
  issuer: z.string().trim().min(1, 'Veren kurum gerekli').max(160, 'Kurum adı çok uzun'),
  issueMonth: z.union([z.string().trim().regex(monthRegex, 'Tarih YYYY-AA formatında olmalı'), z.literal(''), z.null()]).optional(),
  expirationMonth: z.union([z.string().trim().regex(monthRegex, 'Tarih YYYY-AA formatında olmalı'), z.literal(''), z.null()]).optional(),
  credentialId: z.string().trim().max(120, 'Kimlik çok uzun').optional(),
  credentialUrl: optionalUrl
});

export const languageSchema = z.object({
  language: z.string().trim().min(1, 'Dil adı gerekli').max(100, 'Dil adı çok uzun'),
  proficiency: z.enum(['native', 'fluent', 'advanced', 'intermediate', 'beginner']).default('intermediate')
});
