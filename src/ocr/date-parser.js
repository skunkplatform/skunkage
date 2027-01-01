/**
 * Date extraction, normalization, and strict calendar validation utilities.
 */
import { ErrorCodes, ValidationError } from '../errors.js';

const MONTH_MAP = Object.freeze({
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
});

/**
 * Returns true if the given Gregorian year is a leap year.
 * @param {number} year
 */
export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Returns the number of days in a given month (1-12) and year.
 * @param {number} year
 * @param {number} month
 */
export function daysInMonth(year, month) {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if ([4, 6, 9, 11].includes(month)) return 30;
  return 31;
}

/**
 * Formats year, month, day into normalized ISO YYYY-MM-DD string.
 * @param {number} year
 * @param {number} month
 * @param {number} day
 */
export function formatIsoDate(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Strictly validates calendar date parts (year, month, day).
 * @param {number} year
 * @param {number} month
 * @param {number} day
 * @returns {{ valid: boolean, reason?: string, iso?: string }}
 */
export function validateDateParts(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return { valid: false, reason: 'Date components must be integers.' };
  }
  if (year < 1850 || year > 2100) {
    return { valid: false, reason: `Year ${year} is out of valid range (1850-2100).` };
  }
  if (month < 1 || month > 12) {
    return { valid: false, reason: `Month ${month} must be between 1 and 12.` };
  }
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    return { valid: false, reason: `Day ${day} is invalid for ${year}-${String(month).padStart(2, '0')} (max ${maxDay}).` };
  }
  return { valid: true, iso: formatIsoDate(year, month, day) };
}

/**
 * Normalizes a date string or Date object into `{ valid, iso, year, month, day, format, ambiguous, reason }`.
 *
 * Supported formats:
 * - YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD
 * - DD/MM/YYYY / MM/DD/YYYY (uses `dayFirst` hint; flags ambiguity when both <= 12)
 * - DD MMM YYYY (e.g., 14 Jan 2000)
 * - MMM DD, YYYY (e.g., Jan 14, 2000)
 * - Date object (UTC parts)
 *
 * @param {string|Date} rawDate
 * @param {object} [options]
 * @param {boolean} [options.dayFirst=true]
 */
export function normalizeDate(rawDate, options = {}) {
  const dayFirst = options.dayFirst ?? true;

  if (rawDate instanceof Date) {
    if (Number.isNaN(rawDate.getTime())) {
      return { valid: false, reason: 'Invalid Date instance.' };
    }
    const year = rawDate.getUTCFullYear();
    const month = rawDate.getUTCMonth() + 1;
    const day = rawDate.getUTCDate();
    const check = validateDateParts(year, month, day);
    if (!check.valid) return check;
    return { valid: true, iso: check.iso, year, month, day, format: 'date-object', ambiguous: false };
  }

  if (typeof rawDate !== 'string') {
    return { valid: false, reason: 'Date input must be a string or Date instance.' };
  }

  const trimmed = rawDate.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Date string is empty.' };
  }

  // 1) ISO-like: YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD (also accepts ISO timestamps)
  let match = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:T.*)?$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const check = validateDateParts(year, month, day);
    if (!check.valid) return check;
    return { valid: true, iso: check.iso, year, month, day, format: 'YMD', ambiguous: false };
  }

  // 2) Numeric D/M/Y or M/D/Y
  match = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (match) {
    const a = Number(match[1]);
    const b = Number(match[2]);
    const year = Number(match[3]);
    let day;
    let month;
    let ambiguous = false;

    if (a > 12 && b <= 12) {
      day = a;
      month = b;
    } else if (b > 12 && a <= 12) {
      month = a;
      day = b;
    } else if (a <= 12 && b <= 12) {
      ambiguous = a !== b;
      if (dayFirst) {
        day = a;
        month = b;
      } else {
        month = a;
        day = b;
      }
    } else {
      return { valid: false, reason: 'Neither numeric part is a valid month (1-12).' };
    }

    const check = validateDateParts(year, month, day);
    if (!check.valid) return check;
    return {
      valid: true,
      iso: check.iso,
      year,
      month,
      day,
      format: dayFirst ? 'DMY' : 'MDY',
      ambiguous,
    };
  }

  // 3) DD MMM YYYY (e.g. 14 Jan 2000 or 14-January-2000)
  match = trimmed.match(/^(\d{1,2})[\s,-]+([A-Za-z]{3,9})[\s,-]+(\d{4})$/);
  if (match) {
    const day = Number(match[1]);
    const month = MONTH_MAP[match[2].toLowerCase()];
    const year = Number(match[3]);
    if (!month) return { valid: false, reason: `Unrecognized month name '${match[2]}'.` };
    const check = validateDateParts(year, month, day);
    if (!check.valid) return check;
    return { valid: true, iso: check.iso, year, month, day, format: 'D-MMM-Y', ambiguous: false };
  }

  // 4) MMM DD, YYYY (e.g. Jan 14, 2000)
  match = trimmed.match(/^([A-Za-z]{3,9})[\s,-]+(\d{1,2})[\s,-]+(\d{4})$/);
  if (match) {
    const month = MONTH_MAP[match[1].toLowerCase()];
    const day = Number(match[2]);
    const year = Number(match[3]);
    if (!month) return { valid: false, reason: `Unrecognized month name '${match[1]}'.` };
    const check = validateDateParts(year, month, day);
    if (!check.valid) return check;
    return { valid: true, iso: check.iso, year, month, day, format: 'MMM-D-Y', ambiguous: false };
  }

  return { valid: false, reason: 'Unrecognized date format.' };
}

