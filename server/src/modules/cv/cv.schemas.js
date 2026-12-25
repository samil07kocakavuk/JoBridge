import { z } from 'zod';
import { httpUrlSchema } from '../../lib/validators.js';

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Format: YYYY-MM');

const httpUrl = httpUrlSchema({ max: 500, schemeMessage: 'Only http:// or https:// URLs are allowed' });

export const experienceSchema = z.object({
  company: z.string().min(1).max(200),
  role: z.string().min(1).max(200),
  startDate: month.optional(),
  endDate: month.nullable().optional(),
  description: z.string().max(4000).optional(),
  technologies: z.array(z.string().min(1).max(100)).max(50).optional()
});

export const educationSchema = z.object({
  school: z.string().min(1).max(200),
  degree: z.string().max(200).optional(),
  field: z.string().max(200).optional(),
  startDate: month.optional(),
  endDate: month.nullable().optional(),
  description: z.string().max(2000).optional()
});

export const projectSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(4000).optional(),
  technologies: z.array(z.string().min(1).max(100)).max(50).optional(),
  url: httpUrl.optional()
});

export const cvCreateSchema = z.object({
  title: z.string().min(1).max(200),
  headline: z.string().max(200).optional(),
  summary: z.string().max(4000).optional(),
  experiences: z.array(experienceSchema).max(50).default([]),
  education: z.array(educationSchema).max(20).default([]),
  projects: z.array(projectSchema).max(50).default([]),
  skills: z.array(z.string().min(1).max(100)).max(100).default([]),
  isActive: z.boolean().optional(),
  template: z.enum(['editorial', 'classic']).optional()
});

export const cvUpdateSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  headline: z.string().max(200).optional(),
  summary: z.string().max(4000).optional(),
  experiences: z.array(experienceSchema).max(50).optional(),
  education: z.array(educationSchema).max(20).optional(),
  projects: z.array(projectSchema).max(50).optional(),
  skills: z.array(z.string().min(1).max(100)).max(100).optional(),
  isActive: z.boolean().optional(),
  template: z.enum(['editorial', 'classic']).optional()
});
