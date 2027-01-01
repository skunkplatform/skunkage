/**
 * Reusable security, privacy, and validation utilities for SkunkAge.
 */
import crypto from 'node:crypto';

/**
 * Generates an opaque correlation or verification ID.
 * @param {string} [prefix='sa']
 */
export function generateId(prefix = 'sa') {
  return `${prefix}_${crypto.randomUUID()}`;
}

/**
 * Clamps a numeric value to [min, max].
 * @param {number} value
 * @param {number} [min=0]
 * @param {number} [max=1]
 */
export function clamp(value, min = 0, max = 1) {
  if (typeof value !== 'number' || Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Rounds a number to fixed decimal places.
 * @param {number} value
 * @param {number} [decimals=4]
 */
export function round(value, decimals = 4) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Redacts PII (dates, document numbers, secrets, emails) from text before any logging or diagnostics.
 * @param {string} value
 */
export function redactSensitiveText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\b/g, '[REDACTED_DATE]')
    .replace(/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{4}\b/g, '[REDACTED_DATE]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .replace(/\b[A-Z]{1,2}\d{6,9}\b/gi, '[REDACTED_DOC_ID]')
    .replace(/(api[_-]?key|token|secret|password)\s*[:=]\s*["']?[^\s"',;]+["']?/gi, '$1=[REDACTED]');
}

/**
 * Computes a SHA-256 hex digest of a Buffer or string without retaining the original payload.
 * Useful for de-duplication / audit correlation without storing identity documents.
 * @param {Buffer|Uint8Array|string} data
 */
export function computeDigest(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Performs a constant-time comparison of two strings.
 * @param {string} a
 * @param {string} b
 */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Checks whether a value is a plain object.
 * @param {unknown} value
 */
export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
}

/**
 * Removes sensitive credential fields from an object shallowly.
 * @param {Record<string, unknown>} obj
 */
export function stripCredentials(obj) {
  if (!isPlainObject(obj)) return {};
  const forbidden = new Set(['apikey', 'api_key', 'password', 'secret', 'token', 'authorization']);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!forbidden.has(k.toLowerCase())) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Safe logger that never logs document contents or sensitive fields.
 * @param {'silent'|'error'|'warn'|'info'} level
 */
export function createSafeLogger(level = 'silent') {
  const rank = { silent: 0, error: 1, warn: 2, info: 3 };
  const active = rank[level] ?? 0;

  const format = (msg, meta) => {
    const safeMsg = redactSensitiveText(String(msg));
    if (!meta || !isPlainObject(meta)) return safeMsg;
    const safeMeta = stripCredentials(meta);
    return `${safeMsg} ${JSON.stringify(safeMeta)}`;
  };

  return Object.freeze({
    error(msg, meta) {
      if (active >= 1) console.error(`[SkunkAge:ERROR] ${format(msg, meta)}`);
    },
    warn(msg, meta) {
      if (active >= 2) console.warn(`[SkunkAge:WARN] ${format(msg, meta)}`);
    },
    info(msg, meta) {
      if (active >= 3) console.info(`[SkunkAge:INFO] ${format(msg, meta)}`);
    },
  });
}