/**
 * Validates that a normalized birth date is not in the future and not impossibly old.
 * @param {string|Date} rawDate
 * @param {object} [options]
 * @param {Date} [options.referenceDate]
 * @param {number} [options.maxAgeYears=130]
 * @param {boolean} [options.dayFirst=true]
 */
export function validateBirthDate(rawDate, options = {}) {
  const referenceDate = options.referenceDate instanceof Date ? options.referenceDate : new Date();
  const maxAgeYears = options.maxAgeYears ?? 130;
  const normalized = normalizeDate(rawDate, { dayFirst: options.dayFirst ?? true });

  if (!normalized.valid) {
    return normalized;
  }

  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();

  const isFuture =
    normalized.year > refYear ||
    (normalized.year === refYear && normalized.month > refMonth) ||
    (normalized.year === refYear && normalized.month === refMonth && normalized.day > refDay);

  if (isFuture) {
    return {
      valid: false,
      iso: normalized.iso,
      reason: 'Birth date cannot be in the future.',
    };
  }

  if (refYear - normalized.year > maxAgeYears + 1) {
    return {
      valid: false,
      iso: normalized.iso,
      reason: `Birth date exceeds maximum plausible age (${maxAgeYears} years).`,
    };
  }

  return normalized;
}

/**
 * Asserts a birth date is valid or throws ValidationError.
 * @param {string|Date} rawDate
 * @param {object} [options]
 */
export function assertValidBirthDate(rawDate, options = {}) {
  const result = validateBirthDate(rawDate, options);
  if (!result.valid) {
    throw new ValidationError(result.reason ?? 'Invalid birth date.', ErrorCodes.DATE_INVALID, {
      reason: result.reason,
    });
  }
  return result;
}

/**
 * Extracts labeled and unlabeled date candidates from raw OCR document text.
 * Does not persist or log the source text.
 *
 * @param {string} text
 * @param {object} [options]
 * @param {boolean} [options.dayFirst=true]
 * @returns {Array<{ raw: string, label: string, normalized: object, score: number }>}
 */
export function extractDatesFromText(text, options = {}) {
  if (typeof text !== 'string' || !text.trim()) return [];

  const dayFirst = options.dayFirst ?? true;
  const candidates = [];
  const seen = new Set();

  const datePattern =
    '(?:\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{4}|\\d{1,2}[\\s,-]+[A-Za-z]{3,9}[\\s,-]+\\d{4}|[A-Za-z]{3,9}[\\s,-]+\\d{1,2}[\\s,-]+\\d{4})';

  const labelPatterns = [
    { label: 'birth_date', score: 0.95, regex: new RegExp(`(?:date\\s*of\\s*birth|birth\\s*date|d\\.?o\\.?b\\.?|born|fecha\\s*de\\s*nacimiento|nacimiento)\\s*[:\\-#]?\\s*(${datePattern})`, 'gi') },
    { label: 'expiry_date', score: 0.85, regex: new RegExp(`(?:expir(?:y|es|ation)|valid\\s*until|vencimiento)\\s*[:\\-#]?\\s*(${datePattern})`, 'gi') },
    { label: 'issue_date', score: 0.8, regex: new RegExp(`(?:issued?|date\\s*of\\s*issue|emisi[oó]n)\\s*[:\\-#]?\\s*(${datePattern})`, 'gi') },
  ];

  const matchedRanges = [];

  for (const { label, score, regex } of labelPatterns) {
    let m;
    while ((m = regex.exec(text)) !== null) {
      const raw = m[1].trim();
      const start = m.index + m[0].indexOf(m[1]);
      matchedRanges.push([start, start + raw.length]);
      const normalized = normalizeDate(raw, { dayFirst });
      const key = `${label}:${raw}:${normalized.iso ?? 'invalid'}`;
      if (!seen.has(key)) {
        seen.add(key);
        candidates.push({ raw, label, normalized, score: normalized.valid ? score : 0.2 });
      }
    }
  }

  // Fallback unlabeled dates
  const genericRegex = new RegExp(datePattern, 'gi');
  let gm;
  while ((gm = genericRegex.exec(text)) !== null) {
    const start = gm.index;
    const end = start + gm[0].length;
    const alreadyLabeled = matchedRanges.some(([s, e]) => start >= s && end <= e);
    if (alreadyLabeled) continue;

    const raw = gm[0].trim();
    const normalized = normalizeDate(raw, { dayFirst });
    const key = `unlabeled:${raw}:${normalized.iso ?? 'invalid'}`;
    if (!seen.has(key)) {
      seen.add(key);
      candidates.push({
        raw,
        label: 'unlabeled',
        normalized,
        score: normalized.valid ? 0.55 : 0.15,
      });
    }
  }

  return candidates;
}
