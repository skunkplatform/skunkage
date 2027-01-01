/**
 * SkunkAge AI Processing Module.
 * Performs deterministic age calculation, rule-based/AI-assisted text classification,
 * inconsistency detection, confidence evaluation, and strict separation of
 * `estimated` vs `verified` results.
 *
 * IMPORTANT: No facial recognition or biometric identification is performed or permitted.
 */
import { ErrorCodes, SecurityError, ValidationError } from '../errors.js';
import { normalizeDate, validateBirthDate } from '../ocr/date-parser.js';
import { clamp, round } from '../utils.js';

/**
 * Calculates exact chronological age in completed years as of `referenceDate` (UTC).
 *
 * @param {string|Date} birthDateInput
 * @param {Date} [referenceDate=new Date()]
 * @param {object} [options]
 * @param {boolean} [options.dayFirst=true]
 * @param {number} [options.maxAgeYears=130]
 * @returns {{ years: number, months: number, birthDateIso: string, referenceDateIso: string }}
 */
export function calculateAge(birthDateInput, referenceDate = new Date(), options = {}) {
  if (!(referenceDate instanceof Date) || Number.isNaN(referenceDate.getTime())) {
    throw new ValidationError('referenceDate must be a valid Date instance.', ErrorCodes.DATE_INVALID);
  }

  const check = validateBirthDate(birthDateInput, {
    referenceDate,
    maxAgeYears: options.maxAgeYears ?? 130,
    dayFirst: options.dayFirst ?? true,
  });

  if (!check.valid) {
    throw new ValidationError(check.reason ?? 'Invalid birth date.', ErrorCodes.DATE_INVALID, {
      reason: check.reason,
    });
  }

  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();

  let years = refYear - check.year;
  let months = refMonth - check.month;

  if (refDay < check.day) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const refIso = `${String(refYear).padStart(4, '0')}-${String(refMonth).padStart(2, '0')}-${String(refDay).padStart(2, '0')}`;

  return {
    years,
    months,
    birthDateIso: check.iso,
    referenceDateIso: refIso,
  };
}

/**
 * Classifies an age value into configured brackets (e.g. child, teen, adult, senior).
 * @param {number} ageYears
 * @param {object} thresholds
 */
export function classifyAgeBracket(ageYears, thresholds = { child: 0, teen: 13, adult: 18, senior: 65 }) {
  if (typeof ageYears !== 'number' || Number.isNaN(ageYears) || ageYears < 0) {
    return 'unknown';
  }
  const sorted = Object.entries(thresholds).sort((a, b) => b[1] - a[1]);
  for (const [label, min] of sorted) {
    if (ageYears >= min) return label;
  }
  return 'unknown';
}

/**
 * Lightweight AI-assisted text classification for document-like strings.
 * Identifies likely document category and age-related cues without storing or returning raw text.
 *
 * @param {string} text
 * @returns {{ category: string, cues: string[], hasBirthDateLabel: boolean, hasExpiryLabel: boolean, confidence: number }}
 */
