const { calculateUnifiedMatch } = require('./unifiedMatchingService');

function calculateMatchScore(seeker = {}, job = {}) {
  const match = calculateUnifiedMatch(seeker, job);
  return {
    score: match.matchScore,
    overallScore: match.matchScore,
    skillsMatchScore: match.breakdown.skills,
    experienceMatchScore: match.breakdown.experience,
    titleMatchScore: match.breakdown.role,
    domainMatchScore: match.breakdown.domain,
    educationMatchScore: match.breakdown.education,
    locationMatchScore: match.breakdown.preferences,
    matchedSkills: match.matchedSkills,
    missingSkills: match.missingSkills,
    matchTier: match.matchTier,
    isRelevantDomain: match.isRelevantDomain,
    breakdown: { ...match.breakdown, overall: match.matchScore },
    matchSummary: match.matchSummary,
  };
}

module.exports = { calculateMatchScore };
