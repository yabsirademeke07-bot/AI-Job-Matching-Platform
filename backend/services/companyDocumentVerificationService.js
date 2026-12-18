const fs = require('node:fs/promises');
const path = require('node:path');

const MIME_TYPES = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

const safeText = (value) => typeof value === 'string' ? value.trim() : '';

function normalizeCompanyName(value) {
  const suffixes = new Set(['plc', 'ltd', 'limited', 'inc', 'incorporated', 's.c', 'sc', 'share', 'company']);
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token && !suffixes.has(token))
    .join(' ');
}

function companyNamesMatch(documentName, submittedNames) {
  const documentTokens = new Set(normalizeCompanyName(documentName).split(' ').filter(Boolean));
  if (!documentTokens.size) return false;

  return submittedNames.some((name) => {
    const submitted = normalizeCompanyName(name);
    if (!submitted) return false;
    if (submitted === normalizeCompanyName(documentName)) return true;
    const submittedTokens = new Set(submitted.split(' ').filter(Boolean));
    const overlap = [...submittedTokens].filter((token) => documentTokens.has(token)).length;
    return overlap / Math.max(submittedTokens.size, documentTokens.size) >= 0.6;
  });
}

function parseModelJson(value) {
  const text = String(value || '').trim().replace(/^```(?:json)?\s*|\s*```$/gi, '');
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Gemini returned an invalid document review result.');
  }
  return {
    document_type: safeText(parsed.document_type).toLowerCase(),
    is_business_document: parsed.is_business_document === true,
    is_blank: parsed.is_blank === true,
    company_name: safeText(parsed.company_name) || null,
    tin_number: safeText(parsed.tin_number) || null,
    license_number: safeText(parsed.license_number) || null,
    summary: safeText(parsed.summary) || null,
  };
}

async function inspectBusinessDocument(file) {
  if (!process.env.GEMINI_API_KEY) {
    return {
      available: false,
      reason: 'Gemini document review is not configured; TIN format and uniqueness were checked.',
    };
  }

  const extension = path.extname(file.originalname || '').toLowerCase();
  const mimeType = MIME_TYPES[extension];
  if (!mimeType) {
    return {
      available: true,
      result: {
        document_type: 'other',
        is_business_document: false,
        is_blank: false,
        company_name: null,
        tin_number: null,
        license_number: null,
        summary: 'Unsupported document format.',
      },
    };
  }

  try {
    const { GoogleGenAI } = require('@google/genai');
    const buffer = file.buffer || await fs.readFile(file.path);
    const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const prompt = [
      'Review this uploaded Ethiopian business document for company verification.',
      'Return only valid JSON with keys: document_type, is_business_document, is_blank, company_name, tin_number, license_number, summary.',
      'document_type must be one of trade_license, business_registration, tin_certificate, other.',
      'Set is_business_document to true only if this is visibly an official trade license, business registration, or TIN certificate.',
      'Set is_blank to true if the file is blank, unreadable, or has no meaningful document content.',
      'Extract only values that are clearly visible. Never guess or complete obscured values; use null when not readable.',
      'Keep the summary short and factual.',
    ].join(' ');
    const response = await client.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [{
        role: 'user',
        parts: [
          { text: prompt },
          { inlineData: { mimeType, data: buffer.toString('base64') } },
        ],
      }],
      config: { temperature: 0, responseMimeType: 'application/json' },
    });
    const responseText = typeof response.text === 'function' ? response.text() : response.text;
    return { available: true, result: parseModelJson(responseText) };
  } catch (error) {
    return {
      available: false,
      reason: 'Gemini document review is temporarily unavailable; TIN format and uniqueness were checked.',
      error,
    };
  }
}

function evaluateBusinessDocument(result, company) {
  const reasons = [];
  const documentType = String(result?.document_type || '').toLowerCase();
  if (result?.is_blank) reasons.push('The uploaded document appears blank or unreadable.');
  if (!result?.is_business_document || documentType === 'other') {
    reasons.push('Uploaded file does not appear to be a valid trade license, business registration, or TIN certificate.');
  }

  const extractedTin = String(result?.tin_number || '').replace(/\D/g, '');
  const submittedTin = String(company?.tin_number || '').trim();
  if (!extractedTin) reasons.push('A TIN could not be read from the uploaded document.');
  else if (extractedTin !== submittedTin) reasons.push('TIN on document does not match submitted TIN.');

  const expectedNames = [company?.company_name, company?.legal_business_name].filter(Boolean);
  if (!result?.company_name) reasons.push('Company name could not be read from the uploaded document.');
  else if (!companyNamesMatch(result.company_name, expectedNames)) {
    reasons.push('Company name on document does not match the submitted company details.');
  }

  const submittedLicense = String(company?.trade_license_number || company?.company_registration_number || '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
  const extractedLicense = String(result?.license_number || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (submittedLicense && documentType !== 'tin_certificate') {
    if (!extractedLicense) reasons.push('A trade license number could not be read from the uploaded document.');
    else if (extractedLicense !== submittedLicense) {
      reasons.push('Trade license number on document does not match the submitted number.');
    }
  }

  return {
    status: reasons.length ? 'flagged' : 'auto_verified',
    reason: reasons.join(' '),
  };
}

function parseStoredOcrResult(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

module.exports = {
  evaluateBusinessDocument,
  inspectBusinessDocument,
  parseStoredOcrResult,
};
