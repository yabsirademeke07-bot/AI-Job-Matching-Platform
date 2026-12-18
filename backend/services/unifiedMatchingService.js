const WEIGHTS = Object.freeze({
  skills: 40,
  roleSemantic: 30,
  experience: 15,
  education: 10,
  preferences: 5,
});

const EDUCATION_RANK = Object.freeze({
  high_school: 1,
  certificate: 2,
  diploma: 2,
  bachelor: 3,
  master: 4,
  phd: 5,
});

const SOFT_SKILLS = new Set([
  'adaptability', 'collaboration', 'communication', 'critical thinking',
  'leadership', 'problem solving', 'project management', 'teamwork',
  'time management',
]);

const SYNONYMS = new Map([
  ['js', 'javascript'],
  ['reactjs', 'react'],
  ['react.js', 'react'],
  ['nodejs', 'node.js'],
  ['postgres', 'postgresql'],
  ['bsc', 'bachelor'],
  ['b.sc', 'bachelor'],
  ['msc', 'master'],
  ['m.sc', 'master'],
]);

const DOMAIN_PATTERNS = [
  ['technology', /\b(technology|software|information technology|computer science|programming|developer|development|data science|cybersecurity|networking|cloud computing)\b/i],
  ['accounting_finance', /\b(accounting|accountant|finance|financial|banking|bookkeeping|auditing|economics)\b/i],
  ['marketing', /\b(marketing|digital marketing|advertising|communications|public relations|brand management)\b/i],
  ['agriculture', /\b(agriculture|agricultural|horticulture|agronomy|agronomist|farming|forestry|livestock|crop production|plant science)\b/i],
  ['healthcare', /\b(healthcare|health care|medicine|medical|nursing|nurse|pharmacy|pharmacist|clinical|public health)\b/i],
  ['education', /\b(education|teaching|teacher|lecturer|professor|academic|curriculum|pedagogy)\b/i],
  ['engineering', /\b(engineering|engineer|civil|mechanical|electrical|construction|architecture)\b/i],
  ['human_resources', /\b(human resources|hr\b|recruitment|talent acquisition|personnel)\b/i],
  ['sales', /\b(sales|business development|account executive|retail)\b/i],
  ['legal', /\b(legal|lawyer|attorney|law|compliance|paralegal)\b/i],
  ['hospitality', /\b(hospitality|hotel|tourism|restaurant|food service)\b/i],
];

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'assistant', 'associate', 'chief', 'for', 'in', 'intern',
  'junior', 'lead', 'of', 'officer', 'principal', 'senior', 'specialist',
  'the', 'to', 'with',
]);

