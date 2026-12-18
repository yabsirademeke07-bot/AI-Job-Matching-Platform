const { calculateUnifiedMatch } = require('../services/unifiedMatchingService');

function calculateMatchScore(seeker = {}, job = {}) {
  const match = calculateUnifiedMatch(seeker, job);
  return {
    total: match.matchScore,
    breakdown: match.breakdown,
    matchedSkills: match.matchedSkills,
    missingSkills: match.missingSkills,
    matchTier: match.matchTier,
    isRelevantDomain: match.isRelevantDomain,
    matchSummary: match.matchSummary,
  };
}

module.exports = { calculateMatchScore };
