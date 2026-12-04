export function computeCompleteness(cv) {
  const checks = {
    hasTitle: Boolean(cv?.title?.trim()),
    hasSummary: Boolean(cv?.summary?.trim()),
    hasSkills: Array.isArray(cv?.skills) && cv.skills.length > 0,
    hasExperience: Array.isArray(cv?.experiences) && cv.experiences.length > 0,
    hasPdf: Boolean(cv?.file)
  };

  const weights = {
    hasTitle: 10,
    hasSummary: 15,
    hasSkills: 25,
    hasExperience: 25,
    hasPdf: 25
  };

  const score = Object.entries(checks).reduce(
    (total, [key, passed]) => total + (passed ? weights[key] : 0),
    0
  );

  return { score, checks };
}
