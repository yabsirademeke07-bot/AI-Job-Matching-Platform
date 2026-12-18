const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const mammoth = require('mammoth');
const JSZip = require('jszip');
const { DOMParser } = require('@xmldom/xmldom');
const WordExtractor = require('word-extractor');
const parseRTF = require('rtf-parser');
const { calculateUnifiedMatch } = require('./unifiedMatchingService');

const CV_FIELDS = ['fullName', 'email', 'phone', 'headline', 'skills', 'experience', 'education', 'certifications', 'languages'];
const INVALID_MARKERS = ['invoice', 'electric bill', 'utility bill', 'receipt', 'bank statement', 'purchase order', 'table of contents'];
const SECTION_MARKERS = ['resume', 'curriculum vitae', 'professional summary', 'summary', 'experience', 'employment', 'work history', 'career', 'projects', 'professional background', 'internship', 'roles', 'education', 'academic', 'university', 'college', 'degree', 'bsc', 'msc', 'diploma', 'studies', 'school', 'certifications', 'skills', 'technologies', 'tools', 'competencies', 'proficiencies', 'expertise', 'stack', 'languages', 'abilities', 'objective'];
const LOCATION_WORDS = ['addis ababa', 'ethiopia', 'nairobi', 'kenya', 'lagos', 'nigeria', 'kigali', 'rwanda', 'dire dawa', 'bahir dar'];
const AI_ANALYSIS_TIMEOUT_MS = 12000;
const MAX_OCR_PDF_PAGES = 10;
const SKILL_CATALOG = {
  technical: ['javascript', 'typescript', 'react', 'next.js', 'node.js', 'nodejs', 'express', 'python', 'java', 'c#', 'c++', 'sql', 'mysql', 'postgresql', 'mongodb', 'redis', 'aws', 'azure', 'gcp', 'docker', 'kubernetes', 'git', 'html', 'css', 'tailwind', 'php', 'laravel', 'django', 'flask', 'spring', 'machine learning', 'data analysis', 'networking', 'linux', 'cisco packet tracer', 'rest api', 'graphql', 'terraform', 'jenkins', 'figma', 'excel', 'power bi'],
  soft: ['communication', 'leadership', 'teamwork', 'problem solving', 'time management', 'adaptability', 'collaboration', 'critical thinking', 'team leadership', 'project management'],
};

async function extractText(file) {
  const buffer = file.buffer || await fs.readFile(file.path);
  const extension = path.extname(file.originalname).toLowerCase();
  if (extension === '.txt') return normalizeExtractedText(buffer.toString('utf8'));
  if (extension === '.docx') {
    const result = await mammoth.extractRawText({ buffer });
    return normalizeExtractedText(result.value);
  }
  if (extension === '.doc') {
    const extractor = new WordExtractor();
    if (file.path) {
      const document = await extractor.extract(file.path);
      return normalizeExtractedText(document.getBody());
    }
    const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'jobmatch-cv-'));
    const temporaryPath = path.join(temporaryDirectory, 'upload.doc');
    try {
      await fs.writeFile(temporaryPath, buffer);
      const document = await extractor.extract(temporaryPath);
      return normalizeExtractedText(document.getBody());
    } finally {
      await fs.rm(temporaryDirectory, { recursive: true, force: true });
    }
  }
  if (extension === '.rtf') {
    const document = await new Promise((resolve, reject) => {
      parseRTF.string(buffer.toString('latin1'), (error, parsedDocument) => {
        if (error) return reject(error);
        resolve(parsedDocument);
      });
    });
    const text = document.content
      .map((item) => (Array.isArray(item.content)
        ? item.content.map((span) => span.value || '').join('')
        : item.value || ''))
      .join('\n');
    return normalizeExtractedText(text);
  }
  if (extension === '.odt') {
    const archive = await JSZip.loadAsync(buffer);
    const contentFile = archive.file('content.xml');
    if (!contentFile) throw new Error('Could not read the ODT document content.');
    const xmlDocument = new DOMParser().parseFromString(await contentFile.async('string'), 'text/xml');
    const text = Array.from(xmlDocument.getElementsByTagName('*'))
      .filter((element) => element.nodeName === 'text:p' || element.nodeName === 'text:h')
      .map((element) => element.textContent)
      .join('\n');
    return normalizeExtractedText(text);
  }
  if (extension === '.pdf') {
    let parser;
    let parserModule;
    try {
      parserModule = await import('pdf-parse');
      const pdfParser = parserModule.default || parserModule;
      if (typeof pdfParser === 'function') {
        const result = await pdfParser(buffer);
        const parsedText = normalizeExtractedText(result?.text || '');
        return parsedText || extractPdfLiteralText(buffer) || extractPdfPrintableText(buffer);
      }
      if (typeof pdfParser.PDFParse !== 'function') {
        throw new Error('The installed pdf-parse module exposes no supported parser.');
      }
      parser = new pdfParser.PDFParse({ data: buffer });
      let parsedText = normalizeExtractedText((await parser.getText()).text || '');
      if (parsedText.split(/\s+/).filter(Boolean).length < 20) {
        try {
          const ocrText = await extractPdfOcrText(parser);
          if (ocrText.split(/\s+/).filter(Boolean).length > parsedText.split(/\s+/).filter(Boolean).length) {
            parsedText = ocrText;
          }
        } catch (error) {
          console.warn('PDF OCR fallback failed:', error.message);
        }
      }
      return parsedText || extractPdfLiteralText(buffer) || extractPdfPrintableText(buffer);
    } catch (error) {
      if (parserModule?.PasswordException && error instanceof parserModule.PasswordException) {
        throw Object.assign(new Error('This PDF is password-protected. Remove the password and upload it again.'), { statusCode: 422 });
      }
      const fallbackText = extractPdfLiteralText(buffer) || extractPdfPrintableText(buffer);
      if (fallbackText) return fallbackText;
      if ([parserModule?.InvalidPDFException, parserModule?.FormatError]
        .some((ErrorType) => typeof ErrorType === 'function' && error instanceof ErrorType)) {
        throw Object.assign(new Error('We could not read this PDF. Please save or export it again as a standard PDF and retry.'), { statusCode: 422 });
      }
      console.warn('PDF parse failed:', error.message);
      throw error;
    } finally {
      if (parser) {
        try {
          await parser.destroy();
        } catch (error) {
          console.warn('Unable to release PDF parser resources:', error.message);
        }
      }
    }
  }
  if (['.png', '.jpg', '.jpeg', '.webp'].includes(extension)) {
    const { createWorker } = require('tesseract.js');
    const worker = await createWorker('eng');
    try { return ((await worker.recognize(buffer)).data.text || '').trim(); } finally { await worker.terminate(); }
  }
  throw new Error('Unsupported CV file type.');
}

