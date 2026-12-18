const fs = require('fs/promises');
const path = require('path');
const { randomUUID } = require('crypto');
const db = require('../config/db');
const { extractText, classifyAndExtract, calculateScores, calculateJobMatches, validateCvContent, CV_CONTENT_ERROR } = require('../services/cvAnalysisService');
const { prepareCandidateData } = require('../services/matchingDataService');

const INVALID_CV_MESSAGE = 'We could not identify enough CV content. Please upload a readable resume with your name or contact details and work history, projects, internships, or education.';
const SUCCESS_MESSAGE = 'Your CV was analyzed successfully.';
const CV_UPLOAD_DIRECTORY = path.join(__dirname, '..', 'uploads', 'cvs');

async function removeFile(file) {
  if (file?.path) {
    await fs.unlink(file.path).catch((error) => {
      if (error.code !== 'ENOENT') console.warn('Unable to remove temporary CV upload:', error.message);
    });
  }
}

async function persistUploadedFile(file) {
  if (file.path && file.filename) return file.path;
  if (!Buffer.isBuffer(file.buffer)) throw new Error('The uploaded CV file buffer is unavailable.');

  const extension = path.extname(file.originalname).toLowerCase();
  const filename = `${randomUUID()}${extension}`;
  const filePath = path.join(CV_UPLOAD_DIRECTORY, filename);
  await fs.mkdir(CV_UPLOAD_DIRECTORY, { recursive: true });
  await fs.writeFile(filePath, file.buffer, { flag: 'wx' });
  file.filename = filename;
  file.path = filePath;
  return filePath;
}

async function syncExtractedProfile(connection, userId, extracted, parsedText, fileUrl, matchingData) {
  const fullName = extracted.fullName || extracted.full_name || '';
  const profileData = {
    ...extracted,
    ...matchingData.parsedCvData,
    fullName,
    full_name: fullName,
    rawCvText: parsedText,
    cvUrl: fileUrl,
    cvStatus: 'uploaded',
    onboardingStep: 'personal_info',
    onboardingStepCompleted: 'manual_profile',
  };

  await connection.execute(
    `INSERT INTO job_seeker_profiles
       (user_id, headline, job_category, experience_level, education_level, location,
        education, skills, languages, raw_cv_text, parsed_json_payload, parsed_cv_data,
        cv_embedding, cv_parsed_at, cv_url, cv_status, onboarding_step, onboarding_step_completed)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, 'uploaded', 'personal_info', 'manual_profile')
     ON DUPLICATE KEY UPDATE
       headline = IF(onboarding_step_completed = 'completed', headline, COALESCE(NULLIF(VALUES(headline), ''), headline)),
       job_category = VALUES(job_category),
       experience_level = VALUES(experience_level),
       education_level = VALUES(education_level),
       location = IF(onboarding_step_completed = 'completed', location, COALESCE(NULLIF(VALUES(location), ''), location)),
       education = IF(onboarding_step_completed = 'completed', education, VALUES(education)),
       skills = IF(onboarding_step_completed = 'completed', skills, VALUES(skills)),
       languages = IF(onboarding_step_completed = 'completed', languages, VALUES(languages)),
       raw_cv_text = VALUES(raw_cv_text),
       parsed_json_payload = IF(onboarding_step_completed = 'completed', parsed_json_payload, VALUES(parsed_json_payload)),
       parsed_cv_data = VALUES(parsed_cv_data),
       cv_embedding = VALUES(cv_embedding),
       cv_parsed_at = NOW(),
       cv_url = VALUES(cv_url),
       cv_status = 'uploaded',
       onboarding_step = IF(onboarding_step_completed = 'completed', onboarding_step, 'personal_info'),
       onboarding_step_completed = IF(onboarding_step_completed = 'completed', 'completed', 'manual_profile'),
       updated_at = CURRENT_TIMESTAMP`,
    [
      userId,
      extracted.professional_title || extracted.headline || null,
      matchingData.parsedCvData.sector || null,
      matchingData.parsedCvData.experience_level || null,
      matchingData.parsedCvData.education_level || null,
      extracted.location || null,
      JSON.stringify(extracted.education || []),
      JSON.stringify(extracted.skills || []),
      JSON.stringify(extracted.languages || []),
      parsedText,
      JSON.stringify(profileData),
      JSON.stringify(matchingData.parsedCvData),
      matchingData.cvEmbedding ? JSON.stringify(matchingData.cvEmbedding) : null,
      fileUrl,
    ]
  );
  await connection.execute(
    `UPDATE users
     SET full_name = COALESCE(NULLIF(?, ''), full_name),
         phone = COALESCE(NULLIF(?, ''), phone),
         cv_url = ?,
         cv_status = 'uploaded',
         onboarding_step = IF(onboarding_step_completed = 'completed', onboarding_step, 'personal_info'),
         onboarding_step_completed = IF(onboarding_step_completed = 'completed', 'completed', 'manual_profile')
     WHERE id = ?`,
    [fullName, extracted.phone || '', fileUrl, userId]
  );
}

