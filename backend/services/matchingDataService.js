const db = require('../config/db');
const { classifyAndExtract, localParse } = require('./cvAnalysisService');
const { parseJson, flatten } = require('./unifiedMatchingService');

const CV_MODEL = 'gemini-2.5-flash';
const EMBEDDING_MODEL = 'gemini-embedding-001';
const AI_TIMEOUT_MS = 12000;
const candidateJobs = new Map();
const SOFT_SKILL_NAMES = new Set([
  'adaptability', 'collaboration', 'communication', 'critical thinking',
  'leadership', 'problem solving', 'project management', 'teamwork',
  'time management',
]);

function unique(values) {
  const seen = new Set();
  return values.map((value) => String(value || '').trim())
    .filter((value) => {
      const key = value.toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function list(value) {
  return unique(flatten(value));
}

function isSoftSkill(skill) {
  return SOFT_SKILL_NAMES.has(String(skill || '').toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim());
}

function inferSector(values) {
  const text = values.map((value) => String(value || '')).join(' ').toLowerCase();
  const sectors = [
    [/\b(software|developer|programming|computer science|technology|information technology|data science|cybersecurity)\b/, 'Technology & Software'],
    [/\b(accounting|accountant|finance|banking|auditing|bookkeeping)\b/, 'Accounting & Finance'],
    [/\b(marketing|advertising|public relations|brand management)\b/, 'Marketing'],
    [/\b(agriculture|horticulture|agronomy|agronomist|farming|crop production)\b/, 'Agriculture & Horticulture'],
    [/\b(healthcare|nursing|nurse|medical|pharmacy|public health)\b/, 'Healthcare'],
    [/\b(education|teacher|teaching|lecturer|professor)\b/, 'Education'],
    [/\b(engineering|engineer|construction|architecture)\b/, 'Engineering'],
    [/\b(human resources|recruitment|talent acquisition)\b/, 'Human Resources'],
    [/\b(sales|retail|business development)\b/, 'Sales'],
  ];
  return sectors.find(([pattern]) => pattern.test(text))?.[1] || '';
}

function educationLevel(values) {
  const text = values.map((value) => typeof value === 'string'
    ? value
    : [value?.degree, value?.field_of_study, value?.fieldOfStudy].filter(Boolean).join(' '))
    .join(' ').toLowerCase();
  if (/\b(phd|doctorate|doctoral)\b/.test(text)) return 'phd';
  if (/\b(master|masters|msc|mba)\b/.test(text)) return 'master';
  if (/\b(bachelor|bachelors|bsc|undergraduate)\b/.test(text)) return 'bachelor';
  if (/\b(diploma|tvet|associate)\b/.test(text)) return 'diploma';
  if (/\b(certificate|certification)\b/.test(text)) return 'certificate';
  if (/\b(high school|secondary)\b/.test(text)) return 'high_school';
  return '';
}

function normalizeEducationLevel(value, education) {
  const text = `${value || ''} ${education.map((item) => typeof item === 'string'
    ? item
    : [item?.degree, item?.field_of_study, item?.fieldOfStudy].filter(Boolean).join(' ')).join(' ')}`.toLowerCase();
  return educationLevel([text]);
}

function normalizeCandidate(extracted = {}) {
  const skillGroups = extracted.skillGroups || {};
  const skills = Array.isArray(extracted.skills) ? extracted.skills : [];
  const allTechnicalSkills = unique([
    ...list(extracted.technical_skills || extracted.technicalSkills),
    ...list(skillGroups.technical),
    ...list(skillGroups.tools),
    ...skills.filter((skill) => !/soft/i.test(String(skill?.skill_category || skill?.category || '')))
      .map((skill) => typeof skill === 'string' ? skill : skill?.skill_name || skill?.name),
  ]);
  const technicalSkills = allTechnicalSkills.filter((skill) => !isSoftSkill(skill));
  const softSkills = unique([
    ...list(extracted.soft_skills || extracted.softSkills),
    ...list(skillGroups.soft),
    ...skills.filter((skill) => /soft/i.test(String(skill?.skill_category || skill?.category || '')))
      .map((skill) => typeof skill === 'string' ? skill : skill?.skill_name || skill?.name),
    ...allTechnicalSkills.filter(isSoftSkill),
  ]);
  const experience = Array.isArray(extracted.experience) ? extracted.experience : [];
  const education = Array.isArray(extracted.education) ? extracted.education : [];
  const jobTitles = unique([
    ...list(extracted.job_titles || extracted.jobTitles),
    extracted.professional_title,
    extracted.headline,
    ...experience.map((entry) => entry?.job_title || entry?.role || entry?.title),
  ]);
  const years = Number(extracted.experience_years ?? extracted.yearsOfExperience);
  const sector = String(extracted.sector || extracted.job_category || inferSector([
    ...jobTitles,
    ...technicalSkills,
    ...education.map((entry) => entry?.field_of_study || entry?.degree),
  ])).trim();
  const educationField = String(extracted.education_field || extracted.educationField
    || education.find((entry) => entry?.field_of_study || entry?.fieldOfStudy)?.field_of_study
    || '').trim();
  const summary = String([
    sector && `Field: ${sector}`,
    jobTitles.length && `Roles: ${jobTitles.join(', ')}`,
    technicalSkills.length && `Technical skills: ${technicalSkills.join(', ')}`,
    Number.isFinite(years) && years >= 0 && `Experience: ${years} years`,
    educationField && `Education: ${educationField}`,
  ].filter(Boolean).join('. ')).slice(0, 3000);

  return {
    sector,
    job_titles: jobTitles,
    technical_skills: technicalSkills,
    soft_skills: softSkills,
    experience_years: Number.isFinite(years) && years >= 0 ? years : 0,
    experience_level: extracted.experience_level || extracted.experienceLevel || '',
    education_level: normalizeEducationLevel(extracted.education_level || extracted.educationLevel, education),
    education_field: educationField,
    summary,
  };
}

function inferJob(job = {}) {
  const requiredSkills = list(job.required_skills || job.requiredSkills);
  const preferredSkills = list(job.preferred_skills || job.preferredSkills);
  const description = String(job.description || '');
  const expMatch = description.match(/\b(?:minimum|min\.?)\s*(\d+(?:\.\d+)?)\s*\+?\s*years?\b|\b(\d+(?:\.\d+)?)\s*\+?\s*years?\s+(?:of\s+)?experience\b/i);
  const education = String(job.education_qualification || job.required_education || '');
  const sector = String(job.sector || job.category || inferSector([job.title, description, requiredSkills.join(' ')]));
  const summary = [job.title, sector, job.description, requiredSkills.join(', '), preferredSkills.join(', ')]
    .filter(Boolean).join('. ').slice(0, 3000);
  return {
    title: String(job.title || ''),
    sector,
    required_skills: requiredSkills,
    preferred_skills: preferredSkills,
    soft_skills: [],
    min_experience_years: Number(expMatch?.[1] || expMatch?.[2] || 0),
    education_level: educationLevel([education]) ? educationLevel([education]) : education,
    education_field: '',
    summary,
  };
}

async function generateEmbedding(text) {
  if (!process.env.GEMINI_API_KEY || !String(text || '').trim()) return null;
  const { GoogleGenAI } = require('@google/genai');
  const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  let timeout;
  try {
    const response = await Promise.race([
      client.models.embedContent({
        model: process.env.GEMINI_EMBEDDING_MODEL || EMBEDDING_MODEL,
        contents: String(text).slice(0, 8000),
      }),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Gemini embedding request timed out.')), AI_TIMEOUT_MS);
      }),
    ]);
    const values = response.embeddings?.[0]?.values;
    if (!Array.isArray(values) || !values.length || values.some((value) => !Number.isFinite(Number(value)))) {
      throw new Error('Gemini returned an invalid embedding vector.');
    }
    return values.map(Number);
  } catch (error) {
    console.warn('Semantic embedding unavailable; matching will use deterministic domain and role evidence:', error.message);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function prepareCandidateData(extracted) {
  const parsedCvData = normalizeCandidate(extracted);
  const cvEmbedding = await generateEmbedding(parsedCvData.summary);
  return { parsedCvData, cvEmbedding };
}

async function extractJobWithGemini(job, fallback) {
  if (!process.env.GEMINI_API_KEY) return fallback;
  const { GoogleGenAI } = require('@google/genai');
  const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const prompt = `Extract job requirements into JSON only. Do not invent requirements. Keep required and preferred technical skills separate. Use min_experience_years as a number or null. education_level must be high_school, certificate, diploma, bachelor, master, phd, or null; include education_field when explicit. Return {\"sector\":\"\",\"required_skills\":[],\"preferred_skills\":[],\"soft_skills\":[],\"min_experience_years\":null,\"education_level\":null,\"education_field\":\"\",\"summary\":\"\"}. Job data: ${JSON.stringify({
    title: job.title,
    sector: job.sector || job.category,
    description: String(job.description || '').slice(0, 12000),
    required_skills: fallback.required_skills,
    preferred_skills: fallback.preferred_skills,
    education_qualification: job.education_qualification || job.required_education,
    experience_level: job.experience_level,
  })}`;
  let timeout;
  try {
    const response = await Promise.race([
      client.models.generateContent({
        model: process.env.GEMINI_MATCHING_MODEL || CV_MODEL,
        contents: prompt,
        config: { temperature: 0, responseMimeType: 'application/json' },
      }),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Gemini job extraction timed out.')), AI_TIMEOUT_MS);
      }),
    ]);
    const content = typeof response.text === 'function' ? response.text() : response.text;
    const parsed = JSON.parse(String(content || '{}').replace(/^```(?:json)?\s*|\s*```$/g, ''));
    const evidence = `${job.title || ''} ${job.sector || job.category || ''} ${job.description || ''}`.toLowerCase();
    const grounded = (values) => list(values).filter((value) => evidence.includes(value.toLowerCase()));
    const educationEvidence = `${job.education_qualification || job.required_education || ''} ${job.description || ''}`.toLowerCase();
    const educationLevel = String(parsed.education_level || '').toLowerCase();
    const supportedEducation = /high.school|secondary|certificate|diploma|bachelor|master|phd|doctorate/.test(educationEvidence);
    const parsedSector = String(parsed.sector || '').trim();
    const parsedEducationField = String(parsed.education_field || '').trim();
    const normalizedSummary = [
      job.title,
      fallback.sector,
      job.description,
      ...fallback.required_skills,
      ...fallback.preferred_skills,
    ].filter(Boolean).join('. ').slice(0, 3000);
    return {
      ...fallback,
      sector: parsedSector && evidence.includes(parsedSector.toLowerCase()) ? parsedSector : fallback.sector,
      required_skills: unique([...fallback.required_skills, ...grounded(parsed.required_skills)]),
      preferred_skills: unique([...fallback.preferred_skills, ...grounded(parsed.preferred_skills)]),
      soft_skills: grounded(parsed.soft_skills),
      education_level: supportedEducation && educationEvidence.includes(educationLevel)
        ? educationLevel : fallback.education_level,
      education_field: parsedEducationField && educationEvidence.includes(parsedEducationField.toLowerCase())
        ? parsedEducationField : fallback.education_field,
      summary: normalizedSummary,
    };
  } catch (error) {
    console.warn('Gemini job extraction unavailable; deterministic requirements will be used:', error.message);
    return fallback;
  } finally {
    clearTimeout(timeout);
  }
}

async function prepareJobData(job, { useGemini = true } = {}) {
  const fallback = inferJob(job);
  const parsedJobData = useGemini ? await extractJobWithGemini(job, fallback) : fallback;
  const jobEmbedding = await generateEmbedding(parsedJobData.summary);
  return { parsedJobData, jobEmbedding };
}

async function ensureCandidateProfile(userId) {
  if (candidateJobs.has(userId)) return candidateJobs.get(userId);
  const task = (async () => {
    const [[profile]] = await db.execute(
      `SELECT user_id, headline, job_category, experience_level, education_level, location, city,
              skills, education, raw_cv_text, parsed_json_payload, parsed_cv_data, cv_embedding, cv_parsed_at,
              preferred_job_type, preferred_work_mode, work_setup, job_type
       FROM job_seeker_profiles WHERE user_id = ? LIMIT 1`,
      [userId],
    );
    const [[cv]] = await db.execute(
      `SELECT ai_extracted_data, parsed_text FROM cvs
       WHERE user_id = ? AND is_active = TRUE
       ORDER BY is_primary DESC, upload_date DESC LIMIT 1`,
      [userId],
    );
    if (!profile || !cv) return null;

    let parsedCvData = parseJson(profile.parsed_cv_data, null);
    const sourceData = parseJson(cv.ai_extracted_data, parseJson(profile.parsed_json_payload, {}));
    if (!parsedCvData || !profile.cv_parsed_at) {
      let extracted = sourceData;
      const hasExtractedFacts = Array.isArray(extracted.skills) || Array.isArray(extracted.experience) || extracted.headline;
      if (!hasExtractedFacts && (cv.parsed_text || profile.raw_cv_text)) {
        try {
          extracted = await classifyAndExtract(cv.parsed_text || profile.raw_cv_text);
        } catch (error) {
          console.warn(`CV structured extraction backfill failed for user ${userId}:`, error.message);
          extracted = localParse(cv.parsed_text || profile.raw_cv_text);
        }
      }
      parsedCvData = normalizeCandidate({
        ...extracted,
        skills: extracted.skills || profile.skills,
        education: extracted.education || parseJson(profile.education, []),
        headline: extracted.headline || profile.headline,
        experience_level: extracted.experience_level || profile.experience_level,
        education_level: extracted.education_level || profile.education_level,
      });
    }
    let cvEmbedding = parseJson(profile.cv_embedding, null);
    if (!Array.isArray(cvEmbedding)) cvEmbedding = await generateEmbedding(parsedCvData.summary);
    await db.execute(
      `UPDATE job_seeker_profiles
       SET parsed_cv_data = ?, cv_embedding = ?, cv_parsed_at = COALESCE(cv_parsed_at, NOW()),
           job_category = COALESCE(NULLIF(job_category, ''), NULLIF(?, '')),
           updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ?`,
      [JSON.stringify(parsedCvData), cvEmbedding ? JSON.stringify(cvEmbedding) : null, parsedCvData.sector, userId],
    );
    return {
      ...profile,
      parsed_cv_data: parsedCvData,
      cv_embedding: cvEmbedding,
      parsed_json_payload: parseJson(profile.parsed_json_payload, {}),
      profile: {
        ...profile,
        parsed_cv_data: parsedCvData,
        cv_embedding: cvEmbedding,
      },
      cv: sourceData,
    };
  })().finally(() => candidateJobs.delete(userId));
  candidateJobs.set(userId, task);
  return task;
}

async function backfillMissingMatchingData() {
  const [jobs] = await db.execute(
    `SELECT * FROM jobs
     WHERE status IN ('active', 'published')
       AND approval_status = 'approved'
       AND is_approved = TRUE
       AND is_active = TRUE
       AND (deadline IS NULL OR deadline >= CURDATE())
       AND (parsed_job_data IS NULL OR job_parsed_at IS NULL)
     ORDER BY id`,
  );
  for (const job of jobs) {
    try {
      const prepared = await prepareJobData(job);
      await db.execute(
        `UPDATE jobs SET parsed_job_data = ?, job_embedding = ?, job_parsed_at = NOW()
         WHERE id = ? AND (parsed_job_data IS NULL OR job_parsed_at IS NULL)`,
        [JSON.stringify(prepared.parsedJobData), prepared.jobEmbedding ? JSON.stringify(prepared.jobEmbedding) : null, job.id],
      );
    } catch (error) {
      console.error(`Job matching-data backfill failed for job ${job.id}:`, error.message);
    }
  }

  const [profiles] = await db.execute(
    `SELECT jsp.user_id, jsp.headline, jsp.job_category, jsp.experience_level, jsp.education_level,
            jsp.skills, jsp.education, jsp.raw_cv_text, jsp.parsed_json_payload,
            jsp.parsed_cv_data, jsp.cv_embedding, jsp.cv_parsed_at,
            jsp.preferred_job_type, jsp.preferred_work_mode, jsp.work_setup, jsp.job_type,
            c.ai_extracted_data, c.parsed_text
     FROM job_seeker_profiles jsp
     JOIN cvs c ON c.id = (
       SELECT latest.id FROM cvs latest
       WHERE latest.user_id = jsp.user_id AND latest.is_active = TRUE
       ORDER BY latest.is_primary DESC, latest.upload_date DESC LIMIT 1
     )
     WHERE jsp.parsed_cv_data IS NULL OR jsp.cv_parsed_at IS NULL
     ORDER BY jsp.user_id`,
  );
  for (const profile of profiles) {
    try {
      await ensureCandidateProfile(profile.user_id);
    } catch (error) {
      console.error(`CV matching-data backfill failed for user ${profile.user_id}:`, error.message);
    }
  }
  return { jobs: jobs.length, profiles: profiles.length };
}

module.exports = {
  normalizeCandidate,
  inferJob,
  prepareCandidateData,
  prepareJobData,
  ensureCandidateProfile,
  backfillMissingMatchingData,
};
