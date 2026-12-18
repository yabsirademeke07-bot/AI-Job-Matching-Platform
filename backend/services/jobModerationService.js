const PLACEHOLDER_WORDS = new Set(['asdf', 'qwerty', 'test', 'dummy', 'sample', 'lorem', 'placeholder', 'xxx']);
const PLACEHOLDER_PHRASES = new Set(['asdf', 'qwerty', 'test', 'test job', 'dummy', 'sample', 'lorem ipsum', 'placeholder', 'job', 'n/a']);

const scamPatterns = [
  /\b(?:registration|application|processing|training|interview|security)\s+fee\b/gi,
  /\bpay\s+(?:a\s+|the\s+)?fee\s+to\s+(?:apply|interview|start|secure)\b/gi,
  /\b(?:send|transfer|wire)\s+(?:money|cash|payment|funds)\b/gi,
  /\b(?:telegram|whatsapp)\b.{0,80}\b(?:fee|pay|send|transfer|deposit|money)\b/gi,
  /\b(?:fee|pay|send|transfer|deposit|money)\b.{0,80}\b(?:telegram|whatsapp)\b/gi,
];
const profanityPattern = /\b(?:fuck(?:ing|ed|er)?|shit(?:ty)?|bitch(?:es)?|asshole|bastard)\b/gi;

function normalizedText(value) {
  return String(value || '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

function looksLikePlaceholder(value) {
  const text = normalizedText(value);
  if (!text) return false;
  if (PLACEHOLDER_PHRASES.has(text)) return true;
  const words = text.match(/[\p{L}\p{N}+#.]+/gu) || [];
  return words.length > 0 && words.every((word) => PLACEHOLDER_WORDS.has(word));
}

function hasUnnegatedMatch(text, pattern) {
  pattern.lastIndex = 0;
  let match = pattern.exec(text);
  while (match) {
    const prefix = text.slice(Math.max(0, match.index - 50), match.index);
    if (!/\b(?:no|not|never|without|don't|doesn't|do not)\b(?:\W+\w+){0,4}\W*$/i.test(prefix)) return true;
    match = pattern.exec(text);
  }
  return false;
}

function evaluateJobModeration(job) {
  const reasons = [];
  const title = normalizedText(job?.title);
  const sector = normalizedText(job?.sector || job?.category);
  const description = normalizedText(job?.description);
  const rawSkills = job?.required_skills ?? job?.requiredSkills ?? job?.skills ?? [];
  const skills = (Array.isArray(rawSkills) ? rawSkills : String(rawSkills).split(','))
    .map((skill) => normalizedText(typeof skill === 'string' ? skill : skill?.skill_name || skill?.name))
    .filter(Boolean);
  const searchableText = [title, sector, description, ...skills].join(' ');

  if (looksLikePlaceholder(title)) reasons.push('The job title looks like a test or placeholder.');
  if (!sector || PLACEHOLDER_PHRASES.has(sector)) reasons.push('The job sector is missing or looks like a placeholder.');
  if (description.length < 100) reasons.push('The job description is too short to clearly explain the role.');
  if (looksLikePlaceholder(description)) reasons.push('The job description looks like test or placeholder text.');
  if (!skills.length || skills.every((skill) => looksLikePlaceholder(skill))) {
    reasons.push('Add meaningful role-related skills before publishing.');
  }

  const hasScamLanguage = scamPatterns.some((pattern) => hasUnnegatedMatch(searchableText, pattern));
  if (hasScamLanguage) reasons.push('The listing contains language requesting fees, money transfers, or suspicious messaging payments.');
  if (profanityPattern.test(searchableText)) reasons.push('The listing contains profanity.');
  profanityPattern.lastIndex = 0;

  return { flagged: reasons.length > 0, reason: reasons.join(' ') };
}

module.exports = { evaluateJobModeration };