async function extractPdfOcrText(parser) {
  const screenshots = await parser.getScreenshot({ first: MAX_OCR_PDF_PAGES, scale: 1.5 });
  if (!screenshots.pages.length) return '';

  const { createWorker } = require('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const pages = [];
    for (const page of screenshots.pages) {
      const result = await worker.recognize(Buffer.from(page.data));
      const text = normalizeExtractedText(result.data.text);
      if (text) pages.push(text);
    }
    return pages.join('\n');
  } finally {
    await worker.terminate();
  }
}

function extractPdfLiteralText(buffer) {
  const source = buffer.toString('latin1');
  const fragments = [];
  const literalPattern = /\(((?:\\.|[^\\)])*)\)/g;
  let match;
  while ((match = literalPattern.exec(source))) {
    const fragment = match[1]
      .replace(/\\([()\\])/g, '$1')
      .replace(/\\([0-7]{1,3})/g, (_escape, octal) => String.fromCharCode(parseInt(octal, 8)))
      .replace(/\\r/g, '\r')
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t')
      .replace(/\\(?:\r\n|\r|\n)/g, '');
    if (/[A-Za-z]{2}/.test(fragment)) fragments.push(fragment);
  }
  return normalizeExtractedText(fragments.join('\n'));
}

function extractPdfPrintableText(buffer) {
  const printableRuns = buffer.toString('binary').match(/[a-zA-Z0-9@+.,\s-]{4,}/g) || [];
  return normalizeExtractedText(printableRuns.join(' '));
}

function normalizeExtractedText(value) {
  return String(value || '')
    .replace(/\u0000/g, '')
    .normalize('NFKC')
    .replace(/[\u00a0\u2000-\u200b\u2028\u2029]/g, ' ')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

const CV_CONTENT_ERROR = 'We could not identify enough CV content. Please upload a readable resume containing your name or contact details and work history, projects, internships, or education.';
const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PHONE_PATTERN = /(?:\+251\s?9\d{2}[\s.-]?\d{3}[\s.-]?\d{3}|09\d{2}[\s.-]?\d{3}[\s.-]?\d{3}|\+?\d[\d\s().-]{7,}\d)/;
const EXPERIENCE_PATTERN = /\b(experience|employment|work\s+history|career|career\s+history|professional\s+background|background|projects?|internships?|roles?|responsibilities|work\s+experience|employment\s+history)\b/i;
const EDUCATION_PATTERN = /\b(education|academic|academic\s+history|studies|qualifications?|university|college|degree|b\.?\s?sc|m\.?\s?sc|diploma|school|certifications?)\b/i;
const SKILLS_PATTERN = /\b(skills?|technologies|tools|competencies|proficiencies|expertise|stack|languages|abilities)\b/i;
const CONTACT_LABEL_PATTERN = /\b(phone|mobile|contact|linkedin|github|address|email)\b/i;
const NAME_PATTERN = /(?:^|\n)\s*[A-Z][A-Za-z'\-]+(?:\s+[A-Z][A-Za-z'\-]+){1,3}\s*(?:\n|$)/m;
const CV_REJECTION_MARKERS = /\b(invoice|receipt|bill|bank statement|utility bill|purchase order)\b/i;
const NON_CV_DOCUMENT_MARKERS = /\b(course\s+(outline|description|material|handout)|course\s+syllabus|syllabus|learning\s+outcomes?|assignments?|semester|lecture\s+notes?|chapter\s+\d+|table\s+of\s+contents?)\b/i;

function hasMeaningfulValue(value) {
  if (typeof value === 'string') return value.trim().length > 0 && value.trim().toLowerCase() !== 'not specified';
  if (typeof value === 'number') return true;
  if (Array.isArray(value)) return value.length > 0;
  return Boolean(value && typeof value === 'object' && Object.keys(value).length > 0);
}

