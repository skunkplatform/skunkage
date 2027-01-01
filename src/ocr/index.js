/**
 * SkunkAge OCR Engine.
 * Supports:
 *  - Strict binary image validation (magic bytes, MIME type, size limit, SSRF/XSS protection).
 *  - Pluggable OCR provider functions for real image-to-text extraction.
 *  - Structured document text recognition, date extraction, normalization, and confidence scoring.
 */
import { ErrorCodes, OcrError, ValidationError } from '../errors.js';
import { clamp, computeDigest, round } from '../utils.js';
import { validateImageInput } from './image-validator.js';
import { extractDatesFromText, normalizeDate, validateBirthDate, validateDateParts } from './date-parser.js';

export { validateImageInput, detectImageFormat, isSuspiciousPayload } from './image-validator.js';
export {
  normalizeDate,
  validateDateParts,
  validateBirthDate,
  assertValidBirthDate,
  extractDatesFromText,
  isLeapYear,
  daysInMonth,
  formatIsoDate,
} from './date-parser.js';

/**
 * Computes a normalized OCR confidence score (0..1) factoring in provider confidence,
 * date validity, labeling clarity, and ambiguity.
 *
 * @param {object} params
 * @param {number} params.providerConfidence
 * @param {Array<object>} params.extractedDates
 * @param {boolean} params.hasLabeledBirthDate
 * @param {boolean} params.hasAmbiguousDate
 * @param {boolean} params.hasInvalidDate
 * @returns {number}
 */
export function computeOcrConfidence({
  providerConfidence = 0.8,
  extractedDates = [],
  hasLabeledBirthDate = false,
  hasAmbiguousDate = false,
  hasInvalidDate = false,
}) {
  let score = clamp(providerConfidence, 0, 1);

  if (extractedDates.length === 0) {
    score *= 0.25;
  } else if (hasLabeledBirthDate) {
    score = Math.min(1, score * 1.05);
  } else {
    score *= 0.75;
  }

  if (hasAmbiguousDate) score *= 0.8;
  if (hasInvalidDate) score *= 0.65;

  return round(clamp(score, 0, 1), 4);
}

/**
 * Analyzes extracted OCR text without logging or storing raw document contents.
 * @param {string} rawText
 * @param {object} config
 * @param {number} [providerConfidence=0.85]
 * @param {object} [meta={}]
 */
export function analyzeDocumentText(rawText, config, providerConfidence = 0.85, meta = {}) {
  if (typeof rawText !== 'string') {
    throw new ValidationError('OCR text must be a string.', ErrorCodes.INVALID_INPUT);
  }

  const trimmed = rawText.trim();
  const issues = [];

  if (!trimmed) {
    issues.push('No readable text detected in document.');
  }

  const dayFirst = meta.dayFirst ?? !String(config.locale || '').toLowerCase().startsWith('en-us');
  const candidates = extractDatesFromText(trimmed, { dayFirst });

  const validDates = candidates.filter((c) => c.normalized.valid);
  const invalidDates = candidates.filter((c) => !c.normalized.valid);
  const birthDateCandidates = candidates.filter((c) => c.label === 'birth_date' && c.normalized.valid);
  const expiryCandidates = candidates.filter((c) => c.label === 'expiry_date' && c.normalized.valid);
  const issueCandidates = candidates.filter((c) => c.label === 'issue_date' && c.normalized.valid);

  if (validDates.length === 0) {
    issues.push('No valid dates were found in the extracted text.');
  }
  if (invalidDates.length > 0) {
    issues.push(`Detected ${invalidDates.length} invalid or malformed date string(s).`);
  }

  const hasAmbiguousDate = validDates.some((c) => c.normalized.ambiguous);
  if (hasAmbiguousDate) {
    issues.push('One or more extracted dates are ambiguous between DD/MM and MM/DD.');
  }

  const selectedBirthCandidate =
    birthDateCandidates[0] ??
    validDates.find((c) => c.label === 'unlabeled') ??
    null;

  let birthDate = null;
  if (selectedBirthCandidate) {
    const birthValidation = validateBirthDate(selectedBirthCandidate.normalized.iso, {
      maxAgeYears: config.maxAgeYears,
      dayFirst,
    });
    if (birthValidation.valid) {
      birthDate = {
        iso: birthValidation.iso,
        format: selectedBirthCandidate.normalized.format,
        label: selectedBirthCandidate.label,
        ambiguous: Boolean(selectedBirthCandidate.normalized.ambiguous),
      };
    } else {
      issues.push(birthValidation.reason ?? 'Selected birth date failed validation.');
    }
  } else if (validDates.length > 0) {
    issues.push('Dates were found, but none could be identified as a birth date.');
  }

  // Inconsistency checks across document dates
  if (birthDateCandidates.length > 1) {
    const uniqueBirthIso = new Set(birthDateCandidates.map((c) => c.normalized.iso));
    if (uniqueBirthIso.size > 1) {
      issues.push('Multiple conflicting birth dates detected in document.');
    }
  }

  const confidence = computeOcrConfidence({
    providerConfidence,
    extractedDates: validDates,
    hasLabeledBirthDate: birthDateCandidates.length > 0,
    hasAmbiguousDate,
    hasInvalidDate: invalidDates.length > 0,
  });

  // Never include raw document text in the returned object (privacy by design)
  return {
    source: meta.source ?? 'text',
    documentDigest: meta.sha256 ?? computeDigest(trimmed),
    mimeType: meta.mimeType ?? null,
    sizeBytes: meta.sizeBytes ?? null,
    lineCount: trimmed ? trimmed.split(/\r?\n/).length : 0,
    characterCount: trimmed.length,
    extractedDateCount: validDates.length,
    invalidDateCount: invalidDates.length,
    birthDate,
    documentDates: {
      expiryDate: expiryCandidates[0]?.normalized.iso ?? null,
      issueDate: issueCandidates[0]?.normalized.iso ?? null,
    },
    confidence,
    meetsConfidenceThreshold: confidence >= config.minOcrConfidence,
    incomplete: !birthDate || confidence < config.minOcrConfidence,
    issues,
  };
}

