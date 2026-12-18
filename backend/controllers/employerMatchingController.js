const db = require('../connection');
const { createNotification } = require('../services/databaseNotificationService');
const { DEFAULT_WEIGHTS, getCandidateData, calculateCandidateMatch, parseJson } = require('../services/employerMatchingService');
const { notifyCandidateStatusUpdate } = require('../services/telegramNotifier');

const employerId = (req) => Number(req.user?.id || req.user?.userId || req.user?.user_id || req.user?.sub);
const validId = (value) => Number.isInteger(Number(value)) && Number(value) > 0;

async function getOwnedJob(jobId, ownerId) {
  const [rows] = await db.execute('SELECT * FROM jobs WHERE id = ? AND employer_id = ?', [jobId, ownerId]);
  return rows[0] || null;
}

async function getApplicationCandidates(jobId) {
  const [rows] = await db.execute(
        `SELECT a.id AS application_id, a.job_seeker_id AS candidate_id, a.status, a.resume_snapshot,
          a.applied_at, a.ai_match_score, a.skills_match_score, a.experience_match_score, a.title_match_score,
          a.domain_match_score, a.education_match_score, a.soft_skills_match_score,
          a.location_match_score, a.ai_match_summary, a.ai_strengths, a.ai_missing_skills, a.evaluated_at,
            u.full_name, u.email, u.avatar_url,
            jsp.headline, jsp.experience_level, jsp.education_level, jsp.location AS profile_location,
            jsp.city, jsp.skills AS profile_skills, jsp.education AS profile_education,
            jsp.preferred_work_mode, jsp.preferred_job_type, jsp.work_setup, jsp.job_type,
            jsp.job_category, jsp.parsed_json_payload, jsp.parsed_cv_data, jsp.cv_embedding,
            c.file_url, c.file_name, c.ai_extracted_data,
            ca.extracted_skills, ca.extracted_experience, ca.extracted_education, ca.extracted_certifications
     FROM applications a
     JOIN users u ON u.id = a.job_seeker_id
     LEFT JOIN job_seeker_profiles jsp ON jsp.user_id = u.id
     LEFT JOIN cvs c ON c.id = a.cv_id
     LEFT JOIN cv_analysis ca ON ca.cv_id = c.id
     WHERE a.job_id = ?
    ORDER BY a.applied_at DESC`,
    [jobId]
  );
  return rows.map(getCandidateData);
}

async function getRecommendedCandidates(jobId) {
  const [rows] = await db.execute(
        `SELECT NULL AS application_id, u.id AS candidate_id, NULL AS status, NULL AS resume_snapshot,
          NULL AS ai_match_score, NULL AS skills_match_score, NULL AS experience_match_score,
          NULL AS education_match_score, NULL AS location_match_score, NULL AS ai_match_summary,
          NULL AS ai_strengths, NULL AS ai_missing_skills, NULL AS evaluated_at,
            u.full_name, u.email, u.avatar_url,
            jsp.headline, jsp.experience_level, jsp.education_level, jsp.location AS profile_location,
            jsp.city, jsp.skills AS profile_skills, jsp.education AS profile_education,
            jsp.preferred_work_mode, jsp.preferred_job_type, jsp.work_setup, jsp.job_type,
            jsp.job_category, jsp.parsed_json_payload, jsp.parsed_cv_data, jsp.cv_embedding,
            c.file_url, c.file_name, c.ai_extracted_data,
            ca.extracted_skills, ca.extracted_experience, ca.extracted_education, ca.extracted_certifications
     FROM users u
     JOIN job_seeker_profiles jsp ON jsp.user_id = u.id
     LEFT JOIN cvs c ON c.user_id = u.id AND c.is_primary = TRUE
     LEFT JOIN cv_analysis ca ON ca.cv_id = c.id
     WHERE u.role IN ('job_seeker', 'seeker', 'jobseeker', 'user', 'employee')
       AND jsp.is_open_to_opportunities = TRUE
       AND jsp.cv_status = 'uploaded'
       AND c.id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.job_id = ? AND a.job_seeker_id = u.id)
     ORDER BY jsp.profile_completion_percentage DESC, u.created_at DESC`,
    [jobId]
  );
  return rows.map(getCandidateData);
}

