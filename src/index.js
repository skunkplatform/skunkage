/**
 * @skunkplatform/skunkage — Main Entry Point
 *
 * Public API:
 *   SkunkAge.initialize(config)
 *   SkunkAge.scan(image, options?)
 *   SkunkAge.estimate(input, options?)
 *   SkunkAge.verify(input, options?)
 *   SkunkAge.getResult()
 *   SkunkAge.reset()
 */
import { resolveConfig, sanitizeConfigForDisplay, DEFAULT_CONFIG } from './config.js';
import {
  SkunkAgeError,
  ConfigurationError,
  ValidationError,
  SecurityError,
  OcrError,
  VerificationError,
  AuthorizationError,
  ExternalApiError,
  ErrorCodes,
  toStructuredError,
} from './errors.js';
import { scanDocument } from './ocr/index.js';
import { estimateAge } from './ai/index.js';
import { verifyAge, isVerificationExpired } from './verification/index.js';
import {
  authenticatePlatformRequest,
  checkPermission,
  buildPlatformResponse,
  evaluateServiceRestriction,
} from './platform/index.js';
import { createSafeLogger } from './utils.js';
import { VERSION, PACKAGE_NAME, API_VERSION, COPYRIGHT } from './version.js';

/**
 * Creates an isolated SkunkAge service instance.
 * Useful for multi-tenant services or concurrent test isolation.
 *
 * @param {object} [initialConfig]
 */
export function createSkunkAgeInstance(initialConfig = undefined) {
  let config = resolveConfig(initialConfig ?? {});
  let logger = createSafeLogger(config.logLevel);
  let lastResult = null;
  let failedAttempts = 0;
  let initialized = initialConfig !== undefined;

  function ensureInitialized() {
    if (!initialized) {
      config = resolveConfig({});
      logger = createSafeLogger(config.logLevel);
      initialized = true;
    }
  }

  return {
    /**
     * Initializes or reconfigures the SkunkAge instance.
     * @param {object} [userConfig={}]
     */
    initialize(userConfig = {}) {
      config = resolveConfig(userConfig);
      logger = createSafeLogger(config.logLevel);
      initialized = true;
      logger.info('SkunkAge initialized', sanitizeConfigForDisplay(config));
      return {
        initialized: true,
        version: VERSION,
        apiVersion: API_VERSION,
        config: sanitizeConfigForDisplay(config),
      };
    },

    /**
     * Scans an image binary (via configured ocrProvider) or pre-extracted text payload.
     * Returns structured OCR metadata and extracted date candidates without storing raw document text.
     *
     * @param {Buffer|Uint8Array|ArrayBuffer|string|object} image
     * @param {object} [options]
     * @returns {Promise<object>}
     */
    async scan(image, options = {}) {
      ensureInitialized();
      if (options.context) {
        const principal = await authenticatePlatformRequest(options.context, config);
        await checkPermission(principal, 'skunkage:scan', config);
      }

      const scanResult = await scanDocument(image, config, options);
      lastResult = {
        operation: 'scan',
        resultType: 'ocr_scan',
        isVerified: false,
        ...scanResult,
      };
      logger.info('Document scan completed', {
        source: scanResult.source,
        confidence: scanResult.confidence,
        incomplete: scanResult.incomplete,
      });
      return lastResult;
    },

    /**
     * Produces a non-verified age estimate from non-biometric text or numeric cues.
     * Facial appearance and biometric estimation are prohibited.
     *
     * @param {string|object} input
     * @param {object} [options]
     * @returns {Promise<object>}
     */
    async estimate(input, options = {}) {
      ensureInitialized();
      if (options.context) {
        const principal = await authenticatePlatformRequest(options.context, config);
        await checkPermission(principal, 'skunkage:estimate', config);
      }

      const referenceDate = options.referenceDate instanceof Date ? options.referenceDate : new Date();
      const estimateResult = estimateAge(input, config, referenceDate);
      lastResult = {
        operation: 'estimate',
        ...estimateResult,
      };
      logger.info('Age estimate generated', {
        resultType: estimateResult.resultType,
        confidence: estimateResult.confidence,
      });
      return lastResult;
    },

    /**
     * Verifies age against a validated birth date or OCR scan result.
     * Enforces minimum age, inconsistency checks, confidence floors, expiration,
     * failed attempt limits, and manual review routing.
     *
     * @param {string|Date|object} input
     * @param {object} [options]
     * @returns {Promise<object>}
     */
    async verify(input, options = {}) {
      ensureInitialized();
      if (options.context) {
        const principal = await authenticatePlatformRequest(options.context, config);
        await checkPermission(principal, 'skunkage:verify', config);
      }

      const verificationResult = verifyAge(input, config, {
        ...options,
        failedAttempts: options.failedAttempts ?? failedAttempts,
      });

      if (verificationResult.isVerified) {
        failedAttempts = 0;
      } else if (
        verificationResult.status === 'failed' ||
        verificationResult.status === 'underage' ||
        verificationResult.status === 'manual_review_required'
      ) {
        failedAttempts += 1;
      }

      lastResult = {
        operation: 'verify',
        ...verificationResult,
      };

      logger.info('Age verification completed', {
        status: verificationResult.status,
        isVerified: verificationResult.isVerified,
        confidence: verificationResult.confidence,
      });

      return lastResult;
    },

    /**
     * Returns the most recent result (scan, estimate, or verify), or null if reset/unused.
     * Automatically marks expired verification results as needing re-verification.
     *
     * @param {Date} [now=new Date()]
     * @returns {object|null}
     */
    getResult(now = new Date()) {
      if (!lastResult) return null;
      if (lastResult.operation === 'verify') {
        const expired = isVerificationExpired(lastResult, now);
        return {
          ...lastResult,
          expired,
          needsReverification: expired ? true : lastResult.needsReverification,
        };
      }
      return { ...lastResult };
    },

    /**
     * Clears stored result state and failed-attempt counters (retention/deletion helper).
     * @param {object} [options]
     * @param {boolean} [options.resetConfig=false]
     */
    reset(options = {}) {
      lastResult = null;
      failedAttempts = 0;
      if (options.resetConfig) {
        config = resolveConfig({});
        logger = createSafeLogger(config.logLevel);
        initialized = false;
      }
      return { reset: true, timestamp: new Date().toISOString() };
    },
  };
}

/**
 * Default singleton SkunkAge public API matching the proposed interface:
 *   SkunkAge.initialize(config)
 *   SkunkAge.scan(image)
 *   SkunkAge.estimate(input)
 *   SkunkAge.verify(input, options)
 *   SkunkAge.getResult()
 *   SkunkAge.reset()
 */
export const SkunkAge = createSkunkAgeInstance();

export {
  VERSION,
  PACKAGE_NAME,
  API_VERSION,
  COPYRIGHT,
  DEFAULT_CONFIG,
  SkunkAgeError,
  ConfigurationError,
  ValidationError,
  SecurityError,
  OcrError,
  VerificationError,
  AuthorizationError,
  ExternalApiError,
  ErrorCodes,
  toStructuredError,
  buildPlatformResponse,
  evaluateServiceRestriction,
  isVerificationExpired,
};

export default SkunkAge;
