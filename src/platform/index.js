/**
 * SkunkPlatform integration helpers.
 * Handles authentication hooks, permission checks, configurable age restrictions,
 * and integration-ready response envelopes without exposing credentials.
 */
import { AuthorizationError, ErrorCodes } from '../errors.js';
import { safeEqual } from '../utils.js';
import { API_VERSION, VERSION } from '../version.js';

/**
 * Resolves the configured platform API key from process.env if available.
 * Never hardcodes secrets or returns the raw key in responses.
 *
 * @param {object} config
 * @returns {string|null}
 */
export function getConfiguredApiKeyFromEnv(config) {
  const envVar = config?.platform?.apiKeyEnvVar;
  if (typeof envVar !== 'string' || !envVar.trim()) return null;
  const val = process.env[envVar.trim()];
  return typeof val === 'string' && val.length > 0 ? val : null;
}

/**
 * Authenticates an incoming SkunkPlatform request context.
 * Supports either a custom `platform.authValidator(context)` or env-backed API key matching.
 *
 * @param {object} context
 * @param {object} config
 * @returns {Promise<{ authenticated: boolean, subject?: string, permissions?: string[] }>}
 */
export async function authenticatePlatformRequest(context = {}, config) {
  const validator = config?.platform?.authValidator;
  if (typeof validator === 'function') {
    const res = await validator(context);
    if (!res || res.authenticated !== true) {
      throw new AuthorizationError('SkunkPlatform authentication failed.', ErrorCodes.AUTH_ERROR);
    }
    return {
      authenticated: true,
      subject: typeof res.subject === 'string' ? res.subject : 'unknown',
      permissions: Array.isArray(res.permissions) ? [...res.permissions] : [],
    };
  }

  const expectedKey = getConfiguredApiKeyFromEnv(config);
  if (expectedKey) {
    const provided =
      typeof context.apiKey === 'string'
        ? context.apiKey
        : typeof context.authorization === 'string' && context.authorization.startsWith('Bearer ')
          ? context.authorization.slice(7).trim()
          : '';
    if (!provided || !safeEqual(provided, expectedKey)) {
      throw new AuthorizationError('Invalid or missing SkunkPlatform API credential.', ErrorCodes.AUTH_ERROR);
    }
    return {
      authenticated: true,
      subject: 'api_key_client',
      permissions: Array.isArray(context.permissions) ? [...context.permissions] : ['skunkage:verify', 'skunkage:estimate', 'skunkage:scan'],
    };
  }

  return {
    authenticated: true,
    subject: 'local',
    permissions: ['skunkage:verify', 'skunkage:estimate', 'skunkage:scan'],
  };
}

/**
 * Checks whether the authenticated principal holds the required permission.
 *
 * @param {object} principal
 * @param {string} requiredPermission
 * @param {object} config
 */
export async function checkPermission(principal, requiredPermission, config) {
  const checker = config?.platform?.permissionChecker;
  if (typeof checker === 'function') {
    const allowed = await checker(principal, requiredPermission);
    if (!allowed) {
      throw new AuthorizationError(
        `Permission '${requiredPermission}' denied.`,
        ErrorCodes.PERMISSION_DENIED,
        { requiredPermission }
      );
    }
    return true;
  }

  const permissions = Array.isArray(principal?.permissions) ? principal.permissions : [];
  if (permissions.includes('*') || permissions.includes(requiredPermission)) {
    return true;
  }

  throw new AuthorizationError(
    `Permission '${requiredPermission}' denied.`,
    ErrorCodes.PERMISSION_DENIED,
    { requiredPermission }
  );
}

/**
 * Wraps a SkunkAge result into a standardized SkunkPlatform API envelope.
 *
 * @param {string} operation
 * @param {object} data
 * @param {object} [meta={}]
 */
export function buildPlatformResponse(operation, data, meta = {}) {
  return {
    service: 'skunkage',
    packageVersion: VERSION,
    apiVersion: API_VERSION,
    operation,
    ok: true,
    data,
    meta: {
      timestamp: new Date().toISOString(),
      ...meta,
    },
  };
}

/**
 * Evaluates whether a verified age result satisfies a named service age restriction policy.
 *
 * @param {object} verificationResult
 * @param {Record<string, number>} policyMap - e.g. `{ chat: 13, store: 18, mature: 21 }`
 * @param {string} featureName
 */
export function evaluateServiceRestriction(verificationResult, policyMap, featureName) {
  if (!policyMap || typeof policyMap !== 'object' || !(featureName in policyMap)) {
    throw new AuthorizationError(
      `Unknown age restriction policy '${featureName}'.`,
      ErrorCodes.PERMISSION_DENIED
    );
  }
  const requiredAge = policyMap[featureName];
  if (!verificationResult || verificationResult.isVerified !== true || verificationResult.resultType !== 'verified') {
    return {
      feature: featureName,
      allowed: false,
      requiredAge,
      reason: 'Age has not been verified.',
    };
  }
  if (typeof verificationResult.age !== 'number' || verificationResult.age < requiredAge) {
    return {
      feature: featureName,
      allowed: false,
      requiredAge,
      reason: `Minimum age requirement (${requiredAge}) not met.`,
    };
  }
  return {
    feature: featureName,
    allowed: true,
    requiredAge,
    reason: 'Age restriction satisfied.',
  };
}