async function getPublishedJobMatches(candidate, requestedJobId) {
  const jobId = requestedJobId === undefined || requestedJobId === null || requestedJobId === ''
    ? null
    : Number(requestedJobId);
  if (jobId !== null && (!Number.isSafeInteger(jobId) || jobId < 1)) {
    return [];
  }

  try {
    if (jobId !== null) {
      const [jobs] = await db.execute(
        `SELECT id, title, sector, required_skills, education_qualification, experience_level,
                parsed_job_data, job_embedding, job_parsed_at, description, job_type, work_mode, location
         FROM jobs
         WHERE id = ?
           AND status = 'active'
           AND approval_status = 'approved'
           AND is_approved = TRUE
           AND is_active = TRUE
           AND (deadline IS NULL OR deadline >= CURDATE())
           AND (scheduled_date IS NULL OR scheduled_date <= NOW())
         LIMIT 1`,
        [jobId]
      );
      if (!jobs[0]) return [];
      let job = jobs[0];
      try {
        const [skillRows] = await db.execute(
          'SELECT skill_name FROM job_required_skills WHERE job_id = ? ORDER BY id',
          [jobId]
        );
        job = { ...job, additional_required_skills: skillRows.map(({ skill_name }) => skill_name) };
      } catch (error) {
        console.warn('Additional job skills unavailable for Gemini CV matching:', error.code || error.message);
      }
      const [match] = calculateJobMatches(candidate, [job]);
      return [{
        ...job,
        ...match,
      }];
    }

    const [jobs] = await db.execute(
      `SELECT j.id, j.title, j.company_name,
              COALESCE(
                NULLIF(NULLIF(j.company_name, ''), CONCAT(u.full_name, CHAR(39), 's Company')),
                NULLIF(NULLIF(cp.company_name, ''), CONCAT(u.full_name, CHAR(39), 's Company')),
                'Company'
              ) AS employer_name,
              j.description, j.sector AS category, j.job_type, j.experience_level, j.location,
              j.work_mode, j.salary_min, j.salary_max, j.currency, j.salary_period, j.is_salary_negotiable,
              j.benefits, j.vacancies, j.required_skills, j.education_qualification, j.deadline, j.created_at,
              j.parsed_job_data, j.job_embedding, j.job_parsed_at
       FROM jobs j
       JOIN users u ON u.id = j.employer_id
       LEFT JOIN company_profiles cp ON cp.employer_id = j.employer_id
       WHERE j.status = 'active'
         AND j.approval_status = 'approved'
         AND j.is_approved = TRUE
         AND j.is_active = TRUE
         AND (j.deadline IS NULL OR j.deadline >= CURDATE())
         AND (j.scheduled_date IS NULL OR j.scheduled_date <= NOW())
       ORDER BY j.created_at DESC`
    );
    if (!jobs.length) return [];

    let requiredSkills = [];
    try {
      [requiredSkills] = await db.query(
        'SELECT job_id, skill_name FROM job_required_skills WHERE job_id IN (?) ORDER BY id',
        [jobs.map((job) => job.id)]
      );
    } catch (error) {
      console.warn('Additional job skills unavailable for CV matching:', error.code || error.message);
    }
    const skillsByJob = new Map();
    requiredSkills.forEach(({ job_id, skill_name }) => {
      const skills = skillsByJob.get(job_id) || [];
      skills.push(skill_name);
      skillsByJob.set(job_id, skills);
    });

    return calculateJobMatches(candidate, jobs.map((job) => ({
      ...job,
      company_name: job.employer_name,
      additional_required_skills: skillsByJob.get(job.id) || [],
    })));
  } catch (error) {
    console.warn('Job lookup failed during CV analysis:', error.code || error.message);
    return [];
  }
}