exports.getJobs = async (req, res) => {
  try {
    const [jobs] = await db.execute(
            `SELECT j.id, j.title, j.status, j.approval_status, j.location, j.work_mode,
              j.sector AS category, j.sub_sectors AS sub_category, j.vacancies,
              COUNT(a.id) AS applicants_count
       FROM jobs j LEFT JOIN applications a ON a.job_id = j.id
       WHERE j.employer_id = ?
       GROUP BY j.id ORDER BY j.created_at DESC`,
      [employerId(req)]
    );
    return res.json({ success: true, jobs: jobs.map((job) => ({
      ...job,
      department: job.category || job.department || 'General',
      vacancyCount: Number(job.vacancies || 1),
      applicantsCount: Number(job.applicants_count),
    })) });
  } catch (error) {
    console.error('Employer matching jobs error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load employer jobs.' });
  }
};

exports.getCandidates = async (req, res) => {
  const jobId = Number(req.params.jobId);
  try {
    if (!validId(jobId)) return res.status(400).json({ success: false, message: 'A valid job id is required.' });
    const job = await getOwnedJob(jobId, employerId(req));
    if (!job) return res.status(404).json({ success: false, message: 'Job not found.' });
    const allApplicants = (await getApplicationCandidates(jobId))
      .map((candidate) => calculateCandidateMatch(candidate, job))
      .sort((first, second) => second.matchScore - first.matchScore || Number(first.applicationId) - Number(second.applicationId));
    const candidates = allApplicants.filter((candidate) => candidate.isRelevantDomain && candidate.matchScore >= 55);
    const recommendedCandidates = candidates.length < 3
      ? (await getRecommendedCandidates(jobId))
        .map((candidate) => calculateCandidateMatch(candidate, job))
        .filter((candidate) => candidate.isRelevantDomain && candidate.matchScore >= 55)
        .sort((first, second) => second.matchScore - first.matchScore || Number(first.id) - Number(second.id))
        .slice(0, 20)
      : [];
    return res.json({ success: true, job: { id: job.id, title: job.title }, candidates, recommendedCandidates });
  } catch (error) {
    console.error('Employer matching candidates error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load matching candidates.' });
  }
};

exports.runMatching = async (req, res) => {
  const jobId = Number(req.params.jobId);
  try {
    if (!validId(jobId)) return res.status(400).json({ success: false, message: 'A valid job id is required.' });
    const job = await getOwnedJob(jobId, employerId(req));
    if (!job) return res.status(404).json({ success: false, message: 'Job not found.' });
    const allApplicants = (await getApplicationCandidates(jobId)).map((candidate) => calculateCandidateMatch(candidate, job));
    const candidates = allApplicants
      .filter((candidate) => candidate.isRelevantDomain && candidate.matchScore >= 55)
      .sort((first, second) => second.matchScore - first.matchScore || Number(first.applicationId) - Number(second.applicationId));
    return res.json({
      success: true,
      count: candidates.length,
      totalApplicants: allApplicants.length,
      weights: DEFAULT_WEIGHTS,
      candidates,
    });
  } catch (error) {
    console.error('Employer matching run error:', error);
    return res.status(500).json({ success: false, message: 'Failed to score candidates.' });
  }
};