export function classifyText(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return {
      category: 'empty',
      cues: [],
      hasBirthDateLabel: false,
      hasExpiryLabel: false,
      confidence: 0,
    };
  }

  const lower = text.toLowerCase();
  const cues = [];

  const hasBirthDateLabel = /(date\s*of\s*birth|birth\s*date|d\.?o\.?b\.?|born|fecha\s*de\s*nacimiento|nacimiento)/.test(lower);
  const hasExpiryLabel = /(expir(?:y|es|ation)|valid\s*until|vencimiento)/.test(lower);
  const hasIssueLabel = /(date\s*of\s*issue|issued?|emisi[oó]n)/.test(lower);
  const isPassport = /\bpassport\b|\bpasaporte\b/.test(lower);
  const isDriverLicense = /(driver'?s?\s*licen[sc]e|licencia\s*de\s*conducir|dl\s*no)/.test(lower);
  const isNationalId = /(national\s*id|identity\s*card|id\s*card|documento\s*nacional|\bdni\b|\bcedul[aá]\b)/.test(lower);
  const hasSelfDeclaredAge = /\bi\s*(?:am|'m)\s*(\d{1,3})\s*(?:years?\s*old|yo|y\/o)\b/.test(lower) || /\bage\s*[:=]?\s*(\d{1,3})\b/.test(lower);

  if (hasBirthDateLabel) cues.push('birth_date_label');
  if (hasExpiryLabel) cues.push('expiry_label');
  if (hasIssueLabel) cues.push('issue_label');
  if (hasSelfDeclaredAge) cues.push('self_declared_age');

  let category = 'unstructured_text';
  let confidence = 0.35;

  if (isPassport) {
    category = 'passport_document';
    confidence = 0.9;
  } else if (isDriverLicense) {
    category = 'drivers_license_document';
    confidence = 0.88;
  } else if (isNationalId) {
    category = 'identity_card_document';
    confidence = 0.85;
  } else if (hasBirthDateLabel && (hasExpiryLabel || hasIssueLabel)) {
    category = 'identity_document_like';
    confidence = 0.78;
  } else if (hasBirthDateLabel) {
    category = 'dated_declaration';
    confidence = 0.65;
  } else if (hasSelfDeclaredAge) {
    category = 'self_declared_statement';
    confidence = 0.5;
  }

  return {
    category,
    cues,
    hasBirthDateLabel,
    hasExpiryLabel,
    confidence: round(confidence, 4),
  };
}

/**
 * Detects inconsistencies across extracted OCR information and optional declared values.
 *
 * @param {object} params
 * @param {string|null} [params.extractedBirthDate]
 * @param {string|null} [params.declaredBirthDate]
 * @param {number|null} [params.declaredAge]
 * @param {string|null} [params.issueDate]
 * @param {string|null} [params.expiryDate]
 * @param {Date} [params.referenceDate]
 * @param {Array<string>} [params.ocrIssues]
 * @returns {{ consistent: boolean, inconsistencies: string[] }}
 */
export function detectInconsistencies({
  extractedBirthDate = null,
  declaredBirthDate = null,
  declaredAge = null,
  issueDate = null,
  expiryDate = null,
  referenceDate = new Date(),
  ocrIssues = [],
} = {}) {
  const inconsistencies = [];

  if (Array.isArray(ocrIssues)) {
    for (const issue of ocrIssues) {
      if (issue.toLowerCase().includes('conflicting')) {
        inconsistencies.push(issue);
      }
    }
  }

  const refIso = `${String(referenceDate.getUTCFullYear()).padStart(4, '0')}-${String(referenceDate.getUTCMonth() + 1).padStart(2, '0')}-${String(referenceDate.getUTCDate()).padStart(2, '0')}`;

  if (extractedBirthDate && declaredBirthDate) {
    const ext = normalizeDate(extractedBirthDate);
    const dec = normalizeDate(declaredBirthDate);
    if (ext.valid && dec.valid && ext.iso !== dec.iso) {
      inconsistencies.push('Extracted birth date does not match declared birth date.');
    }
  }

  if (extractedBirthDate && typeof declaredAge === 'number' && Number.isFinite(declaredAge)) {
    try {
      const calc = calculateAge(extractedBirthDate, referenceDate);
      if (Math.abs(calc.years - Math.floor(declaredAge)) > 0) {
        inconsistencies.push('Declared age does not match calculated age from birth date.');
      }
    } catch {
      inconsistencies.push('Extracted birth date could not be validated against declared age.');
    }
  }

  if (issueDate) {
    const iss = normalizeDate(issueDate);
    if (iss.valid && iss.iso > refIso) {
      inconsistencies.push('Document issue date is in the future.');
    }
    if (iss.valid && extractedBirthDate) {
      const ext = normalizeDate(extractedBirthDate);
      if (ext.valid && iss.iso < ext.iso) {
        inconsistencies.push('Document issue date precedes the birth date.');
      }
    }
  }

  if (expiryDate) {
    const exp = normalizeDate(expiryDate);
    if (exp.valid && exp.iso < refIso) {
      inconsistencies.push('Document appears to be expired.');
    }
    if (exp.valid && issueDate) {
      const iss = normalizeDate(issueDate);
      if (iss.valid && exp.iso < iss.iso) {
        inconsistencies.push('Document expiry date precedes the issue date.');
      }
    }
  }

  return {
    consistent: inconsistencies.length === 0,
    inconsistencies,
  };
}

/**
 * Evaluates combined confidence for an age processing result.
 * @param {object} params
 * @param {number} params.baseConfidence
 * @param {boolean} params.consistent
 * @param {boolean} params.isEstimate
 * @param {number} [params.issueCount=0]
 * @returns {{ score: number, level: 'high'|'medium'|'low' }}
 */
export function evaluateConfidence({ baseConfidence = 0.5, consistent = true, isEstimate = true, issueCount = 0 }) {
  let score = clamp(baseConfidence, 0, 1);

  if (!consistent) score *= 0.45;
  if (issueCount > 0) score *= Math.max(0.4, 1 - issueCount * 0.12);
  // Estimates are explicitly capped below 1.0 to avoid implying full verification
  if (isEstimate) score = Math.min(score, 0.85);

  score = round(clamp(score, 0, 1), 4);
  const level = score >= 0.75 ? 'high' : score >= 0.45 ? 'medium' : 'low';
  return { score, level };
}

/**
 * Produces an *estimated* (never verified) age result from non-biometric text or numeric cues.
 * Explicitly blocks facial/biometric estimation inputs.
 *
 * @param {object|string} input
 * @param {object} config
 * @param {Date} [referenceDate=new Date()]
 */
export function estimateAge(input, config, referenceDate = new Date()) {
  if (input && typeof input === 'object') {
    const type = String(input.type || input.source || '').toLowerCase();
    if (
      type.includes('face') ||
      type.includes('biometric') ||
      type.includes('photo_appearance') ||
      input.facialEstimate !== undefined
    ) {
      throw new SecurityError(
        'Facial appearance or biometric age estimation is prohibited. Only non-biometric inputs are supported.',
        ErrorCodes.BIOMETRIC_PROHIBITED
      );
    }
  }

  let estimatedAgeYears = null;
  let classification = null;
  let source = 'unknown';
  let baseConfidence = 0.3;
  const notes = [];

  if (typeof input === 'string') {
    classification = classifyText(input);
    source = 'text';
    const ageMatch = input.match(/\b(?:i\s*(?:am|'m)\s*|age\s*[:=]?\s*)(\d{1,3})\b/i);
    if (ageMatch) {
      const parsed = Number(ageMatch[1]);
      if (parsed >= 0 && parsed <= config.maxAgeYears) {
        estimatedAgeYears = parsed;
        baseConfidence = 0.55;
        notes.push('Derived from self-declared age statement.');
      }
    } else {
      const yearMatch = input.match(/\bborn\s*(?:in\s*)?((?:19|20)\d{2})\b/i);
      if (yearMatch) {
        const year = Number(yearMatch[1]);
        const approx = referenceDate.getUTCFullYear() - year;
        if (approx >= 0 && approx <= config.maxAgeYears) {
          estimatedAgeYears = approx;
          baseConfidence = 0.5;
          notes.push('Approximate estimate derived from birth year only.');
        }
      }
    }
  } else if (input && typeof input === 'object') {
    if (typeof input.declaredAge === 'number' && Number.isFinite(input.declaredAge)) {
      if (input.declaredAge < 0 || input.declaredAge > config.maxAgeYears) {
        throw new ValidationError(`declaredAge must be between 0 and ${config.maxAgeYears}.`);
      }
      estimatedAgeYears = Math.floor(input.declaredAge);
      source = 'self_declared_age';
      baseConfidence = 0.55;
      notes.push('Self-declared age is an estimate and never counts as verified.');
    } else if (Number.isInteger(input.birthYear)) {
      const approx = referenceDate.getUTCFullYear() - input.birthYear;
      if (approx < 0 || approx > config.maxAgeYears) {
        throw new ValidationError('birthYear is outside valid plausible bounds.', ErrorCodes.DATE_INVALID);
      }
      estimatedAgeYears = approx;
      source = 'birth_year';
      baseConfidence = 0.5;
      notes.push('Birth-year-only input can be off by up to 1 year.');
    } else if (typeof input.text === 'string') {
      return estimateAge(input.text, config, referenceDate);
    } else {
      throw new ValidationError('Estimate input must be text, { declaredAge }, { birthYear }, or { text }.');
    }
  } else {
    throw new ValidationError('Estimate input must be a non-empty string or object.');
  }

  const confidence = evaluateConfidence({
    baseConfidence: estimatedAgeYears === null ? 0.1 : baseConfidence,
    consistent: true,
    isEstimate: true,
    issueCount: estimatedAgeYears === null ? 1 : 0,
  });

  const bracket = estimatedAgeYears !== null ? classifyAgeBracket(estimatedAgeYears, config.ageThresholds) : 'unknown';

  return {
    resultType: 'estimated',
    isVerified: false,
    source,
    estimatedAge: estimatedAgeYears,
    ageBracket: bracket,
    meetsMinimumAge: estimatedAgeYears !== null ? estimatedAgeYears >= config.minimumAge : null,
    minimumAge: config.minimumAge,
    confidence: confidence.score,
    confidenceLevel: confidence.level,
    classification,
    notes: [
      ...notes,
      'Estimates are informational only and must not replace age verification.',
    ],
    evaluatedAt: referenceDate.toISOString(),
  };
}
