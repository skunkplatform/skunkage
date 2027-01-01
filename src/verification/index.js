/**
 * SkunkAge Verification Engine.
 * Handles birth-date validation, minimum-age checks, configurable thresholds,
 * verification result objects, expiration/re-verification policies, failed-attempt tracking,
 * and manual review routing.
 */
import { ErrorCodes, SecurityError, ValidationError } from '../errors.js';
import { calculateAge, classifyAgeBracket, detectInconsistencies, evaluateConfidence } from '../ai/index.js';
import { validateBirthDate } from '../ocr/date-parser.js';
import { generateId } from '../utils.js';

/**
 * Checks whether an existing verification result has expired.
 * @param {object} result
 * @param {Date} [now=new Date()]
 */
export function isVerificationExpired(result, now = new Date()) {
  if (!result || !result.expiresAt) return true;
  const expiresMs = Date.parse(result.expiresAt);
  if (Number.isNaN(expiresMs)) return true;
  return now.getTime() >= expiresMs;
}

/**
 * Builds a structured, integration-ready verification result object.
 * Never includes raw identity document images or raw OCR text.
 *
 * @param {object} params
 */
function buildVerificationResult(params) {
  const {
    verificationId,
    status,
    verified,
    reason,
    calculatedAge,
    ageBracket,
    minimumAge,
    confidence,
    confidenceLevel,
    inconsistencies,
    manualReview,
    documentDigest,
    referenceDate,
    ttlSeconds,
    attemptCount,
    maxFailedAttempts,
  } = params;

  const expiresAt = new Date(referenceDate.getTime() + ttlSeconds * 1000).toISOString();

  return {
    verificationId,
    resultType: verified ? 'verified' : 'unverified',
    status,
    isVerified: verified,
    meetsMinimumAge: calculatedAge !== null ? calculatedAge >= minimumAge : false,
    minimumAge,
    age: calculatedAge,
    ageBracket,
    confidence,
    confidenceLevel,
    reason,
    inconsistencies,
    manualReview,
    documentDigest: documentDigest ?? null,
    verifiedAt: referenceDate.toISOString(),
    expiresAt,
    needsReverification: !verified,
    attempts: {
      failed: attemptCount,
      maxAllowed: maxFailedAttempts,
      locked: attemptCount >= maxFailedAttempts,
    },
  };
}

/**
 * Executes age verification against a validated birth date or OCR scan result.
 *
 * @param {object|string|Date} input
 *   Accepted forms:
 *   - Scan result object returned by `SkunkAge.scan(...)`
 *   - `{ birthDate, ocrConfidence?, declaredBirthDate?, declaredAge?, issueDate?, expiryDate?, dayFirst? }`
 *   - ISO/date string or `Date` instance (treated as a direct birth-date verification input)
 * @param {object} config
 * @param {object} [options]
 * @param {number} [options.minimumAge]
 * @param {Date} [options.referenceDate]
 * @param {number} [options.ttlSeconds]
 * @param {number} [options.failedAttempts=0]
 * @param {string} [options.manualReviewOverride] - Optional `'approve' | 'reject'` from an authorized reviewer
 * @returns {object}
 */