function validateCandidateProfile(data = {}) {
  const input = data && typeof data === 'object' ? data : {};
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  const location = typeof input.location === 'string' ? input.location.trim() : '';
  const hasName = name.length >= 2;
  const hasEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const hasLocation = location.length > 0;
  const hasEducation = hasMeaningfulValue(input.education);
  const hasExperience = typeof input.experience === 'number'
    || typeof input.yearsOfExperience === 'number'
    || hasMeaningfulValue(input.experience);
  const hasQualification = hasEducation || hasExperience;
  const errors = [];
  if (!hasName) errors.push('Valid candidate name is required.');
  if (!hasEmail) errors.push('Valid email address is required.');
  if (!hasQualification) errors.push('Either Education history OR Work Experience is required.');
  const result = {
    isValid: errors.length === 0,
    errors,
    data: { ...input, hasName, hasEmail, hasLocation, hasEducation, hasExperience, hasQualification },
  };
  console.log('CV VALIDATION AUDIT:', {
    inputData: input,
    checks: { hasName, hasEmail, hasLocation, hasEducation, hasExperience, hasQualification },
    isValid: result.isValid,
  });
  return result;
}

function inferValidationFields(source, lower) {
  const lines = source.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const labeledName = source.match(/(?:^|\n)\s*(?:name|full\s*name)\s*[:\-]\s*([^\n]+)/i)?.[1]?.trim();
  const email = source.match(EMAIL_PATTERN)?.[0] || '';
  const name = labeledName || lines.find((line) => {
    const cleaned = line.replace(/[|,:].*$/, '').trim();
    return cleaned.length >= 2
      && !EMAIL_PATTERN.test(line)
      && !PHONE_PATTERN.test(line)
      && !/^(resume|curriculum vitae|cv|education|experience|skills?|summary|profile|contact|location|address)\b/i.test(cleaned);
  }) || '';
  const location = source.match(/(?:location|address|city|country)\s*[:\-]\s*([^\n]+)/i)?.[1]?.trim()
    || lines.find((line) => LOCATION_WORDS.some((place) => line.toLowerCase().includes(place)))
    || '';
  return {
    name,
    email,
    location,
    education: EDUCATION_PATTERN.test(lower) ? { detected: true } : null,
    experience: EXPERIENCE_PATTERN.test(lower) ? { detected: true } : null,
  };
}

function looksLikeCv(text) {
  const source = normalizeExtractedText(text);
  const lower = source.toLowerCase();
  const wordCount = source.split(/\s+/).filter(Boolean).length;
  const hasContact = Boolean(source.match(EMAIL_PATTERN) || PHONE_PATTERN.test(source) || CONTACT_LABEL_PATTERN.test(lower) || NAME_PATTERN.test(source));
  const hasCareerEvidence = EXPERIENCE_PATTERN.test(lower) || /\b(developer|engineer|designer|analyst|manager|intern|administrator|consultant|technician|responsibilit|employment|professional)\b/i.test(lower);
  const hasEducationEvidence = EDUCATION_PATTERN.test(lower) || /\b(bachelor|master|phd|bsc|msc|diploma|university|college|degree)\b/i.test(lower);
  const isObviousNonCv = NON_CV_DOCUMENT_MARKERS.test(lower) || CV_REJECTION_MARKERS.test(lower);
  return Boolean(source) && wordCount >= 20 && hasContact && (hasCareerEvidence || hasEducationEvidence) && !isObviousNonCv;
}

function validateCvContent(text) {
  const source = normalizeExtractedText(text);
  const lower = source.toLowerCase();
  const wordCount = source.split(/\s+/).filter(Boolean).length;
  const fields = inferValidationFields(source, lower);
  const profileValidation = validateCandidateProfile(fields);
  const sections = {
    experience: EXPERIENCE_PATTERN.test(lower),
    education: EDUCATION_PATTERN.test(lower),
    skills: SKILLS_PATTERN.test(lower),
    contact: Boolean(fields.email || PHONE_PATTERN.test(source) || CONTACT_LABEL_PATTERN.test(lower) || fields.name),
  };
  const rejectedDocument = NON_CV_DOCUMENT_MARKERS.test(lower) || CV_REJECTION_MARKERS.test(lower);
  const hasPhoneContact = PHONE_PATTERN.test(source);
  const hasContact = profileValidation.data.hasEmail || hasPhoneContact;
  const hasQualification = profileValidation.data.hasQualification || sections.skills;
  const valid = Boolean(source) && !rejectedDocument && profileValidation.data.hasName && hasContact && hasQualification;
  let message = null;
  if (!source) message = 'We could not read any text from this document. Please upload a text-based PDF or DOCX, not a blank or image-only file.';
  else if (!profileValidation.data.hasName) message = 'We could not find a valid candidate name in this document.';
  else if (!hasContact) message = 'We could not find an email address or phone number in this document.';
  else if (!hasQualification || rejectedDocument) message = CV_CONTENT_ERROR;
  const needsAiReview = !valid && !rejectedDocument && wordCount >= 10 && sections.contact && hasQualification;
  return { valid, needsAiReview, sections, wordCount, normalizedText: source, message, errors: profileValidation.errors };
}

function normalizeSkill(value) {
  return String(value || '').toLowerCase().trim().replace(/nodejs/g, 'node.js').replace(/problem-solving/g, 'problem solving');
}