/**
 * Runs OCR scanning on either:
 *  - A validated image binary (Buffer / Uint8Array / ArrayBuffer / data URI / `{ data|buffer, mimeType }`)
 *    processed via the configured `config.ocrProvider`.
 *  - A pre-extracted text payload `{ text, confidence?, dayFirst? }` from an upstream OCR pipeline.
 *
 * @param {Buffer|Uint8Array|ArrayBuffer|string|object} input
 * @param {object} config
 * @param {object} [options]
 * @returns {Promise<object>}
 */
export async function scanDocument(input, config, options = {}) {
  // Structured text input path (for upstream OCR pipelines or deterministic testing)
  if (input && typeof input === 'object' && !Buffer.isBuffer(input) && !(input instanceof Uint8Array) && typeof input.text === 'string') {
    const providerConfidence =
      typeof input.confidence === 'number' ? clamp(input.confidence, 0, 1) : 0.85;
    return analyzeDocumentText(input.text, config, providerConfidence, {
      source: 'provided_text',
      dayFirst: options.dayFirst ?? input.dayFirst,
    });
  }

  // Binary image path
  const validated = validateImageInput(input, config);
  const ocrProvider = options.ocrProvider ?? config.ocrProvider;

  if (typeof ocrProvider !== 'function') {
    throw new OcrError(
      'No OCR provider is configured to extract text from binary images. Provide an ocrProvider function in SkunkAge.initialize(config) or supply pre-extracted { text, confidence }.',
      ErrorCodes.OCR_PROVIDER_MISSING,
      {
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
      }
    );
  }

  let providerResult;
  try {
    providerResult = await ocrProvider(validated.buffer, {
      mimeType: validated.mimeType,
      extension: validated.extension,
      sizeBytes: validated.sizeBytes,
      sha256: validated.sha256,
    });
  } catch (err) {
    if (err instanceof OcrError) throw err;
    throw new OcrError(
      'OCR provider failed to process the image.',
      ErrorCodes.OCR_ERROR,
      { reason: err instanceof Error ? err.message : 'unknown_provider_error' },
      err instanceof Error ? err : undefined
    );
  }

  const rawText =
    typeof providerResult === 'string'
      ? providerResult
      : providerResult && typeof providerResult.text === 'string'
        ? providerResult.text
        : '';

  const providerConfidence =
    providerResult && typeof providerResult.confidence === 'number'
      ? clamp(providerResult.confidence, 0, 1)
      : 0.85;

  return analyzeDocumentText(rawText, config, providerConfidence, {
    source: 'ocr_provider',
    mimeType: validated.mimeType,
    sizeBytes: validated.sizeBytes,
    sha256: validated.sha256,
    dayFirst: options.dayFirst,
  });
}