export function verifyAge(input, config, options = {}) {
  const referenceDate = options.referenceDate instanceof Date ? options.referenceDate : new Date();
  const minimumAge = options.minimumAge ?? config.minimumAge;
  const ttlSeconds = options.ttlSeconds ?? config.verificationTtlSeconds;
  const failedAttempts = Number.isInteger(options.failedAttempts) ? options.failedAttempts : 0;

  if (!Number.isInteger(minimumAge) || minimumAge < 0 || minimumAge > 130) {
    throw new ValidationError('options.minimumAge must be an integer between 0 and 130.');
  }

  // Block facial / biometric verification attempts
  if (input && typeof input === 'object' && !(input instanceof Date)) {
    const type = String(input.type || input.source || '').toLowerCase();
    if (
      type.includes('face') ||
      type.includes('biometric') ||
      input.resultType === 'estimated' ||
      input.facialEstimate !== undefined
    ) {
      throw new SecurityError(
        'Age estimates or biometric inputs cannot be used to verify age.',
        ErrorCodes.BIOMETRIC_PROHIBITED
      );
    }
  }

  const verificationId = generateId('ver');

  // Lockout protection on repeated failed attempts
  if (failedAttempts >= config.maxFailedAttempts && !options.manualReviewOverride) {
    return buildVerificationResult({
      verificationId,
      status: 'locked_out',
      verified: false,
      reason: 'Maximum failed verification attempts exceeded. Manual review or reset required.',
      calculatedAge: null,
      ageBracket: 'unknown',
      minimumAge,
      confidence: 0,
      confidenceLevel: 'low',
      inconsistencies: [],
      manualReview: { required: true, reason: 'max_failed_attempts_exceeded', status: 'pending' },
      documentDigest: null,
      referenceDate,
      ttlSeconds,
      attemptCount: failedAttempts,
      maxFailedAttempts: config.maxFailedAttempts,
    });
  }

  let birthDateRaw = null;
  let ocrConfidence = 1.0;
  let declaredBirthDate = null;
  let declaredAge = null;
  let issueDate = null;
  let expiryDate = null;
  let ocrIssues = [];
  let documentDigest = null;
  let dayFirst = options.dayFirst ?? !String(config.locale || '').toLowerCase().startsWith('en-us');

  if (typeof input === 'string' || input instanceof Date) {
    birthDateRaw = input;
  } else if (input && typeof input === 'object') {
    // Handle direct output of scanDocument()
    if (input.birthDate && typeof input.birthDate === 'object' && typeof input.birthDate.iso === 'string') {
      birthDateRaw = input.birthDate.iso;
      ocrConfidence = typeof input.confidence === 'number' ? input.confidence : 0.8;
      issueDate = input.documentDates?.issueDate ?? null;
      expiryDate = input.documentDates?.expiryDate ?? null;
      ocrIssues = Array.isArray(input.issues) ? input.issues : [];
      documentDigest = input.documentDigest ?? null;
    } else if (input.birthDate !== undefined) {
      birthDateRaw = input.birthDate;
      ocrConfidence = typeof input.ocrConfidence === 'number' ? input.ocrConfidence : 1.0;
      declaredBirthDate = input.declaredBirthDate ?? null;
      declaredAge = input.declaredAge ?? null;
      issueDate = input.issueDate ?? null;
      expiryDate = input.expiryDate ?? null;
      documentDigest = input.documentDigest ?? null;
      if (typeof input.dayFirst === 'boolean') dayFirst = input.dayFirst;
    } else {
      throw new ValidationError(
        'Verification input must include a valid birthDate or be a scan result object.',
        ErrorCodes.INVALID_INPUT
      );
    }
  } else {
    throw new ValidationError(
      'Verification input must be a date string, Date instance, scan result, or descriptor object.',
      ErrorCodes.INVALID_INPUT
    );
  }

  const birthValidation = validateBirthDate(birthDateRaw, {
    referenceDate,
    maxAgeYears: config.maxAgeYears,
    dayFirst,
  });

  if (!birthValidation.valid) {
    return buildVerificationResult({
      verificationId,
      status: 'failed',
      verified: false,
      reason: birthValidation.reason ?? 'Birth date validation failed.',
      calculatedAge: null,
      ageBracket: 'unknown',
      minimumAge,
      confidence: 0,
      confidenceLevel: 'low',
      inconsistencies: [],
      manualReview: { required: false, reason: null, status: 'not_required' },
      documentDigest,
      referenceDate,
      ttlSeconds,
      attemptCount: failedAttempts + 1,
      maxFailedAttempts: config.maxFailedAttempts,
    });
  }

  const ageInfo = calculateAge(birthValidation.iso, referenceDate, {
    maxAgeYears: config.maxAgeYears,
    dayFirst: true,
  });
  const ageBracket = classifyAgeBracket(ageInfo.years, config.ageThresholds);

  const consistency = detectInconsistencies({
    extractedBirthDate: birthValidation.iso,
    declaredBirthDate,
    declaredAge,
    issueDate,
    expiryDate,
    referenceDate,
    ocrIssues,
  });

  const confidenceEval = evaluateConfidence({
    baseConfidence: ocrConfidence,
    consistent: consistency.consistent,
    isEstimate: false,
    issueCount: ocrIssues.length,
  });

  // Manual review decision handling (authorized override)
  if (options.manualReviewOverride === 'approve') {
    const meetsAge = ageInfo.years >= minimumAge;
    return buildVerificationResult({
      verificationId,
      status: meetsAge ? 'verified' : 'underage',
      verified: meetsAge,
      reason: meetsAge
        ? 'Approved via authorized manual review.'
        : `Manual review completed: age ${ageInfo.years} does not meet minimum age ${minimumAge}.`,
      calculatedAge: ageInfo.years,
      ageBracket,
      minimumAge,
      confidence: confidenceEval.score,
      confidenceLevel: confidenceEval.level,
      inconsistencies: consistency.inconsistencies,
      manualReview: { required: false, reason: 'reviewed', status: 'approved' },
      documentDigest,
      referenceDate,
      ttlSeconds,
      attemptCount: failedAttempts,
      maxFailedAttempts: config.maxFailedAttempts,
    });
  }

  if (options.manualReviewOverride === 'reject') {
    return buildVerificationResult({
      verificationId,
      status: 'failed',
      verified: false,
      reason: 'Rejected via authorized manual review.',
      calculatedAge: ageInfo.years,
      ageBracket,
      minimumAge,
      confidence: confidenceEval.score,
      confidenceLevel: confidenceEval.level,
      inconsistencies: consistency.inconsistencies,
      manualReview: { required: false, reason: 'reviewed', status: 'rejected' },
      documentDigest,
      referenceDate,
      ttlSeconds,
      attemptCount: failedAttempts + 1,
      maxFailedAttempts: config.maxFailedAttempts,
    });
  }

  // Inconsistency or borderline confidence -> manual review
  if (!consistency.consistent) {
    return buildVerificationResult({
      verificationId,
      status: 'manual_review_required',
      verified: false,
      reason: 'Inconsistencies detected in verification data; manual review required.',
      calculatedAge: ageInfo.years,
      ageBracket,
      minimumAge,
      confidence: confidenceEval.score,
      confidenceLevel: confidenceEval.level,
      inconsistencies: consistency.inconsistencies,
      manualReview: { required: true, reason: 'data_inconsistency', status: 'pending' },
      documentDigest,
      referenceDate,
      ttlSeconds,
      attemptCount: failedAttempts + 1,
      maxFailedAttempts: config.maxFailedAttempts,
    });
  }

  if (ocrConfidence < config.manualReviewConfidenceFloor) {
    return buildVerificationResult({
      verificationId,
      status: 'failed',
      verified: false,
      reason: 'OCR confidence is too low to verify age.',
      calculatedAge: ageInfo.years,
      ageBracket,
      minimumAge,
      confidence: confidenceEval.score,
      confidenceLevel: confidenceEval.level,
      inconsistencies: [],
      manualReview: { required: false, reason: null, status: 'not_required' },
      documentDigest,
      referenceDate,
      ttlSeconds,
      attemptCount: failedAttempts + 1,
      maxFailedAttempts: config.maxFailedAttempts,
    });
  }

  if (ocrConfidence < config.minOcrConfidence) {
    return buildVerificationResult({
      verificationId,
      status: 'manual_review_required',
      verified: false,
      reason: 'Confidence falls within manual review threshold.',
      calculatedAge: ageInfo.years,
      ageBracket,
      minimumAge,
      confidence: confidenceEval.score,
      confidenceLevel: confidenceEval.level,
      inconsistencies: [],
      manualReview: { required: true, reason: 'borderline_confidence', status: 'pending' },
      documentDigest,
      referenceDate,
      ttlSeconds,
      attemptCount: failedAttempts,
      maxFailedAttempts: config.maxFailedAttempts,
    });
  }

  // Final minimum age check
  if (ageInfo.years < minimumAge) {
    return buildVerificationResult({
      verificationId,
      status: 'underage',
      verified: false,
      reason: `Calculated age (${ageInfo.years}) does not meet the minimum age requirement (${minimumAge}).`,
      calculatedAge: ageInfo.years,
      ageBracket,
      minimumAge,
      confidence: confidenceEval.score,
      confidenceLevel: confidenceEval.level,
      inconsistencies: [],
      manualReview: { required: false, reason: null, status: 'not_required' },
      documentDigest,
      referenceDate,
      ttlSeconds,
      attemptCount: failedAttempts + 1,
      maxFailedAttempts: config.maxFailedAttempts,
    });
  }

  return buildVerificationResult({
    verificationId,
    status: 'verified',
    verified: true,
    reason: 'Age verified successfully.',
    calculatedAge: ageInfo.years,
    ageBracket,
    minimumAge,
    confidence: confidenceEval.score,
    confidenceLevel: confidenceEval.level,
    inconsistencies: [],
    manualReview: { required: false, reason: null, status: 'not_required' },
    documentDigest,
    referenceDate,
    ttlSeconds,
    attemptCount: failedAttempts,
    maxFailedAttempts: config.maxFailedAttempts,
  });
}