function skillObject(value, category) {
  const name = normalizeSkill(typeof value === 'string' ? value : value?.skill_name || value?.name);
  if (!name) return null;
  return { skill_name: name, skill_category: String(typeof value === 'object' ? value.skill_category || category : category), proficiency_level: typeof value === 'object' && value.proficiency_level ? value.proficiency_level : 'intermediate', years_of_experience: typeof value === 'object' ? value.years_of_experience ?? null : null };
}

function titleCaseName(value) {
  return String(value || '').replace(/[^A-Za-z\s'-]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).map((part) => part.split(/([-'])/).map((piece) => /[-']/.test(piece) ? piece : piece.charAt(0).toUpperCase() + piece.slice(1).toLowerCase()).join('')).join(' ');
}

function splitName(value) {
  const parts = titleCaseName(value).split(' ').filter(Boolean);
  return { firstName: parts[0] || '', lastName: parts.slice(1).join(' '), fullName: parts.join(' ') };
}

function extractLabeledName(text) {
  const source = String(text || '').replace(/\r/g, '\n');
  const firstName = source.match(/\b(?:first\s*name|given\s*name)\s*[:\-]\s*([A-Za-z][A-Za-z'\-]*(?:\s+[A-Za-z][A-Za-z'\-]*){0,3}?)(?=[,;\s]+(?:last\s*name|surname|family\s*name|email|phone|mobile)\b|\n|$)/i)?.[1]?.trim() || '';
  const lastName = source.match(/\b(?:last\s*name|surname|family\s*name)\s*[:\-]\s*([A-Za-z][A-Za-z'\-]*(?:\s+[A-Za-z][A-Za-z'\-]*){0,3}?)(?=[,;\s]+(?:first\s*name|given\s*name|email|phone|mobile)\b|\n|$)/i)?.[1]?.trim() || '';
  if (!firstName && !lastName) return { firstName: '', lastName: '', fullName: '' };
  return { firstName: titleCaseName(firstName), lastName: titleCaseName(lastName), fullName: [firstName, lastName].filter(Boolean).map(titleCaseName).join(' ') };
}

