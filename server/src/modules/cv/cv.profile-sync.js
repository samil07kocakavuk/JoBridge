import crypto from 'node:crypto';
import { cvRepository } from './cv.repository.js';

export function hasProfileContent(profile) {
  if (!profile) return false;
  return Boolean(
    profile.headline?.trim() ||
    profile.summary?.trim() ||
    profile.skills?.length ||
    profile.experiences?.length ||
    profile.educations?.length ||
    profile.projects?.length
  );
}

export function hasCvContent(cv) {
  if (!cv) return false;
  return Boolean(
    cv.rawText?.trim() ||
    cv.file?.filename ||
    cv.headline?.trim() ||
    cv.summary?.trim() ||
    cv.skills?.length ||
    cv.experiences?.length ||
    cv.education?.length ||
    cv.projects?.length
  );
}

export function buildAtsCvFromProfile(profile, options = {}) {
  const name =
    [profile.firstName, profile.additionalName, profile.lastName].filter(Boolean).join(' ').trim() ||
    profile.name ||
    'Aday';
  const locationParts = [profile.district, profile.city, profile.country].filter(Boolean);
  const experiences = (profile.experiences ?? []).map((exp) => ({
    company: exp.company,
    role: exp.title,
    location: exp.location || '',
    locationType: exp.locationType || 'on_site',
    employmentType: exp.employmentType || 'full_time',
    startDate: exp.startMonth,
    endDate: exp.isCurrent ? null : exp.endMonth || null,
    isCurrent: Boolean(exp.isCurrent),
    description: exp.description || '',
    technologies: []
  }));

  const education = (profile.educations ?? []).map((edu) => ({
    school: edu.school,
    degree: edu.degree || '',
    field: edu.fieldOfStudy || '',
    startDate: edu.startMonth,
    endDate: edu.isCurrent ? null : edu.endMonth || null,
    isCurrent: Boolean(edu.isCurrent),
    grade: edu.grade || '',
    description: edu.description || ''
  }));

  const projects = (profile.projects ?? []).map((proj) => ({
    name: proj.name,
    description: proj.description || '',
    technologies: Array.isArray(proj.technologies) ? proj.technologies : [],
    url: proj.url || '',
    startDate: proj.startMonth || '',
    endDate: proj.isCurrent ? null : proj.endMonth || null
  }));

  const certificates = (profile.certificates ?? []).map((cert) => ({
    name: cert.name,
    issuer: cert.issuer,
    issueDate: cert.issueMonth || '',
    expirationDate: cert.expirationMonth || '',
    credentialId: cert.credentialId || '',
    credentialUrl: cert.credentialUrl || ''
  }));

  const languages = (profile.languages ?? []).map((lang) => ({
    language: lang.language,
    proficiency: lang.proficiency
  }));

  return {
    name,
    title: options.title || `${name} — Özgeçmiş`,
    headline: options.headline ?? profile.headline ?? '',
    summary: options.summary ?? profile.summary ?? '',
    contact: {
      email: profile.email || '',
      phone: profile.phone || '',
      location: locationParts.join(', '),
      linkedin: profile.linkedinUrl || '',
      github: profile.githubUrl || '',
      website: profile.portfolioUrl || ''
    },
    skills: Array.isArray(options.skills) ? options.skills : [...(profile.skills ?? [])],
    experiences,
    education,
    projects,
    certificates,
    languages
  };
}

export async function syncProfileToDefaultCv(candidateId, profile) {
  if (!candidateId || !profile) return null;
  const ats = buildAtsCvFromProfile(profile);
  const now = new Date().toISOString();

  const patch = {
    title: `${ats.name} — Profil CV`,
    headline: ats.headline || null,
    summary: ats.summary || null,
    experiences: ats.experiences.map((item) => ({
      company: item.company,
      role: item.role,
      startDate: item.startDate,
      endDate: item.endDate,
      description: item.description || undefined,
      technologies: item.technologies
    })),
    education: ats.education.map((item) => ({
      school: item.school,
      degree: item.degree || undefined,
      field: item.field || undefined,
      startDate: item.startDate,
      endDate: item.endDate,
      description: item.description || undefined
    })),
    projects: ats.projects.map((item) => ({
      name: item.name,
      description: item.description || undefined,
      technologies: item.technologies,
      url: item.url || undefined
    })),
    skills: ats.skills,
    parsedJson: {
      source: 'profile-sync',
      name: ats.name,
      contact: ats.contact,
      certificates: ats.certificates,
      languages: ats.languages
    },
    updatedAt: now
  };

  const existingList = await cvRepository.listByCandidate(candidateId);
  const active = existingList.find((cv) => cv.isActive) ?? existingList[0];

  if (active) {
    if (!active.isActive) {
      await cvRepository.deactivateAll(candidateId);
    }
    const safePatch = {
      ...patch,
      headline: patch.headline || active.headline || null,
      summary: patch.summary || active.summary || null,
      skills: patch.skills?.length ? patch.skills : (active.skills ?? []),
      experiences: patch.experiences?.length ? patch.experiences : (active.experiences ?? []),
      education: patch.education?.length ? patch.education : (active.education ?? []),
      projects: patch.projects?.length ? patch.projects : (active.projects ?? []),
      isActive: true
    };
    return cvRepository.update(active.id, safePatch);
  }

  return cvRepository.create({
    id: crypto.randomUUID(),
    candidateId,
    ...patch,
    file: null,
    rawText: null,
    isActive: true,
    template: 'editorial',
    createdAt: now
  });
}
