const matchModel = require('../models/matchModel');
const db = require('../connection');
const { calculateUnifiedMatch, parseJson } = require('../services/unifiedMatchingService');
const { ensureCandidateProfile, inferJob } = require('../services/matchingDataService');

async function applyToJob(req, res) {
  const { jobId, coverLetter } = req.body;
  if (!jobId) return res.status(400).json({ success: false, message: 'jobId is required.' });
  try {
    const candidate = await ensureCandidateProfile(req.user.id);
    if (!candidate) return res.status(400).json({ success: false, message: 'Upload your CV before applying.' });
    const [[job]] = await db.execute('SELECT * FROM jobs WHERE id = ? LIMIT 1', [jobId]);
    if (!job) return res.status(404).json({ success: false, message: 'Job not found.' });
    const [requiredSkills] = await db.execute('SELECT skill_name, skill_weight FROM job_required_skills WHERE job_id = ? ORDER BY id', [jobId]);
    const match = calculateUnifiedMatch(candidate, {
      ...job,
      parsed_job_data: parseJson(job.parsed_job_data, inferJob(job)),
      additional_required_skills: requiredSkills,
    });
    const score = match.matchScore;
    const applicationId = await matchModel.createMatch({ jobId, jobSeekerId: req.user.id, score, coverLetter });
    try {
      await db.execute(`
        INSERT INTO user_activity_log
          (user_id, activity_type, description, details, related_job_id, ip_address, user_agent)
        VALUES (?, 'job-apply', ?, ?, ?, ?, ?)
      `, [req.user.id, `Applied for job #${jobId}`.slice(0, 255), JSON.stringify({ recordId: applicationId, applicationId, relatedJobId: Number(jobId), oldValues: null, newValues: { matchScore: score }, ipAddress: req.ip, userAgent: req.get('user-agent') }), jobId, req.ip, req.get('user-agent')]);
    } catch (auditError) {
      console.warn('Legacy application audit log skipped:', auditError.message);
    }
    return res.status(201).json({
      success: true,
      applicationId,
      matchScore: score,
      matchTier: match.matchTier,
      isRelevantDomain: match.isRelevantDomain,
      matchedSkills: match.matchedSkills,
      missingSkills: match.missingSkills,
      breakdown: match.breakdown,
      matchSummary: match.matchSummary,
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ success: false, message: 'You have already applied to this job.' });
    return res.status(500).json({ success: false, message: 'Unable to submit application.' });
  }
}

async function getMyMatches(req, res) {
  try {
    const candidate = await ensureCandidateProfile(req.user.id);
    if (!candidate) return res.json({ success: true, matches: [] });
    const [applications] = await db.execute(
      `SELECT a.id AS applicationId, a.job_id AS jobId, a.status, a.applied_at AS appliedAt,
              j.*, j.id AS id
       FROM applications a JOIN jobs j ON j.id = a.job_id
       WHERE a.job_seeker_id = ?
       ORDER BY a.applied_at DESC`,
      [req.user.id],
    );
    const matches = applications.map((job) => {
      const match = calculateUnifiedMatch(candidate, {
        ...job,
        parsed_job_data: parseJson(job.parsed_job_data, inferJob(job)),
      });
      return {
        applicationId: job.applicationId,
        jobId: job.jobId,
        status: job.status,
        appliedAt: job.appliedAt,
        title: job.title,
        location: job.location,
        work_mode: job.work_mode,
        ...match,
      };
    });
    return res.json({ success: true, matches });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to load matches.' });
  }
}

module.exports = { applyToJob, getMyMatches };