function parseJson(value, fallback = null) {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function flatten(value) {
  const parsed = parseJson(value, value);
  if (Array.isArray(parsed)) return parsed.flatMap(flatten);
  if (parsed && typeof parsed === 'object') {
    if (parsed.skill_name || parsed.name || parsed.skill) {
      return [parsed.skill_name || parsed.name || parsed.skill];
    }
    return Object.values(parsed).flatMap(flatten);
  }
  if (typeof parsed === 'string') {
    return parsed.split(/[,;|\n]/).map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

function normalizeText(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[\s_-]+/g, ' ')
    .trim();
}

function normalizeSkill(value) {
  const normalized = normalizeText(value).replace(/\s+/g, ' ');
  return SYNONYMS.get(normalized) || normalized;
}

function uniqueStrings(values) {
  const seen = new Set();
  return values.map((value) => String(value || '').trim())
    .filter((value) => {
      const key = normalizeText(value);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function tokenize(value) {
  return new Set(normalizeText(value)
    .replace(/[+#.]/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token)));
}

function tokenSimilarity(first, second) {
  const left = tokenize(first);
  const right = tokenize(second);
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  left.forEach((token) => {
    if (right.has(token)) intersection += 1;
  });
  return intersection / (left.size + right.size - intersection);
}

function skillMatches(candidateSkill, requiredSkill) {
  const candidate = normalizeSkill(candidateSkill);
  const required = normalizeSkill(requiredSkill);
  if (!candidate || !required) return false;
  if (candidate === required) return true;
  const escaped = required.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, 'i').test(candidate);
}

function classifyDomains(values) {
  const text = values.map((value) => String(value || '')).join(' ');
  return new Set(DOMAIN_PATTERNS
    .filter(([, pattern]) => pattern.test(text))
    .map(([domain]) => domain));
}

function seniorityRank(value) {
  const text = normalizeText(value);
  if (/\b(executive|director|chief)\b/.test(text)) return 4;
  if (/\b(senior|lead|principal)\b/.test(text)) return 3;
  if (/\b(mid|intermediate)\b/.test(text)) return 2;
  if (/\b(entry|junior|intern|graduate)\b/.test(text)) return 1;
  return 0;
}

function educationRank(value) {
  const text = normalizeText(value).replace(/[.-]/g, ' ');
  if (/\b(phd|doctorate|doctoral)\b/.test(text)) return EDUCATION_RANK.phd;
  if (/\b(master|masters|msc|mba)\b/.test(text)) return EDUCATION_RANK.master;
  if (/\b(bachelor|bachelors|bsc|undergraduate)\b/.test(text)) return EDUCATION_RANK.bachelor;
  if (/\b(diploma|tvet|associate)\b/.test(text)) return EDUCATION_RANK.diploma;
  if (/\b(certificate|certification)\b/.test(text)) return EDUCATION_RANK.certificate;
  if (/\b(high school|secondary)\b/.test(text)) return EDUCATION_RANK.high_school;
  return 0;
}

function vector(value) {
  const parsed = parseJson(value, value);
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  const result = parsed.map(Number);
  return result.every(Number.isFinite) ? result : null;
}

function cosineSimilarity(first, second) {
  if (!first || !second || first.length !== second.length) return null;
  let dot = 0;
  let firstMagnitude = 0;
  let secondMagnitude = 0;
  for (let index = 0; index < first.length; index += 1) {
    dot += first[index] * second[index];
    firstMagnitude += first[index] ** 2;
    secondMagnitude += second[index] ** 2;
  }
  const denominator = Math.sqrt(firstMagnitude * secondMagnitude);
  if (!denominator) return null;
  return Math.max(0, Math.min(1, dot / denominator));
}

function asNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function candidateData(input = {}) {
  const parsed = parseJson(input.parsed_cv_data || input.parsedCvData, {});
  const profile = input.profile || {};
  const titles = uniqueStrings([
    ...flatten(parsed.job_titles || parsed.jobTitles),
    parsed.professional_title,
    parsed.headline,
    profile.headline,
    input.headline,
  ]);
  const technicalSkills = uniqueStrings([
    ...flatten(parsed.technical_skills || parsed.technicalSkills),
    ...flatten(parsed.skillGroups?.technical),
    ...flatten(parsed.skillGroups?.tools),
    ...flatten(parsed.skills),
    ...flatten(profile.skills),
    ...flatten(input.skills),
  ]);
  const softSkills = uniqueStrings([
    ...flatten(parsed.soft_skills || parsed.softSkills),
    ...flatten(parsed.skillGroups?.soft),
    ...flatten(profile.soft_skills),
  ]);
  const allSkills = uniqueStrings([...technicalSkills, ...softSkills]);
  const experienceRecords = [
    ...flatten(parsed.experience),
    ...flatten(profile.experience),
    ...flatten(input.experience),
  ];
  const experienceYears = asNumber(
    parsed.experience_years ?? parsed.yearsOfExperience ?? profile.experience_years
      ?? profile.experienceYears ?? input.experienceYears,
  );
  const educationField = String(parsed.education_field || parsed.educationField || profile.education_field || '');
  const educationLevel = String(parsed.education_level || parsed.educationLevel || profile.education_level || profile.educationLevel || '');
  const sector = String(parsed.sector || parsed.job_category || profile.job_category || profile.sector || '');
  return {
    sector,
    titles,
    technicalSkills: technicalSkills.filter((skill) => !SOFT_SKILLS.has(normalizeSkill(skill))),
    softSkills: uniqueStrings([...softSkills, ...technicalSkills.filter((skill) => SOFT_SKILLS.has(normalizeSkill(skill)))]),
    skills: allSkills,
    experienceYears: experienceYears ?? 0,
    experienceLevel: String(parsed.experience_level || parsed.experienceLevel || profile.experience_level || ''),
    educationLevel,
    educationField,
    location: String(profile.city || profile.location || input.location || ''),
    preferredJobType: String(profile.preferred_job_type || profile.job_type || ''),
    preferredWorkMode: String(profile.preferred_work_mode || profile.work_setup || profile.work_mode || ''),
    embedding: vector(input.cv_embedding || input.cvEmbedding || parsed.embedding),
    profileText: String(parsed.summary || parsed.extractedSummary || [
      sector,
      titles.join(' '),
      technicalSkills.join(' '),
      educationField,
    ].filter(Boolean).join('. ')),
    experienceRecords,
  };
}

function jobData(input = {}) {
  const parsed = parseJson(input.parsed_job_data || input.parsedJobData, {});
  const required = uniqueStrings([
    ...flatten(parsed.required_skills || parsed.requiredSkills),
    ...flatten(input.additional_required_skills || input.requiredSkills || input.required_skills),
  ]);
  const preferred = uniqueStrings([
    ...flatten(parsed.preferred_skills || parsed.preferredSkills),
    ...flatten(input.preferred_skills || input.preferredSkills),
  ]);
  const softRequired = required.filter((skill) => SOFT_SKILLS.has(normalizeSkill(skill)));
  const hardRequired = required.filter((skill) => !SOFT_SKILLS.has(normalizeSkill(skill)));
  const softPreferred = preferred.filter((skill) => SOFT_SKILLS.has(normalizeSkill(skill)));
  const hardPreferred = preferred.filter((skill) => !SOFT_SKILLS.has(normalizeSkill(skill)));
  return {
    title: String(input.title || parsed.title || ''),
    sector: String(input.sector || input.category || parsed.sector || ''),
    requiredSkills: hardRequired,
    preferredSkills: hardPreferred,
    softSkills: uniqueStrings([...softRequired, ...softPreferred, ...flatten(parsed.soft_skills || parsed.softSkills)]),
    minExperienceYears: asNumber(parsed.min_experience_years ?? parsed.minExperienceYears ?? input.min_experience_years ?? input.min_experience),
    experienceLevel: String(input.experience_level || parsed.experience_level || parsed.experienceLevel || ''),
    educationLevel: String(input.education_qualification || input.required_education || parsed.education_level || parsed.educationLevel || ''),
    educationField: String(parsed.education_field || parsed.educationField || ''),
    location: String(input.location || input.city || ''),
    jobType: String(input.job_type || input.jobType || ''),
    workMode: String(input.work_mode || input.workMode || ''),
    embedding: vector(input.job_embedding || input.jobEmbedding || parsed.embedding),
    description: String(input.description || parsed.summary || ''),
    summary: String(parsed.summary || [input.title, input.sector, input.description, ...required, ...preferred].filter(Boolean).join('. ')),
  };
}

function experienceScore(candidate, job) {
  const metrics = [];
  if (job.minExperienceYears !== null) {
    metrics.push(job.minExperienceYears === 0 ? 100 : Math.min(100, candidate.experienceYears / job.minExperienceYears * 100));
  }
  const requiredLevel = seniorityRank(job.experienceLevel);
  if (requiredLevel > 0) {
    const candidateLevel = seniorityRank(candidate.experienceLevel);
    metrics.push(candidateLevel > 0 ? Math.min(100, candidateLevel / requiredLevel * 100) : 0);
  }
  return metrics.length ? metrics.reduce((sum, score) => sum + score, 0) / metrics.length : null;
}

function educationScore(candidate, job) {
  const requiredText = normalizeText(job.educationLevel);
  if (!requiredText || /\b(any|none|not required|optional)\b/.test(requiredText)) return null;
  const requiredRank = educationRank(requiredText);
  const candidateRank = educationRank(`${candidate.educationLevel} ${candidate.educationField}`);
  if (requiredRank > 0) return candidateRank > 0 ? Math.min(100, candidateRank / requiredRank * 100) : 0;
  const candidateField = normalizeText(candidate.educationField);
  return candidateField && candidateField === requiredText ? 100 : 0;
}

function preferenceScore(candidate, job) {
  const comparisons = [];
  if (job.location) {
    const candidateLocation = normalizeText(candidate.location);
    const requestedLocation = normalizeText(job.location);
    comparisons.push(candidateLocation
      ? candidateLocation === requestedLocation || candidateLocation.includes(requestedLocation) || requestedLocation.includes(candidateLocation) ? 100 : 0
      : 0);
  }
  if (job.jobType) {
    const preferredType = normalizeText(candidate.preferredJobType);
    if (preferredType) comparisons.push(preferredType === 'any' || preferredType === normalizeText(job.jobType) ? 100 : 0);
  }
  if (job.workMode) {
    const preferredMode = normalizeText(candidate.preferredWorkMode);
    if (preferredMode) comparisons.push(preferredMode === 'any' || preferredMode === normalizeText(job.workMode) ? 100 : 0);
  }
  return comparisons.length ? comparisons.reduce((sum, score) => sum + score, 0) / comparisons.length : null;
}

function calculateUnifiedMatch(candidateInput, jobInput) {
  const candidate = candidateData(candidateInput);
  const job = jobData(jobInput);
  const required = job.requiredSkills;
  const preferred = job.preferredSkills;
  const candidateSkills = [...candidate.technicalSkills, ...candidate.softSkills];
  const matchedRequired = required.filter((skill) => candidateSkills.some((candidateSkill) => skillMatches(candidateSkill, skill)));
  const missingRequired = required.filter((skill) => !matchedRequired.includes(skill));
  const matchedPreferred = preferred.filter((skill) => candidateSkills.some((candidateSkill) => skillMatches(candidateSkill, skill)));
  const missingPreferred = preferred.filter((skill) => !matchedPreferred.includes(skill));
  const requiredHardScore = required.length ? matchedRequired.length / required.length * 100 : null;
  const preferredHardScore = preferred.length ? matchedPreferred.length / preferred.length * 100 : null;
  const hardScore = requiredHardScore === null
    ? preferredHardScore ?? 0
    : preferredHardScore === null ? requiredHardScore : requiredHardScore * 0.85 + preferredHardScore * 0.15;
  const requiredSoft = job.softSkills;
  const matchedSoft = requiredSoft.filter((skill) => candidate.softSkills.some((candidateSkill) => skillMatches(candidateSkill, skill)));
  const missingSoft = requiredSoft.filter((skill) => !matchedSoft.includes(skill));
  const softScore = requiredSoft.length ? matchedSoft.length / requiredSoft.length * 100 : null;

  const candidateDomains = classifyDomains([
    candidate.sector,
    ...candidate.titles,
    candidate.educationField,
    ...candidate.technicalSkills,
  ]);
  const jobDomains = classifyDomains([job.sector, job.title, ...required]);
  const domainIntersection = [...candidateDomains].some((domain) => jobDomains.has(domain));
  const roleScore = tokenSimilarity(candidate.titles.join(' '), job.title) * 100;
  const semantic = cosineSimilarity(candidate.embedding, job.embedding);
  const candidateEvidence = [candidate.sector, ...candidate.titles, candidate.educationField].join(' ');
  const jobEvidence = [job.sector, job.title].join(' ');
  const lexicalDomainScore = tokenSimilarity(candidateEvidence, jobEvidence) * 100;
  const hasHardSkillOverlap = matchedRequired.length + matchedPreferred > 0;
  const knownDomainConflict = candidateDomains.size > 0 && jobDomains.size > 0 && !domainIntersection;
  const isRelevantDomain = domainIntersection
    || (!knownDomainConflict && (lexicalDomainScore >= 15 || hasHardSkillOverlap))
    || (knownDomainConflict && (roleScore >= 35 || hasHardSkillOverlap));
  const domainScore = domainIntersection ? 100 : Math.max(lexicalDomainScore, hasHardSkillOverlap ? 40 : 0);
  const roleSemanticScore = semantic === null
    ? domainScore * 0.5 + roleScore * 0.5
    : domainScore * 0.4 + roleScore * 0.35 + semantic * 100 * 0.25;

  const expScore = experienceScore(candidate, job);
  const eduScore = educationScore(candidate, job);
  const prefScore = preferenceScore(candidate, job);
  const dimensions = [
    { key: 'skills', weight: WEIGHTS.skills, score: hardScore * (softScore === null ? 1 : 0.95) + (softScore === null || !isRelevantDomain ? 0 : softScore * 0.05) },
    { key: 'roleSemantic', weight: WEIGHTS.roleSemantic, score: roleSemanticScore },
    { key: 'experience', weight: WEIGHTS.experience, score: expScore },
    { key: 'education', weight: WEIGHTS.education, score: eduScore },
    { key: 'preferences', weight: WEIGHTS.preferences, score: prefScore },
  ].filter((dimension) => dimension.score !== null);
  const totalWeight = dimensions.reduce((sum, dimension) => sum + dimension.weight, 0);
  let matchScore = totalWeight
    ? Math.round(dimensions.reduce((sum, dimension) => sum + dimension.score * dimension.weight, 0) / totalWeight)
    : 0;
  if (!isRelevantDomain) matchScore = Math.min(matchScore, 25);
  const matchTier = !isRelevantDomain || matchScore < 55 ? null
    : matchScore >= 85 ? 'Excellent Match'
      : matchScore >= 70 ? 'Strong Match'
        : 'Good Match';
  const matchedSkills = uniqueStrings([...matchedRequired, ...matchedPreferred, ...matchedSoft]);
  const missingSkills = uniqueStrings([...missingRequired, ...missingPreferred, ...missingSoft]);
  const breakdown = {
    skills: Math.round(hardScore * (softScore === null ? 1 : 0.95) + (softScore === null || !isRelevantDomain ? 0 : softScore * 0.05)),
    roleSemantic: Math.round(roleSemanticScore),
    experience: expScore === null ? null : Math.round(expScore),
    education: eduScore === null ? null : Math.round(eduScore),
    preferences: prefScore === null ? null : Math.round(prefScore),
    domain: Math.round(domainScore),
    role: Math.round(roleScore),
    semantic: semantic === null ? null : Math.round(semantic * 100),
    effectiveWeights: Object.fromEntries(dimensions.map(({ key, weight }) => [key, Number((weight / totalWeight * 100).toFixed(2))])),
  };
  const summary = isRelevantDomain
    ? `${matchScore}% ${matchTier || 'match'}: ${matchedSkills.length} of ${required.length + preferred.length + requiredSoft.length} listed skills align; domain, role, and available requirements were compared.`
    : `The candidate's profile does not align with the ${job.sector || job.title || 'job'} domain; this role is not recommended.`;

  return {
    matchScore,
    matchTier,
    isRelevantDomain,
    matchedSkills,
    missingSkills,
    breakdown,
    matchSummary: summary,
    strengths: matchedSkills.slice(0, 3),
    experienceYears: candidate.experienceYears,
    skillsScore: breakdown.skills,
    experienceScore: breakdown.experience,
    titleScore: breakdown.role,
    educationScore: breakdown.education,
    locationScore: breakdown.preferences,
  };
}

module.exports = {
  WEIGHTS,
  parseJson,
  flatten,
  normalizeSkill,
  skillMatches,
  candidateData,
  jobData,
  calculateUnifiedMatch,
  cosineSimilarity,
};