exports.rankCandidates = async (req, res) => {
  const jobId = Number(req.params.jobId);
  const topCount = Number(req.body?.topCount);
  const requestedMinScore = Number(req.body?.minScore ?? 55);
  if (!validId(jobId)) return res.status(400).json({ success: false, message: 'A valid job id is required.' });
  if (!Number.isInteger(topCount) || topCount < 1 || topCount > 200) {
    return res.status(400).json({ success: false, message: 'topCount must be a whole number from 1 to 200.' });
  }
  if (!Number.isFinite(requestedMinScore) || requestedMinScore < 0 || requestedMinScore > 100) {
    return res.status(400).json({ success: false, message: 'minScore must be a number from 0 to 100.' });
  }
  const minScore = Math.max(55, requestedMinScore);

  try {
    const job = await getOwnedJob(jobId, employerId(req));
    if (!job) return res.status(404).json({ success: false, message: 'Job not found.' });
    const scoredCandidates = (await getApplicationCandidates(jobId))
      .map((candidate) => calculateCandidateMatch(candidate, job))
      .sort((first, second) => second.matchScore - first.matchScore || Number(second.applicationId) - Number(first.applicationId));
    const eligibleCandidates = scoredCandidates.filter((candidate) => candidate.isRelevantDomain && candidate.matchScore >= minScore);
    const selectedCandidates = eligibleCandidates.slice(0, topCount);

    return res.json({
      success: true,
      job: { id: job.id, title: job.title },
      topCount,
      minScore,
      totalApplicants: scoredCandidates.length,
      eligibleCount: eligibleCandidates.length,
      candidates: selectedCandidates,
    });
  } catch (error) {
    console.error('Employer AI candidate ranking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to rank candidates.' });
  }
};

exports.bulkUpdateApplicationStatus = async (req, res) => {
  const rawIds = req.body?.applicationIds;
  const requestedStatus = String(req.body?.status || '').trim().toLowerCase();
  const status = requestedStatus === 'interview_scheduled' ? 'interview-scheduled' : requestedStatus;
  if (!Array.isArray(rawIds) || rawIds.length < 1 || rawIds.length > 200) {
    return res.status(400).json({ success: false, message: 'Provide between 1 and 200 application ids.' });
  }
  const applicationIds = [...new Set(rawIds.map(Number))];
  if (applicationIds.some((id) => !validId(id))) {
    return res.status(400).json({ success: false, message: 'Every application id must be a positive integer.' });
  }
  if (!['shortlisted', 'interview-scheduled'].includes(status)) {
    return res.status(400).json({ success: false, message: 'Status must be shortlisted or interview_scheduled.' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const placeholders = applicationIds.map(() => '?').join(', ');
    const [ownedApplications] = await connection.execute(
      `SELECT a.id, a.status, a.job_seeker_id AS candidateId, u.full_name AS candidateName,
              j.title AS jobTitle, j.company_name AS companyName
       FROM applications a
       JOIN jobs j ON j.id = a.job_id
       JOIN users u ON u.id = a.job_seeker_id
       WHERE a.id IN (${placeholders}) AND j.employer_id = ?
       FOR UPDATE`,
      [...applicationIds, employerId(req)],
    );
    if (ownedApplications.length !== applicationIds.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'One or more applications were not found for this employer.' });
    }

    await connection.execute(
      `UPDATE applications SET status = ? WHERE id IN (${placeholders})`,
      [status, ...applicationIds],
    );
    const timelineRows = ownedApplications
      .filter((application) => application.status !== status)
      .map((application) => [application.id, status === 'shortlisted' ? 'Shortlisted' : 'Interview', `Application status updated to ${status} by the employer.`]);
    if (timelineRows.length) {
      const timelinePlaceholders = timelineRows.map(() => '(?, ?, ?)').join(', ');
      await connection.execute(
        `INSERT INTO application_timeline_events (application_id, stage_name, status_note) VALUES ${timelinePlaceholders}`,
        timelineRows.flat(),
      );
    }
    await connection.commit();
    const changedApplications = ownedApplications.filter(
      (application) => String(application.status).toLowerCase() !== status,
    );
    const telegramNotifications = { sentCount: 0, failedCount: 0, skippedCount: 0 };
    for (const application of changedApplications) {
      try {
        const telegramResult = await notifyCandidateStatusUpdate(application.candidateId, {
          applicationId: Number(application.id),
          candidateName: application.candidateName,
          jobTitle: application.jobTitle,
          company: application.companyName,
          newStatus: status === 'shortlisted' ? 'Shortlisted' : 'Interview',
        });
        if (telegramResult?.delivered) telegramNotifications.sentCount += 1;
        else telegramNotifications.skippedCount += 1;
      } catch (telegramError) {
        telegramNotifications.failedCount += 1;
        console.error(`Telegram bulk status alert failed for application ${application.id}:`, telegramError.message);
      }
    }
    return res.json({
      success: true,
      status,
      updatedCount: applicationIds.length,
      applicationIds,
      telegramSent: changedApplications.length > 0
        && telegramNotifications.sentCount === changedApplications.length,
      telegramNotifications,
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Employer bulk application status rollback error:', rollbackError);
      }
    }
    console.error('Employer bulk application status update error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update application statuses.' });
  } finally {
    connection?.release();
  }
};