async function uploadAndAnalyze(req, res) {
  if (!req.file) {
    console.error('[CV Error] No file received in req.files or req.file');
    return res.status(400).json({ success: false, message: 'Please select a PDF, DOCX, or image CV file.' });
  }
  let phase = 'account verification';
  try {
    const [users] = await db.execute('SELECT id FROM users WHERE id = ? LIMIT 1', [req.user.id]);
    if (!users[0]) {
      return res.status(401).json({ success: false, message: 'Your sign-in session is no longer valid. Please sign in again and upload your CV.' });
    }

    phase = 'PDF and document text extraction';
    const parsedText = await extractText(req.file);
    if (path.extname(req.file.originalname).toLowerCase() === '.pdf') {
      console.log('Extracted PDF text length:', parsedText?.length);
    }
    if (!parsedText || !parsedText.trim()) {
      await removeFile(req.file);
      return res.status(422).json({ success: false, is_cv: false, message: 'We could not read any text from this document. Please upload a text-based PDF or DOCX, not a blank or image-only file.' });
    }

    phase = 'CV content validation';
    const contentValidation = validateCvContent(parsedText);
    let extracted;
    if (contentValidation.valid || contentValidation.needsAiReview) {
      phase = 'candidate profile extraction';
      extracted = await classifyAndExtract(contentValidation.normalizedText);
    }
    if (!contentValidation.valid && !contentValidation.needsAiReview) {
      await removeFile(req.file);
      return res.status(422).json({ success: false, is_cv: false, message: contentValidation.message || CV_CONTENT_ERROR, validation: contentValidation.sections });
    }
    // The content validator is authoritative. The fallback classifier has an
    // older, stricter heuristic and must not reject an already valid profile.
    if (contentValidation.valid && extracted && !extracted.is_cv) {
      extracted.is_cv = true;
    }

    const hasContact = Boolean(
      (extracted.fullName || extracted.full_name) &&
      (extracted.email || extracted.phone)
    );
    const hasLocation = Boolean(extracted.location || extracted.city || extracted.address);
    const hasSkills = Array.isArray(extracted.skills) && extracted.skills.length > 0;
    const hasExperience = Boolean(
      (Array.isArray(extracted.experience) && extracted.experience.length > 0) ||
      extracted.yearsOfExperience !== undefined ||
      extracted.experienceLevel
    );
    const hasEducation = Boolean(
      (Array.isArray(extracted.education) && extracted.education.length > 0) ||
      extracted.degree ||
      extracted.educationLevel
    );
    const hasQualification = hasExperience || hasEducation;
    const isValidCv = hasContact && (hasQualification || hasSkills);

    console.log('SERVER CV PARSER EVALUATION:', {
      hasContact,
      hasLocation,
      hasSkills,
      hasExperience,
      hasEducation,
      hasQualification,
      isValidCv,
    });

    if (!isValidCv) {
      await removeFile(req.file);
      return res.status(422).json({
        success: false,
        is_cv: false,
        message: 'The uploaded document must include your contact details (name and email or phone) and either work experience, education, or skills.',
        validation: contentValidation.sections,
      });
    }

    phase = 'job matching';
    const matchingData = await prepareCandidateData(extracted);
    const candidateForMatching = {
      ...extracted,
      parsed_cv_data: matchingData.parsedCvData,
      cv_embedding: matchingData.cvEmbedding,
    };
    const scores = calculateScores(extracted, parsedText);
    const requestedJobId = req.body?.jobId || req.query?.jobId;
    const jobMatches = await getPublishedJobMatches(candidateForMatching, requestedJobId);
    const bestMatch = jobMatches.find((job) => job.match_score !== null);
    scores.matchScore = bestMatch?.match_score ?? null;
    scores.bestMatchJob = bestMatch ? {
      id: bestMatch.id,
      title: bestMatch.title,
      company_name: bestMatch.company_name,
    } : null;
    const analyzedData = { ...extracted, ...scores, jobMatches };
    phase = 'uploaded CV file persistence';
    await persistUploadedFile(req.file);
    const fileUrl = `/uploads/cvs/${path.basename(req.file.filename)}`;
    phase = 'CV database persistence';
    const connection = await db.getConnection();
    let cvId;
    try {
      await connection.beginTransaction();
      await connection.execute('UPDATE cvs SET is_primary = FALSE WHERE user_id = ?', [req.user.id]);
      const [cvResult] = await connection.execute(
        `INSERT INTO cvs (user_id, file_name, file_url, file_size, mime_type, is_primary, is_active, parsed_text, ai_analysis_score, ai_extracted_data)
         VALUES (?, ?, ?, ?, ?, TRUE, TRUE, ?, ?, ?)`,
        [req.user.id, req.file.originalname, fileUrl, req.file.size, req.file.mimetype, parsedText, scores.cvScore, JSON.stringify(analyzedData)]
      );
      cvId = cvResult.insertId;
      await connection.execute(
          `INSERT INTO cv_analysis (cv_id, extracted_skills, extracted_experience, extracted_education, extracted_languages, extracted_certifications, cv_score, readability_score, keyword_match_score, recommendations, analysis_status, analyzed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', NOW())`,
        [cvId, JSON.stringify(extracted.skills), JSON.stringify(extracted.experience), JSON.stringify(extracted.education), JSON.stringify(extracted.languages), JSON.stringify(extracted.certifications), scores.cvScore, scores.readability, scores.keywordMatch, JSON.stringify(extracted.recommendations)]
      );
      await syncExtractedProfile(connection, req.user.id, extracted, parsedText, fileUrl, matchingData);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    return res.status(201).json({ success: true, is_cv: true, reviewRequired: true, message: SUCCESS_MESSAGE, data: { id: cvId, file_name: req.file.originalname, file_url: fileUrl, ...analyzedData } });
  } catch (error) {
    await removeFile(req.file);
    const databaseUnavailable = ['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND'].includes(error.code);
    const expiredAccount = ['ER_NO_REFERENCED_ROW', 'ER_NO_REFERENCED_ROW_2'].includes(error.code);
    const status = error.statusCode || (expiredAccount ? 401 : databaseUnavailable ? 503 : 500);
    const message = expiredAccount
      ? 'Your sign-in session is no longer valid. Please sign in again and upload your CV.'
      : databaseUnavailable
        ? 'The database is unavailable. Start the configured MySQL server and try again.'
        : status === 500 ? 'Unable to analyze your CV.' : error.message;
    console.error('CV upload and analysis failed:', {
      phase,
      status,
      code: error.code || null,
      message: error.message,
      stack: error.stack,
    });
    return res.status(status).json({ success: false, message });
  }
}

async function getCurrentCv(req, res) {
  try {
    const [rows] = await db.execute(
      `SELECT c.id, c.file_name, c.file_url, c.file_size, c.mime_type, c.upload_date,
              c.ai_extracted_data, a.cv_score, a.readability_score, a.keyword_match_score,
              a.extracted_skills, a.extracted_experience, a.extracted_education,
              a.extracted_languages, a.extracted_certifications, a.recommendations
       FROM cvs c
       LEFT JOIN cv_analysis a ON a.cv_id = c.id
       WHERE c.user_id = ?
       ORDER BY c.is_primary DESC, c.upload_date DESC
       LIMIT 1`,
      [req.user.id]
    );
    if (!rows[0]) return res.json({ success: true, cv: null });
    const row = rows[0];
    const extracted = parseJson(row.ai_extracted_data, {});
    return res.json({
      success: true,
      cv: {
        ...row,
        fileName: row.file_name,
        fileUrl: row.file_url,
        fileSize: row.file_size,
        cvScore: row.cv_score,
        readability: row.readability_score,
        keywordMatch: row.keyword_match_score,
        ...extracted,
        skills: parseJson(row.extracted_skills, extracted.skills || []),
        experience: parseJson(row.extracted_experience, extracted.experience || []),
        education: parseJson(row.extracted_education, extracted.education || []),
        languages: parseJson(row.extracted_languages, extracted.languages || []),
        certifications: parseJson(row.extracted_certifications, extracted.certifications || []),
        recommendations: parseJson(row.recommendations, extracted.recommendations || []),
      },
    });
  } catch (error) {
    console.error('Get current CV failed:', error.message);
    return res.status(500).json({ success: false, message: 'Unable to load your CV.' });
  }
}

async function validateAndParse(req, res) {
  if (!req.file) return res.status(422).json({ isCv: false, error: 'Please upload a readable candidate CV or resume.' });
  try {
    let parsedText;
    try {
      parsedText = await extractText(req.file);
    } catch (error) {
      return res.status(422).json({ isCv: false, error: 'We could not read this document. Please upload a readable PDF or DOCX CV.' });
    }
    const validation = validateCvContent(parsedText);
    if (!validation.valid && !validation.needsAiReview) return res.status(422).json({ isCv: false, error: validation.message || CV_CONTENT_ERROR, validation: validation.sections });

    const extracted = await classifyAndExtract(validation.normalizedText);
    const education = extracted.education?.[0] || {};
    const experience = extracted.experience?.[0] || {};
    const fullName = extracted.fullName || extracted.full_name || '';
    return res.status(200).json({
      isCv: true,
      firstName: extracted.firstName || fullName.split(/\s+/)[0] || '',
      lastName: extracted.lastName || fullName.split(/\s+/).slice(1).join(' ') || '',
      fullName,
      email: extracted.email || '',
      phone: extracted.phone || '',
      location: extracted.location || '',
      headline: extracted.headline || extracted.professional_title || '',
      education: [education.degree, education.school_name || education.institution].filter(Boolean).join(' - '),
      graduationYear: education.graduationYear || '',
      experienceRole: experience.job_title || experience.role || '',
      experienceDetail: experience.description || (experience.responsibilities || []).join('\n') || '',
      skills: (extracted.skills || []).map((skill) => typeof skill === 'string' ? skill : skill.skill_name).filter(Boolean),
      languages: (extracted.languages || []).map((language) => typeof language === 'string' ? language : language.language_name).filter(Boolean),
      jobPreference: typeof (extracted.jobPreference || extracted.job_preferences) === 'string'
        ? (extracted.jobPreference || extracted.job_preferences)
        : extracted.jobPreferences?.workMode || extracted.jobPreferences?.employmentType || '',
    });
  } catch (error) {
    return res.status(422).json({ isCv: false, error: CV_CONTENT_ERROR });
  } finally {
    await removeFile(req.file);
  }
}

function parseJson(value, fallback = []) {
  if (Array.isArray(value)) return value;
  try { return value ? JSON.parse(value) : fallback; } catch { return fallback; }
}

async function getAnalysis(req, res) {
  try {
    const [rows] = await db.execute(
      `SELECT c.id, c.file_name, c.file_url, c.file_size, c.mime_type, c.parsed_text, c.ai_extracted_data,
              a.extracted_skills, a.extracted_experience, a.extracted_education, a.extracted_languages, a.extracted_certifications,
              a.cv_score, a.readability_score, a.keyword_match_score, a.recommendations, a.analysis_status, a.analyzed_at
       FROM cvs c LEFT JOIN cv_analysis a ON a.cv_id = c.id WHERE c.id = ? AND c.user_id = ? LIMIT 1`,
      [req.params.id, req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ success: false, message: 'CV analysis not found.' });
    const row = rows[0];
    const extracted = parseJson(row.ai_extracted_data, {});
    const analysis = {
      ...row,
      parsed_text: undefined,
      ...extracted,
      cvScore: row.cv_score,
      readability: row.readability_score,
      keywordMatch: row.keyword_match_score,
      skills: parseJson(row.extracted_skills, extracted.skills || []),
      experience: parseJson(row.extracted_experience, extracted.experience || []),
      education: parseJson(row.extracted_education, extracted.education || []),
      languages: parseJson(row.extracted_languages, extracted.languages || []),
      certifications: parseJson(row.extracted_certifications, extracted.certifications || []),
      recommendations: parseJson(row.recommendations, extracted.recommendations || []),
    };
    analysis.jobMatches = await getPublishedJobMatches(analysis);
    const bestMatch = analysis.jobMatches.find((job) => job.match_score !== null);
    analysis.matchScore = bestMatch?.match_score ?? null;
    analysis.bestMatchJob = bestMatch ? {
      id: bestMatch.id,
      title: bestMatch.title,
      company_name: bestMatch.company_name,
    } : null;
    return res.json({ success: true, is_cv: true, data: analysis });
  } catch (error) { return res.status(500).json({ success: false, message: 'Unable to load CV analysis.' }); }
}

async function syncProfile(req, res) {
  const connection = await db.getConnection();
  try {
    const [rows] = await connection.execute(
      `SELECT c.ai_extracted_data, a.extracted_skills, a.extracted_experience, a.extracted_education, a.extracted_languages
       FROM cvs c LEFT JOIN cv_analysis a ON a.cv_id = c.id WHERE c.id = ? AND c.user_id = ? LIMIT 1`,
      [req.params.id, req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ success: false, message: 'CV analysis not found.' });
    const data = req.body && (req.body.skills || req.body.experience || req.body.education || req.body.languages || req.body.fullName || req.body.firstName || req.body.lastName)
      ? { ...req.body, fullName: req.body.fullName || [req.body.firstName, req.body.lastName].filter(Boolean).join(' '), firstName: req.body.firstName || '', lastName: req.body.lastName || '', professional_title: req.body.headline || req.body.professional_title, full_name: req.body.fullName || [req.body.firstName, req.body.lastName].filter(Boolean).join(' ') || req.body.full_name }
      : {
        ...parseJson(rows[0].ai_extracted_data, {}),
        skills: parseJson(rows[0].extracted_skills),
        experience: parseJson(rows[0].extracted_experience),
        education: parseJson(rows[0].extracted_education),
        languages: parseJson(rows[0].extracted_languages),
      };
    await connection.beginTransaction();
      await connection.execute(
        `UPDATE cvs SET ai_extracted_data = ?, ai_analysis_score = ? WHERE id = ? AND user_id = ?`,
        [JSON.stringify(data), data.cvScore || 0, req.params.id, req.user.id]
      );
      const fullName = data.fullName || data.full_name || [data.firstName, data.lastName].filter(Boolean).join(' ') || null;
      await connection.execute(
        'UPDATE users SET full_name = COALESCE(NULLIF(?, \'\'), full_name), email = COALESCE(NULLIF(?, \'\'), email), phone = COALESCE(NULLIF(?, \'\'), phone) WHERE id = ?',
        [fullName, data.email || '', data.phone || '', req.user.id]
      );
      await connection.execute(
        `UPDATE cv_analysis SET extracted_skills = ?, extracted_experience = ?, extracted_education = ?, extracted_languages = ?, extracted_certifications = ?, cv_score = ?, readability_score = ?, keyword_match_score = ?, recommendations = ?, analysis_status = 'completed', analyzed_at = NOW() WHERE cv_id = ?`,
        [JSON.stringify(data.skills || []), JSON.stringify(data.experience || []), JSON.stringify(data.education || []), JSON.stringify(data.languages || []), JSON.stringify(data.certifications || []), data.cvScore || 0, data.readability || 0, data.matchScore || data.keywordMatch || 0, JSON.stringify(data.recommendations || []), req.params.id]
      );
    await connection.execute(
      'INSERT INTO job_seeker_profiles (user_id, headline, profile_completion_percentage) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE headline = VALUES(headline), profile_completion_percentage = VALUES(profile_completion_percentage)',
      [req.user.id, data.professional_title || null, data.profileCompletion || 0]
    );
    const [profileRows] = await connection.execute(
      'SELECT id FROM job_seeker_profiles WHERE user_id = ? LIMIT 1',
      [req.user.id]
    );
    if (!profileRows[0]) throw new Error('Unable to create seeker profile.');

    await connection.execute('UPDATE job_seeker_profiles SET education = ?, skills = ?, languages = ?, parsed_json_payload = ?, updated_at = NOW() WHERE user_id = ?', [JSON.stringify(data.education || []), JSON.stringify(data.skills || []), JSON.stringify(data.languages || []), JSON.stringify(data), req.user.id]);
    await connection.commit();
    return res.json({ success: true, message: 'Your profile was updated from the analyzed CV.', profile_completion_percentage: data.profileCompletion || 0 });
  } catch (error) {
    await connection.rollback();
    return res.status(500).json({ success: false, message: 'Unable to sync CV data to your profile.' });
  } finally { connection.release(); }
}

module.exports = { uploadAndAnalyze, validateAndParse, getAnalysis, syncProfile, getCurrentCv };
