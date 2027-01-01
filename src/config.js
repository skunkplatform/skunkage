/**
 * Configuration management for SkunkAge.
 * Ensures safe defaults, strict validation, and secret redaction.
 */
import { ConfigurationError } from './errors.js';

export const ALLOWED_IMAGE_MIME_TYPES = Object.freeze([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export const DEFAULT_CONFIG = Object.freeze({
  minimumAge: 13,
  ageThresholds: Object.freeze({
    child: 0,
    teen: 13,
    adult: 18,
    senior: 65,
  }),
  maxFileSizeBytes: 5 * 1024 * 1024, // 5 MiB
  allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
  minOcrConfidence: 0.7,
  manualReviewConfidenceFloor: 0.45,
  verificationTtlSeconds: 24 * 60 * 60, // 24 hours
  maxFailedAttempts: 5,
  retentionPolicy: Object.freeze({
    storeDocuments: false,
    storeRawOcrText: false,
    resultTtlSeconds: 24 * 60 * 60,
    redactDatesInLogs: true,
  }),
  allowBiometricEstimation: false,
  strictDateValidation: true,
  maxAgeYears: 130,
  locale: 'en-US',
  logLevel: 'silent',
  ocrProvider: null,
  platform: Object.freeze({
    serviceName: 'skunkage',
    environment: 'production',
    apiKeyEnvVar: 'SKUNKPLATFORM_API_KEY',
    authValidator: null,
    permissionChecker: null,
  }),
});

/**
 * Validates and merges a user-provided config with DEFAULT_CONFIG.
 * Credentials are never hardcoded and apiKey values are kept private inside config snapshots.
 *
 * @param {object} [userConfig={}]
 * @returns {object}
 */
export function resolveConfig(userConfig = {}) {
  if (userConfig === null || typeof userConfig !== 'object' || Array.isArray(userConfig)) {
    throw new ConfigurationError('Configuration must be a plain object.');
  }

  if (userConfig.allowBiometricEstimation === true) {
    throw new ConfigurationError(
      'Biometric or facial-appearance age estimation is prohibited by SkunkAge policy.',
      { field: 'allowBiometricEstimation' }
    );
  }

  const minimumAge = userConfig.minimumAge ?? DEFAULT_CONFIG.minimumAge;
  if (!Number.isInteger(minimumAge) || minimumAge < 0 || minimumAge > 130) {
    throw new ConfigurationError('minimumAge must be an integer between 0 and 130.', {
      field: 'minimumAge',
    });
  }

  const maxAgeYears = userConfig.maxAgeYears ?? DEFAULT_CONFIG.maxAgeYears;
  if (!Number.isInteger(maxAgeYears) || maxAgeYears < 1 || maxAgeYears > 150) {
    throw new ConfigurationError('maxAgeYears must be an integer between 1 and 150.', {
      field: 'maxAgeYears',
    });
  }

  const maxFileSizeBytes = userConfig.maxFileSizeBytes ?? DEFAULT_CONFIG.maxFileSizeBytes;
  if (!Number.isInteger(maxFileSizeBytes) || maxFileSizeBytes <= 0 || maxFileSizeBytes > 25 * 1024 * 1024) {
    throw new ConfigurationError('maxFileSizeBytes must be a positive integer up to 26214400 (25 MiB).', {
      field: 'maxFileSizeBytes',
    });
  }

  const allowedMimeTypes = userConfig.allowedMimeTypes ?? DEFAULT_CONFIG.allowedMimeTypes;
  if (!Array.isArray(allowedMimeTypes) || allowedMimeTypes.length === 0) {
    throw new ConfigurationError('allowedMimeTypes must be a non-empty array of MIME types.', {
      field: 'allowedMimeTypes',
    });
  }

  const minOcrConfidence = userConfig.minOcrConfidence ?? DEFAULT_CONFIG.minOcrConfidence;
  if (typeof minOcrConfidence !== 'number' || Number.isNaN(minOcrConfidence) || minOcrConfidence < 0 || minOcrConfidence > 1) {
    throw new ConfigurationError('minOcrConfidence must be a number between 0 and 1.', {
      field: 'minOcrConfidence',
    });
  }

  const manualReviewConfidenceFloor =
    userConfig.manualReviewConfidenceFloor ?? DEFAULT_CONFIG.manualReviewConfidenceFloor;
  if (
    typeof manualReviewConfidenceFloor !== 'number' ||
    Number.isNaN(manualReviewConfidenceFloor) ||
    manualReviewConfidenceFloor < 0 ||
    manualReviewConfidenceFloor > minOcrConfidence
  ) {
    throw new ConfigurationError(
      'manualReviewConfidenceFloor must be a number between 0 and minOcrConfidence.',
      { field: 'manualReviewConfidenceFloor' }
    );
  }

  const verificationTtlSeconds =
    userConfig.verificationTtlSeconds ?? DEFAULT_CONFIG.verificationTtlSeconds;
  if (!Number.isInteger(verificationTtlSeconds) || verificationTtlSeconds <= 0) {
    throw new ConfigurationError('verificationTtlSeconds must be a positive integer.', {
      field: 'verificationTtlSeconds',
    });
  }

  const maxFailedAttempts = userConfig.maxFailedAttempts ?? DEFAULT_CONFIG.maxFailedAttempts;
  if (!Number.isInteger(maxFailedAttempts) || maxFailedAttempts < 1) {
    throw new ConfigurationError('maxFailedAttempts must be a positive integer.', {
      field: 'maxFailedAttempts',
    });
  }

  if (userConfig.ocrProvider !== undefined && userConfig.ocrProvider !== null && typeof userConfig.ocrProvider !== 'function') {
    throw new ConfigurationError('ocrProvider must be a function or null.', {
      field: 'ocrProvider',
    });
  }

  const ageThresholds = {
    ...DEFAULT_CONFIG.ageThresholds,
    ...(userConfig.ageThresholds && typeof userConfig.ageThresholds === 'object'
      ? userConfig.ageThresholds
      : {}),
  };

  for (const [name, value] of Object.entries(ageThresholds)) {
    if (!Number.isInteger(value) || value < 0 || value > 130) {
      throw new ConfigurationError(`ageThresholds.${name} must be an integer between 0 and 130.`, {
        field: `ageThresholds.${name}`,
      });
    }
  }

  const retentionPolicy = {
    ...DEFAULT_CONFIG.retentionPolicy,
    ...(userConfig.retentionPolicy && typeof userConfig.retentionPolicy === 'object'
      ? userConfig.retentionPolicy
      : {}),
  };

  // Never persist raw identity documents by default; explicitly guard against accidental logging
  retentionPolicy.storeDocuments = false;
  retentionPolicy.storeRawOcrText = false;

  const platform = {
    ...DEFAULT_CONFIG.platform,
    ...(userConfig.platform && typeof userConfig.platform === 'object' ? userConfig.platform : {}),
  };

  if (platform.authValidator !== null && typeof platform.authValidator !== 'function') {
    throw new ConfigurationError('platform.authValidator must be a function or null.', {
      field: 'platform.authValidator',
    });
  }

  if (platform.permissionChecker !== null && typeof platform.permissionChecker !== 'function') {
    throw new ConfigurationError('platform.permissionChecker must be a function or null.', {
      field: 'platform.permissionChecker',
    });
  }

  return Object.freeze({
    minimumAge,
    ageThresholds: Object.freeze(ageThresholds),
    maxFileSizeBytes,
    allowedMimeTypes: Object.freeze([...allowedMimeTypes]),
    minOcrConfidence,
    manualReviewConfidenceFloor,
    verificationTtlSeconds,
    maxFailedAttempts,
    retentionPolicy: Object.freeze(retentionPolicy),
    allowBiometricEstimation: false,
    strictDateValidation: Boolean(userConfig.strictDateValidation ?? DEFAULT_CONFIG.strictDateValidation),
    maxAgeYears,
    locale: typeof userConfig.locale === 'string' && userConfig.locale.trim() ? userConfig.locale.trim() : DEFAULT_CONFIG.locale,
    logLevel: ['silent', 'error', 'warn', 'info'].includes(userConfig.logLevel) ? userConfig.logLevel : DEFAULT_CONFIG.logLevel,
    ocrProvider: userConfig.ocrProvider ?? null,
    platform: Object.freeze(platform),
  });
}

/**
 * Returns a redacted public view of a config object safe for diagnostics and responses.
 * @param {object} config
 */
export function sanitizeConfigForDisplay(config) {
  return {
    minimumAge: config.minimumAge,
    ageThresholds: { ...config.ageThresholds },
    maxFileSizeBytes: config.maxFileSizeBytes,
    allowedMimeTypes: [...config.allowedMimeTypes],
    minOcrConfidence: config.minOcrConfidence,
    manualReviewConfidenceFloor: config.manualReviewConfidenceFloor,
    verificationTtlSeconds: config.verificationTtlSeconds,
    maxFailedAttempts: config.maxFailedAttempts,
    retentionPolicy: { ...config.retentionPolicy },
    allowBiometricEstimation: false,
    strictDateValidation: config.strictDateValidation,
    maxAgeYears: config.maxAgeYears,
    locale: config.locale,
    hasOcrProvider: typeof config.ocrProvider === 'function',
    platform: {
      serviceName: config.platform.serviceName,
      environment: config.platform.environment,
      hasAuthValidator: typeof config.platform.authValidator === 'function',
      hasPermissionChecker: typeof config.platform.permissionChecker === 'function',
    },
  };
}
