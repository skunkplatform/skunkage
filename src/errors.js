/**
 * Structured error classes for SkunkAge.
 * Never include raw document contents, PII, or credentials in error messages or details.
 */

export const ErrorCodes = Object.freeze({
  INITIALIZATION_ERROR: 'SKUNKAGE_INITIALIZATION_ERROR',
  INVALID_CONFIG: 'SKUNKAGE_INVALID_CONFIG',
  INVALID_INPUT: 'SKUNKAGE_INVALID_INPUT',
  UNSUPPORTED_FORMAT: 'SKUNKAGE_UNSUPPORTED_FORMAT',
  FILE_TOO_LARGE: 'SKUNKAGE_FILE_TOO_LARGE',
  SECURITY_VIOLATION: 'SKUNKAGE_SECURITY_VIOLATION',
  OCR_ERROR: 'SKUNKAGE_OCR_ERROR',
  OCR_PROVIDER_MISSING: 'SKUNKAGE_OCR_PROVIDER_MISSING',
  DATE_INVALID: 'SKUNKAGE_DATE_INVALID',
  VERIFICATION_FAILED: 'SKUNKAGE_VERIFICATION_FAILED',
  VERIFICATION_EXPIRED: 'SKUNKAGE_VERIFICATION_EXPIRED',
  MANUAL_REVIEW_REQUIRED: 'SKUNKAGE_MANUAL_REVIEW_REQUIRED',
  AUTH_ERROR: 'SKUNKAGE_AUTH_ERROR',
  PERMISSION_DENIED: 'SKUNKAGE_PERMISSION_DENIED',
  RATE_LIMITED: 'SKUNKAGE_RATE_LIMITED',
  EXTERNAL_API_ERROR: 'SKUNKAGE_EXTERNAL_API_ERROR',
  BIOMETRIC_PROHIBITED: 'SKUNKAGE_BIOMETRIC_PROHIBITED',
});

export class SkunkAgeError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [options]
   * @param {number} [options.statusCode=400]
   * @param {Record<string, unknown>} [options.details]
   * @param {Error} [options.cause]
   */
  constructor(code, message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'SkunkAgeError';
    this.code = code;
    this.statusCode = Number.isInteger(options.statusCode) ? options.statusCode : 400;
    this.details = options.details && typeof options.details === 'object' ? { ...options.details } : {};
    this.timestamp = new Date().toISOString();
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  /**
   * Returns a safe, JSON-serializable structured error object.
   */
  toJSON() {
    return {
      error: true,
      name: this.name,
      code: this.code,
      message: this.message,
      statusCode: this.statusCode,
      details: this.details,
      timestamp: this.timestamp,
    };
  }
}

export class ConfigurationError extends SkunkAgeError {
  constructor(message, details = {}) {
    super(ErrorCodes.INVALID_CONFIG, message, { statusCode: 400, details });
    this.name = 'ConfigurationError';
  }
}

export class ValidationError extends SkunkAgeError {
  constructor(message, code = ErrorCodes.INVALID_INPUT, details = {}) {
    super(code, message, { statusCode: 400, details });
    this.name = 'ValidationError';
  }
}

export class SecurityError extends SkunkAgeError {
  constructor(message, code = ErrorCodes.SECURITY_VIOLATION, details = {}) {
    super(code, message, { statusCode: 403, details });
    this.name = 'SecurityError';
  }
}

export class OcrError extends SkunkAgeError {
  constructor(message, code = ErrorCodes.OCR_ERROR, details = {}, cause = undefined) {
    super(code, message, { statusCode: 422, details, cause });
    this.name = 'OcrError';
  }
}

export class VerificationError extends SkunkAgeError {
  constructor(message, code = ErrorCodes.VERIFICATION_FAILED, details = {}) {
    super(code, message, { statusCode: 422, details });
    this.name = 'VerificationError';
  }
}

export class AuthorizationError extends SkunkAgeError {
  constructor(message, code = ErrorCodes.AUTH_ERROR, details = {}) {
    super(code, message, { statusCode: code === ErrorCodes.PERMISSION_DENIED ? 403 : 401, details });
    this.name = 'AuthorizationError';
  }
}

export class ExternalApiError extends SkunkAgeError {
  constructor(message, code = ErrorCodes.EXTERNAL_API_ERROR, details = {}, statusCode = 502) {
    super(code, message, { statusCode, details });
    this.name = 'ExternalApiError';
  }
}

/**
 * Normalizes any thrown error into a structured SkunkAgeError JSON object.
 * @param {unknown} err
 */
export function toStructuredError(err) {
  if (err instanceof SkunkAgeError) {
    return err.toJSON();
  }
  const message = err instanceof Error ? err.message : 'An unexpected error occurred';
  return new SkunkAgeError(ErrorCodes.INITIALIZATION_ERROR, message, { statusCode: 500 }).toJSON();
}