function normalizeName(value, text, email) {
  const candidate = String(value || '').replace(/^name\s*:\s*/i, '').replace(/\s+/g, ' ').trim();
  const lower = candidate.toLowerCase();
  const roleWords = /engineer|developer|specialist|manager|analyst|consultant|administrator|designer|student|professional|coordinator/;
  if (candidate && candidate.split(' ').length >= 2 && candidate.split(' ').length <= 4 && !LOCATION_WORDS.some((place) => lower.includes(place)) && !roleWords.test(lower)) return titleCaseName(candidate);
  const lines = String(text || '').split(/\r?\n/).map((line) => line.replace(/[^A-Za-z\s'-]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 3);
  const heading = lines.find((line) => {
    const words = line.split(' ');
    const lowerLine = line.toLowerCase();
    return words.length >= 2 && words.length <= 3 && words.every((word) => /^[A-Z][a-z'-]+$/.test(word) || /^[A-Z]+$/.test(word)) && !LOCATION_WORDS.some((place) => lowerLine.includes(place)) && !SECTION_MARKERS.includes(lowerLine) && !roleWords.test(lowerLine);
  });
  if (heading) return titleCaseName(heading);
  const prefix = String(email || '').split('@')[0].replace(/[._-]+/g, ' ').replace(/\d+/g, ' ').trim();
  return titleCaseName(prefix);
}

function cleanAnalysis(value) {
  const analysis = value && typeof value === 'object' ? value : {};
  const skillGroups = analysis.skills && !Array.isArray(analysis.skills) ? analysis.skills : {};
  const skills = (Array.isArray(analysis.skills) ? analysis.skills : [
    ...(skillGroups.technical || []).map((item) => skillObject(item, 'technical')),
    ...(skillGroups.tools || []).map((item) => skillObject(item, 'tools')),
    ...(skillGroups.soft || []).map((item) => skillObject(item, 'soft')),
  ]).map((item) => skillObject(item, item?.skill_category || 'technical')).filter(Boolean).filter((item, index, list) => list.findIndex((candidate) => candidate.skill_name === item.skill_name) === index);
  const email = String(analysis.email || '').trim().match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || '';
  const labeledName = extractLabeledName(analysis.rawText);
  const fullName = labeledName.fullName || normalizeName(analysis.fullName || analysis.full_name, analysis.rawText, email);
  const name = labeledName.fullName ? labeledName : splitName(analysis.fullName || analysis.full_name || fullName);
  const firstName = labeledName.firstName || analysis.firstName || name.firstName;
  const lastName = labeledName.lastName || analysis.lastName || name.lastName;
  const education = Array.isArray(analysis.education) ? analysis.education.map((item) => ({ school_name: item.institution || item.school_name || null, degree: item.degree || null, field_of_study: item.field_of_study || null, start_date: item.start_date || null, end_date: item.end_date || null, graduationYear: item.graduationYear || null, gpa: item.gpa || null, is_current: Boolean(item.is_current), description: item.description || null })) : [];
  const experience = Array.isArray(analysis.experience) ? analysis.experience.map((item) => ({ company_name: item.company || item.company_name || null, job_title: item.role || item.job_title || null, employment_type: item.employment_type || 'contract', location: item.location || null, start_date: item.start_date || null, end_date: item.end_date || null, duration: item.duration || null, is_current: Boolean(item.is_current || /present|current/i.test(item.duration || '')), description: Array.isArray(item.responsibilities) ? item.responsibilities.join('\n') : item.description || null, responsibilities: Array.isArray(item.responsibilities) ? item.responsibilities : [], years_of_experience: item.years_of_experience ?? null })) : [];
  const reportedYears = Number(analysis.yearsOfExperience ?? analysis.years_of_experience);
  const yearsOfExperience = Number.isFinite(reportedYears) && reportedYears >= 0
    ? reportedYears
    : estimateYearsOfExperience(experience, analysis.rawText);
  const experienceLevel = normalizeExperienceLevel(
    analysis.experienceLevel || analysis.experience_level,
    yearsOfExperience,
    analysis.professional_title || analysis.headline,
  );
  const technicalSkills = [...new Set([
    ...(skillGroups.technical || []),
    ...(skillGroups.tools || []),
    ...(Array.isArray(analysis.technical_skills) ? analysis.technical_skills : []),
    ...skills.filter((item) => item.skill_category !== 'soft').map((item) => item.skill_name),
  ].map((item) => String(item || '').trim()).filter(Boolean))];
  const softSkills = [...new Set([
    ...(skillGroups.soft || []),
    ...(Array.isArray(analysis.soft_skills) ? analysis.soft_skills : []),
    ...skills.filter((item) => item.skill_category === 'soft').map((item) => item.skill_name),
  ].map((item) => String(item || '').trim()).filter(Boolean))];
  const jobTitles = [...new Set([
    ...(Array.isArray(analysis.job_titles) ? analysis.job_titles : []),
    analysis.professional_title || analysis.headline,
    ...experience.map((item) => item.job_title),
  ].map((item) => String(item || '').trim()).filter(Boolean))];
  const educationField = String(
    analysis.education_field
      || education.find((item) => item.field_of_study)?.field_of_study
      || '',
  ).trim();
  const sectorText = [
    analysis.sector,
    ...jobTitles,
    educationField,
    ...technicalSkills,
  ].join(' ').toLowerCase();
  const inferredSector = /\b(agriculture|horticulture|agronomy|agronomist|farming|crop production)\b/.test(sectorText)
    ? 'Agriculture & Horticulture'
    : /\b(accounting|accountant|finance|banking|auditing|bookkeeping)\b/.test(sectorText)
      ? 'Accounting & Finance'
      : /\b(marketing|advertising|public relations|brand management)\b/.test(sectorText)
        ? 'Marketing'
        : /\b(healthcare|nursing|nurse|medical|pharmacy|public health)\b/.test(sectorText)
          ? 'Healthcare'
          : /\b(education|teacher|teaching|lecturer|professor)\b/.test(sectorText)
            ? 'Education'
            : /\b(engineering|engineer|construction|architecture)\b/.test(sectorText)
              ? 'Engineering'
              : /\b(human resources|recruitment|talent acquisition)\b/.test(sectorText)
                ? 'Human Resources'
                : /\b(software|developer|programming|computer science|technology|information technology|data science|cybersecurity)\b/.test(sectorText)
                  ? 'Technology & Software'
                  : String(analysis.sector || '').trim();
  const summary = String(analysis.extractedSummary || analysis.summary || [
    inferredSector && `Field: ${inferredSector}`,
    jobTitles.length && `Roles: ${jobTitles.join(', ')}`,
    technicalSkills.length && `Technical skills: ${technicalSkills.join(', ')}`,
    `Experience: ${yearsOfExperience} years`,
    educationField && `Education: ${educationField}`,
  ].filter(Boolean).join('. ')).trim();
  return {
    is_cv: analysis.is_cv === true,
    full_name: name.fullName,
    fullName: name.fullName,
    firstName,
    lastName,
    email,
    phone: String(analysis.phone || '').replace(/[^+\d\s().-]/g, '').replace(/\s+/g, ' ').trim(),
    professional_title: String(analysis.professional_title || analysis.headline || '').trim(),
    headline: String(analysis.headline || analysis.professional_title || '').trim(),
    location: String(analysis.location || '').trim(),
    skills,
    skillGroups: { technical: skills.filter((item) => item.skill_category === 'technical').map((item) => item.skill_name), tools: skills.filter((item) => item.skill_category === 'tools').map((item) => item.skill_name), soft: skills.filter((item) => item.skill_category === 'soft').map((item) => item.skill_name) },
    sector: inferredSector,
    job_titles: jobTitles,
    technical_skills: technicalSkills,
    soft_skills: softSkills,
    experience,
    yearsOfExperience,
    experience_years: yearsOfExperience,
    experience_level: experienceLevel,
    education,
    education_level: analysis.education_level || analysis.educationLevel || '',
    education_field: educationField,
    certifications: Array.isArray(analysis.certifications) ? analysis.certifications : [],
    languages: Array.isArray(analysis.languages) ? analysis.languages : [],
    recommendations: Array.isArray(analysis.recommendations) ? analysis.recommendations : [],
    summary,
    extractedSummary: summary,
    rawText: String(analysis.rawText || '').trim(),
  };
}

function estimateYearsOfExperience(experience, rawText = '') {
  const reported = String(rawText).match(/\b(\d+(?:\.\d+)?)\+?\s+years?\s+(?:of\s+)?experience\b/i);
  if (reported) return Number(reported[1]);

  const ranges = experience.map((item) => {
    const duration = String(item.duration || '');
    const years = [...duration.matchAll(/\b(?:19|20)\d{2}\b/g)].map((match) => Number(match[0]));
    if (years.length >= 2) return Math.max(0, years[years.length - 1] - years[0]);
    if (years.length === 1 && item.is_current) return Math.max(0, new Date().getFullYear() - years[0]);
    const statedDuration = duration.match(/(\d+(?:\.\d+)?)\s+years?/i);
    return statedDuration ? Number(statedDuration[1]) : 0;
  });
  const explicitYears = experience.map((item) => Number(item.years_of_experience)).filter((years) => Number.isFinite(years) && years >= 0);
  return Math.max(0, ...ranges, ...explicitYears);
}

function normalizeExperienceLevel(value, yearsOfExperience, title = '') {
  const normalized = String(value || '').toLowerCase().replace(/[\s_-]+/g, ' ').trim();
  if (/\bexecutive|director|chief\b/.test(normalized)) return 'executive';
  if (/\bsenior|lead|principal\b/.test(normalized)) return 'senior-level';
  if (/\bmid|intermediate\b/.test(normalized)) return 'mid-level';
  if (/\bentry|junior|intern|graduate\b/.test(normalized)) return 'entry-level';

  const titleText = String(title || '').toLowerCase();
  if (/\bexecutive|director|chief\b/.test(titleText)) return 'executive';
  if (/\bsenior|lead|principal\b/.test(titleText)) return 'senior-level';
  if (yearsOfExperience >= 8) return 'executive';
  if (yearsOfExperience >= 5) return 'senior-level';
  if (yearsOfExperience >= 2) return 'mid-level';
  return 'entry-level';
}

function dateFromText(value) {
  const match = value.match(/\b(19|20)\d{2}\b/);
  return match ? `${match[0]}-01-01` : null;
}

function localParse(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const lower = text.toLowerCase();
  const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || '';
  const phone = text.match(/(?:\+251\s?9\d{2}[\s.-]?\d{3}[\s.-]?\d{3}|09\d{2}[\s.-]?\d{3}[\s.-]?\d{3}|\+?\d[\d\s().-]{7,}\d)/)?.[0]?.replace(/\s+/g, ' ').trim() || '';
  const fullName = normalizeName('', text, email);
  const location = lines.find((line) => LOCATION_WORDS.some((place) => line.toLowerCase().includes(place))) || '';
  const rolePattern = /developer|engineer|designer|manager|analyst|consultant|specialist|administrator|accountant|agronomist|agriculture|biologist|biology|nurse|nursing|teacher|teaching|lecturer|professor|researcher|scientist|pharmacist|physician|doctor|healthcare|sales|marketing|human resources|operations|officer|coordinator|assistant|farmer|student|professional/i;
  const titleLine = lines.find((line) => rolePattern.test(line) && line.length < 100) || '';
  const skills = Object.entries(SKILL_CATALOG).flatMap(([category, catalog]) => catalog.filter((skill) => lower.includes(skill)).map((skill) => ({ skill_name: skill, skill_category: category, proficiency_level: 'intermediate', years_of_experience: null })));
  const uniqueSkills = skills.filter((skill, index, list) => list.findIndex((item) => item.skill_name === skill.skill_name) === index);
  const education = lines.filter((line) => /university|college|school|institute|bachelor|master|phd|degree|diploma|b\.sc|m\.sc/i.test(line)).slice(0, 5).map((line) => ({ school_name: /university|college|school|institute/i.test(line) ? line.replace(/\s*[|,].*$/, '').trim() : null, degree: line.match(/(?:b\.?\s?sc|m\.?\s?sc|bachelor(?:'s)?|master(?:'s)?|phd|doctorate|diploma)[^,|;]*/i)?.[0]?.trim() || null, field_of_study: null, graduationYear: line.match(/\b(?:19|20)\d{2}\b/)?.[0] || null, start_date: dateFromText(line), end_date: line.match(/\b(?:19|20)\d{2}\b/)?.[0] ? `${line.match(/\b(?:19|20)\d{2}\b/)[0]}-01-01` : null, is_current: false, description: null }));
  const experience = lines.filter((line) => rolePattern.test(line) && !/skill|education|summary|qualification/i.test(line)).slice(0, 5).map((line) => ({ company_name: line.split(/\s+at\s+|\s+@\s+|\s+\|\s+/i)[1]?.split(/\s+(?:19|20)\d{2}/)[0]?.trim() || null, job_title: line.split(/\s+at\s+|\s+@\s+|\s+\|\s+/i)[0]?.slice(0, 100).trim() || line.slice(0, 100), employment_type: 'contract', location: null, start_date: dateFromText(line), end_date: null, duration: line.match(/(?:19|20)\d{2}\s*[-–]\s*(?:(?:19|20)\d{2}|present|current)/i)?.[0] || null, is_current: /present|current/i.test(line), description: line, responsibilities: [], years_of_experience: null }));
  const certifications = lines.filter((line) => /certified|certification|certificate|aws|scrum|pmp/i.test(line)).slice(0, 5).map((line) => ({ name: line, issuer: null, date: dateFromText(line) }));
  const languages = lines.filter((line) => /english|amharic|french|german|spanish|arabic/i.test(line)).slice(0, 5).map((line) => ({ language_name: line, proficiency: 'professional-working' }));
  const isCv = looksLikeCv(text);
  return cleanAnalysis({ is_cv: isCv, full_name: fullName, email, phone, location, professional_title: titleLine, skills: uniqueSkills, experience, education, certifications, languages, rawText: text, recommendations: ['Add specific achievements and measurable results to your experience entries.'] });
}

function calculateScores(analysis, text) {
  const presentFields = CV_FIELDS.filter((field) => (Array.isArray(analysis[field]) ? analysis[field].length > 0 : Boolean(analysis[field]))).length;
  const lower = text.toLowerCase();
  const sectionHits = SECTION_MARKERS.filter((section) => lower.includes(section)).length;
  const words = text.split(/\s+/).filter(Boolean).length;
  const readability = Math.max(0, Math.min(100, Math.round(35 + Math.min(words / 8, 35) + Math.min(sectionHits * 5, 30))));
  const keywordMatch = Math.max(0, Math.min(100, Math.round(40 + (analysis.skills.length > 0 ? 25 : 0) + (analysis.education.length > 0 ? 20 : 0) + (analysis.experience.length > 0 ? 15 : 0))));
  const profileCompletion = Math.round((presentFields / CV_FIELDS.length) * 100);
  const cvScore = Math.round(readability * 0.35 + keywordMatch * 0.35 + profileCompletion * 0.3);
  return { cvScore, readability, keywordMatch, profileCompletion };
}

function flattenSkills(value) {
  if (Array.isArray(value)) return value.flatMap(flattenSkills);
  if (typeof value === 'string') return [value];
  if (!value || typeof value !== 'object') return [];
  if (value.skill_name || value.name) return [value];
  return Object.values(value).flatMap(flattenSkills);
}

function parseJobSkills(value) {
  if (Array.isArray(value) || (value && typeof value === 'object')) return flattenSkills(value);
  if (!value) return [];
  try { return flattenSkills(JSON.parse(value)); } catch { return String(value).split(','); }
}

function calculateJobMatches(candidate, activeJobs = []) {
  return activeJobs.map((job) => {
    const match = calculateUnifiedMatch(candidate, job);
    return {
      ...job,
      required_skills: [...new Set([
        ...parseJobSkills(job.required_skills),
        ...parseJobSkills(job.additional_required_skills),
      ])],
      matched_skills: match.matchedSkills,
      missing_skills: match.missingSkills,
      match_breakdown: match.breakdown,
      match_score: match.matchScore,
      matchScore: match.matchScore,
      matchTier: match.matchTier,
      isRelevantDomain: match.isRelevantDomain,
      matchSummary: match.matchSummary,
    };
  }).sort((left, right) => (
    (right.match_score ?? -1) - (left.match_score ?? -1)
      || Number(left.id || 0) - Number(right.id || 0)
  ));
}

function calculateAtsMatch(candidateProfile = {}, targetJob = {}) {
  const match = calculateUnifiedMatch(candidateProfile, targetJob);
  return {
    score: match.matchScore,
    matchTier: match.matchTier,
    isRelevantDomain: match.isRelevantDomain,
    matchedSkills: match.matchedSkills,
    missingSkills: match.missingSkills,
    breakdown: match.breakdown,
    matchSummary: match.matchSummary,
  };
}

function buildPrompt(text) {
  return `You are a conservative CV extraction engine. Return ONLY valid JSON matching this schema. Never invent data. Never use "Not specified" or "Unknown"; use null or []. A city/country is never a person's name. Choose fullName from an explicit name heading or corroborate it with the email prefix; reject headings such as Addis Ababa, Ethiopia, Resume, or Curriculum Vitae. Normalize every skill to lowercase and put it in technical, tools, or soft. Keep real company and institution names only; for missing values use null. Estimate yearsOfExperience only when supported by dates or explicit duration; use null when unknown. Set experienceLevel to entry-level, mid-level, senior-level, or executive only when supported by the CV. Set sector to the best-supported primary industry. Include job_titles evidenced by work history/headline, separate technical_skills from soft_skills, and give education_level as high_school, certificate, diploma, bachelor, master, phd, or null plus education_field when explicit.\nSchema: {"is_cv":true,"fullName":"string","email":"string","phone":"string","location":"string","headline":"string","sector":"string|null","job_titles":["string"],"technical_skills":["string"],"soft_skills":["string"],"yearsOfExperience":"number|null","experienceLevel":"entry-level|mid-level|senior-level|executive|null","education_level":"high_school|certificate|diploma|bachelor|master|phd|null","education_field":"string|null","education":[{"degree":"string|null","institution":"string|null","graduationYear":"string|null","gpa":"string|null","field_of_study":"string|null"}],"experience":[{"role":"string|null","company":"string|null","duration":"string|null","responsibilities":["string"]}],"skills":{"technical":["string"],"tools":["string"],"soft":["string"]},"extractedSummary":"string"}.\nDOCUMENT:\n${text.slice(0, 50000)}`;
}

async function analyzeWithGemini(text) {
  const { GoogleGenAI } = require('@google/genai');
  const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const response = await client.models.generateContent({ model: process.env.GEMINI_CV_MODEL || process.env.GEMINI_MATCHING_MODEL || 'gemini-2.5-flash', contents: buildPrompt(text), config: { temperature: 0, responseMimeType: 'application/json' } });
  const content = typeof response.text === 'function' ? response.text() : response.text;
  return cleanAnalysis(JSON.parse(content || '{}'));
}

function normalizeEvidenceText(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function isGroundedInText(value, source) {
  const normalizedValue = normalizeEvidenceText(value);
  return Boolean(normalizedValue) && normalizeEvidenceText(source).includes(normalizedValue);
}

function keepGroundedFields(item, fields, source) {
  if (!item || typeof item !== 'object') return null;
  const grounded = {};
  fields.forEach((field) => {
    const value = item[field];
    if (typeof value === 'string' && isGroundedInText(value, source)) grounded[field] = value;
    else if (Array.isArray(value)) {
      const entries = value.filter((entry) => typeof entry === 'string' && isGroundedInText(entry, source));
      if (entries.length) grounded[field] = entries;
    } else if (typeof value === 'number' && isGroundedInText(value, source)) grounded[field] = value;
  });
  return Object.keys(grounded).length ? grounded : null;
}

function mergeGroundedAnalysis(local, aiAnalysis, source) {
  const groundedSkills = aiAnalysis.skills.filter((skill) => isGroundedInText(skill.skill_name, source));
  const skills = [...local.skills, ...groundedSkills]
    .filter((skill, index, list) => list.findIndex((item) => item.skill_name === skill.skill_name) === index);
  const education = local.education.length
    ? local.education
    : aiAnalysis.education
      .map((item) => keepGroundedFields(item, ['school_name', 'degree', 'field_of_study', 'graduationYear', 'gpa', 'description'], source))
      .filter(Boolean);
  const experience = local.experience.length
    ? local.experience
    : aiAnalysis.experience
      .map((item) => keepGroundedFields(item, ['company_name', 'job_title', 'location', 'start_date', 'end_date', 'duration', 'description', 'responsibilities'], source))
      .filter(Boolean);
  const certifications = [...local.certifications, ...aiAnalysis.certifications
    .map((item) => keepGroundedFields(item, ['name', 'issuer', 'date'], source))
    .filter(Boolean)]
    .filter((item, index, list) => list.findIndex((candidate) => JSON.stringify(candidate) === JSON.stringify(item)) === index);
  const languages = [...local.languages, ...aiAnalysis.languages
    .map((item) => keepGroundedFields(item, ['language_name', 'language', 'proficiency'], source))
    .filter(Boolean)]
    .filter((item, index, list) => list.findIndex((candidate) => JSON.stringify(candidate) === JSON.stringify(item)) === index);
  const groundedName = isGroundedInText(aiAnalysis.fullName, source) ? aiAnalysis.fullName : local.fullName;
  const groundedLocation = isGroundedInText(aiAnalysis.location, source) ? aiAnalysis.location : local.location;
  const groundedHeadline = isGroundedInText(aiAnalysis.headline || aiAnalysis.professional_title, source)
    ? aiAnalysis.headline || aiAnalysis.professional_title
    : local.headline || local.professional_title;

  return cleanAnalysis({
    ...aiAnalysis,
    sector: isGroundedInText(aiAnalysis.sector, source) ? aiAnalysis.sector : local.sector || '',
    job_titles: Array.isArray(aiAnalysis.job_titles)
      ? aiAnalysis.job_titles.filter((title) => isGroundedInText(title, source))
      : [],
    technical_skills: Array.isArray(aiAnalysis.technical_skills)
      ? aiAnalysis.technical_skills.filter((skill) => isGroundedInText(skill, source))
      : [],
    soft_skills: Array.isArray(aiAnalysis.soft_skills)
      ? aiAnalysis.soft_skills.filter((skill) => isGroundedInText(skill, source))
      : [],
    education_field: isGroundedInText(aiAnalysis.education_field, source) ? aiAnalysis.education_field : '',
    fullName: local.fullName || groundedName,
    full_name: local.fullName || groundedName,
    email: local.email || '',
    phone: local.phone || '',
    location: local.location || groundedLocation,
    headline: groundedHeadline,
    professional_title: groundedHeadline,
    education_level: isGroundedInText(aiAnalysis.education_level, source)
      ? aiAnalysis.education_level : local.education_level || '',
    experience_level: isGroundedInText(aiAnalysis.experienceLevel || aiAnalysis.experience_level, source)
      ? aiAnalysis.experienceLevel || aiAnalysis.experience_level : local.experience_level || '',
    skills,
    education,
    experience,
    certifications,
    languages,
    yearsOfExperience: local.yearsOfExperience,
    experience_level: local.experience_level,
    rawText: source,
    is_cv: aiAnalysis.is_cv === true || local.is_cv,
  });
}

async function classifyAndExtract(text) {
  const local = localParse(text);
  if (process.env.GEMINI_API_KEY) {
    try {
      let timeout;
      const analysis = await Promise.race([
        analyzeWithGemini(text),
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Gemini CV analysis timed out')), AI_ANALYSIS_TIMEOUT_MS);
        }),
      ]).finally(() => clearTimeout(timeout));
      return {
        ...mergeGroundedAnalysis(local, analysis, text),
        ai_provider: 'gemini',
        is_fallback: false,
      };
    } catch (error) {
      console.warn('Gemini CV extraction failed; using deterministic local extraction:', error.message);
    }
  }
  return { ...local, ai_provider: 'fallback_parser', is_fallback: true };
}

module.exports = { extractText, classifyAndExtract, calculateScores, calculateJobMatches, calculateAtsMatch, validateCvContent, CV_CONTENT_ERROR, localParse };