exports.shortlist = async (req, res) => {
  const applicationId = Number(req.body?.applicationId || req.body?.application_id);
  try {
    if (!validId(applicationId)) return res.status(400).json({ success: false, message: 'A valid application id is required.' });
    const [applications] = await db.execute(
      `SELECT a.id, a.status, a.job_id AS jobId, a.job_seeker_id AS candidateId,
              u.full_name AS candidateName,
              j.title AS jobTitle, j.company_name AS companyName
       FROM applications a JOIN jobs j ON j.id = a.job_id JOIN users u ON u.id = a.job_seeker_id
       WHERE a.id = ? AND j.employer_id = ?`,
      [applicationId, employerId(req)]
    );
    if (!applications.length) return res.status(404).json({ success: false, message: 'Application not found.' });
    await db.execute('UPDATE applications SET status = ? WHERE id = ?', ['shortlisted', applicationId]);
    const application = applications[0];
    if (String(application.status || '').toLowerCase() !== 'shortlisted') {
      await db.execute(
        `INSERT INTO application_timeline_events (application_id, stage_name, status_note)
         VALUES (?, 'Shortlisted', 'Application shortlisted by the employer.')`,
        [applicationId],
      );
    }
    await createNotification({
      userId: application.candidateId,
      type: 'SHORTLIST',
      title: 'Candidate Shortlisted',
      message: `You have been shortlisted for ${application.jobTitle}.`,
      referenceType: 'SHORTLIST',
      referenceId: application.jobId,
      jobId: application.jobId,
      applicationId,
      relatedUserId: employerId(req),
    });
    let telegramNotification = { sent: false, message: 'No application status change was sent to Telegram.' };
    if (String(application.status || '').toLowerCase() !== 'shortlisted') {
      try {
        const telegramResult = await notifyCandidateStatusUpdate(application.candidateId, {
          applicationId: Number(applicationId),
          candidateName: application.candidateName,
          jobTitle: application.jobTitle,
          company: application.companyName,
          newStatus: 'Shortlisted',
        });
        telegramNotification = {
          sent: Boolean(telegramResult?.delivered),
          message: telegramResult?.delivered
            ? telegramResult?.fallback
              ? 'Candidate shortlisted; notification sent to the configured admin chat.'
              : 'Status update sent on Telegram.'
            : 'Telegram status update was not delivered.',
        };
      } catch (telegramError) {
        console.error('Telegram shortlist alert failed:', telegramError.message);
        telegramNotification = { sent: false, message: 'Candidate shortlisted, but the Telegram alert could not be delivered.' };
      }
    }
    return res.json({ success: true, status: 'shortlisted', telegramSent: telegramNotification.sent, telegramNotification });
  } catch (error) {
    console.error('Employer candidate shortlist error:', error);
    return res.status(500).json({ success: false, message: 'Failed to shortlist candidate.' });
  }
};