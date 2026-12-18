const {
  WEIGHTS,
  parseJson,
  flatten,
  calculateUnifiedMatch,
} = require('./unifiedMatchingService');
const { normalizeCandidate, inferJob } = require('./matchingDataService');

const DEFAULT_WEIGHTS = WEIGHTS;

function getCandidateData(row) {
  const snapshot = parseJson(row.resume_snapshot, {});
  const parsedProfile = parseJson(row.parsed_json_payload, {});
  const cvData = parseJson(row.ai_extracted_data, {});
  const structuredCv = parseJson(row.parsed_cv_data, null) || normalizeCandidate({
    ...cvData,
    skills: cvData.skills || row.profile_skills || snapshot.skills,
    experience: cvData.experience || row.extracted_experience || snapshot.experience,
    education: cvData.education || row.extracted_education || snapshot.education,
    headline: cvData.headline || row.headline || snapshot.headline,
  });
  const skills = [...new Set([
    ...flatten(row.profile_skills),
    ...flatten(row.extracted_skills),
    ...flatten(snapshot.skills),
    ...flatten(parsedProfile.skills),
    ...flatten(cvData.skills),
    ...flatten(structuredCv.technical_skills),
    ...flatten(structuredCv.soft_skills),
  ].map((skill) => String(skill).trim()).filter(Boolean))];
  const experience = [
    ...flatten(row.extracted_experience),
    ...flatten(snapshot.experience),
    ...flatten(parsedProfile.experience),
    ...flatten(cvData.experience),
  ];
  const education = [
    ...flatten(row.profile_education),
    ...flatten(row.extracted_education),
    ...flatten(snapshot.education),
    ...flatten(parsedProfile.education),
    ...flatten(cvData.education),
  ];
  const currentTitle = row.headline || snapshot.headline || parsedProfile.headline
    || cvData.headline || cvData.professional_title || 'Candidate';
  return {
    id: Number(row.candidate_id || row.candidateId || row.id),
    applicationId: row.application_id ? Number(row.application_id) : null,
    name: row.full_name || row.name || 'Candidate',
    email: row.email,
    avatarUrl: row.avatar_url,
    currentTitle,
    title: currentTitle,
    headline: currentTitle,
    sector: structuredCv.sector || row.job_category || '',
    parsed_cv_data: structuredCv,
    cv_embedding: row.cv_embedding || null,
    profile: {
      skills,
      experience,
      education,
      certifications: flatten(row.extracted_certifications || cvData.certifications),
      educationLevel: row.education_level || structuredCv.education_level || '',
      experienceLevel: row.experience_level || structuredCv.experience_level || '',
      location: row.city || row.profile_location || row.location || '',
      preferredJobType: row.preferred_job_type || row.profile_job_type || row.job_type || '',
      preferredWorkMode: row.preferred_work_mode || row.work_setup || '',
      parsed_cv_data: structuredCv,
      cv_embedding: row.cv_embedding || null,
    },
    cvUrl: row.file_url || row.cv_url || null,
    cvFileName: row.file_name || null,
    status: row.status || null,
    appliedAt: row.applied_at || null,
    experienceYears: Number(structuredCv.experience_years || 0),
    matchScore: 0,
    ai_score: 0,
    compatibility_score: 0,
    skillsScore: 0,
    experienceScore: null,
    titleScore: null,
    educationScore: null,
    domainScore: null,
    locationScore: null,
    strengths: [],
    missingSkills: [],
    missing_skills: [],
    matchSummary: '',
    match_summary: '',
    evaluatedAt: row.evaluated_at || null,
  };
}

function calculateCandidateMatch(candidate, job) {
  const parsedJobData = parseJson(job.parsed_job_data, null) || inferJob(job);
  const match = calculateUnifiedMatch(candidate, {
    ...job,
    parsed_job_data: parsedJobData,
  });
  return {
    ...candidate,
    ...match,
    ai_score: match.matchScore,
    compatibility_score: match.matchScore,
    skillsScore: match.breakdown.skills,
    experienceScore: match.breakdown.experience,
    titleScore: match.breakdown.role,
    domainScore: match.breakdown.domain,
    educationScore: match.breakdown.education,
    locationScore: match.breakdown.preferences,
    missing_skills: match.missingSkills,
    match_summary: match.matchSummary,
    profile: {
      ...candidate.profile,
      skills: candidate.profile?.skills || [],
    },
  };
}

module.exports = {
  DEFAULT_WEIGHTS,
  parseJson,
  getCandidateData,
  calculateCandidateMatch,
};
