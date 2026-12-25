import { z } from 'zod';

export const researchProfileSchema = z.object({
  academicTitle: z.string().trim().max(100).optional(),
  institution: z.string().trim().max(200).optional(),
  department: z.string().trim().max(200).optional(),
  biography: z.string().trim().max(4000).optional(),
  field: z.string().trim().max(150).optional(),
  degreeLevel: z.string().trim().max(60).optional(),
  researchInterests: z.string().trim().max(4000).optional(),
  methods: z.string().trim().max(2000).optional(),
  publications: z.string().trim().max(4000).optional(),
  languages: z.string().trim().max(255).optional(),
  orcid: z.string().trim().max(50).optional(),
  scholarUrl: z.string().trim().max(300).optional()
});

export const researchApplicationSchema = z.object({
  note: z.string().trim().max(2000).optional()
});

export const researchOpportunitySchema = z.object({
  institutionName: z.string().trim().min(2).max(200),
  institutionCountry: z.string().trim().min(2).max(100),
  institutionCity: z.string().trim().max(100).optional(),
  institutionWebsite: z.string().trim().max(300).optional(),
  institutionAbout: z.string().trim().max(4000).optional(),
  labName: z.string().trim().max(200).optional(),
  labField: z.string().trim().max(150).optional(),
  labPiName: z.string().trim().max(150).optional(),
  labWebsite: z.string().trim().max(300).optional(),
  labAbout: z.string().trim().max(4000).optional(),
  title: z.string().trim().min(3).max(250),
  type: z.string().trim().min(2).max(60),
  field: z.string().trim().min(2).max(150),
  remote: z.boolean().optional().default(false),
  description: z.string().trim().min(20).max(10000),
  degreeLevel: z.string().trim().max(60).optional(),
  language: z.string().trim().max(100).optional(),
  funding: z.string().trim().max(200).optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih YYYY-MM-DD olmalı').optional(),
  officialUrl: z.string().trim().max(500).optional()
});
