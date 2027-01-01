# API Reference — `@skunkplatform/skunkage`

API Version: `2027-01-01`  
Package Version: `1.0.0`

## Main Entry Point (`@skunkplatform/skunkage`)

Default export `SkunkAge` provides the singleton API. For multi-tenant isolation, import `createSkunkAgeInstance(config)`.

### `SkunkAge.initialize(config)`

Initializes or reconfigures the SkunkAge instance.

**Parameters (`config`):**
- `minimumAge` (`number`, default `13`): Integer between `0` and `130`.
- `ageThresholds` (`object`, default `{ child: 0, teen: 13, adult: 18, senior: 65 }`): Bracket thresholds.
- `maxFileSizeBytes` (`number`, default `5242880`): Maximum image payload size (up to 25 MiB).
- `allowedMimeTypes` (`string[]`, default `['image/png', 'image/jpeg', 'image/webp']`).
- `minOcrConfidence` (`number`, default `0.7`): Minimum confidence (`0..1`) for automatic verification.
- `manualReviewConfidenceFloor` (`number`, default `0.45`): Lower bound for manual review routing.
- `verificationTtlSeconds` (`number`, default `86400`): Expiration TTL for verification results.
- `maxFailedAttempts` (`number`, default `5`): Lockout threshold for failed verification attempts.
- `maxAgeYears` (`number`, default `130`): Upper plausible age bound.
- `locale` (`string`, default `'en-US'`): Controls default `dayFirst` parsing hint for ambiguous numeric dates.
- `logLevel` (`'silent'|'error'|'warn'|'info'`, default `'silent'`).
- `ocrProvider` (`Function | null`, default `null`): Async function `(buffer, metadata) => ({ text, confidence })`.
- `platform` (`object`): Optional `{ serviceName, environment, apiKeyEnvVar, authValidator, permissionChecker }`.
- `allowBiometricEstimation` (`boolean`, must be `false`): Setting `true` throws `ConfigurationError`.

**Returns:** `{ initialized: true, version, apiVersion, config }` (redacted public config view).

---

### `await SkunkAge.scan(image, options?)`

Validates and extracts structured date metadata from either:
- A binary image (`Buffer`, `Uint8Array`, `ArrayBuffer`, base64 data URI, or `{ buffer|data, mimeType }`) processed by `config.ocrProvider`.
- A pre-extracted text object `{ text, confidence?, dayFirst? }`.

If a binary image is provided without a configured `ocrProvider`, throws `OcrError` with code `SKUNKAGE_OCR_PROVIDER_MISSING`.

**Returns:**
```json
{
  "operation": "scan",
  "resultType": "ocr_scan",
  "isVerified": false,
  "source": "provided_text",
  "documentDigest": "<sha256>",
  "mimeType": null,
  "sizeBytes": null,
  "lineCount": 4,
  "characterCount": 68,
  "extractedDateCount": 3,
  "invalidDateCount": 0,
  "birthDate": { "iso": "2000-05-14", "format": "DMY", "label": "birth_date", "ambiguous": false },
  "documentDates": { "expiryDate": "2031-06-01", "issueDate": "2021-06-01" },
  "confidence": 0.987,
  "meetsConfidenceThreshold": true,
  "incomplete": false,
  "issues": []
}
```
Raw document text and image bytes are never stored or returned.

---

### `await SkunkAge.estimate(input, options?)`

Produces a **non-verified** age estimate from non-biometric text or numeric cues (`string`, `{ text }`, `{ declaredAge }`, or `{ birthYear }`).

Rejects facial appearance / biometric inputs with `SecurityError` (`SKUNKAGE_BIOMETRIC_PROHIBITED`).

**Returns:** `{ operation: 'estimate', resultType: 'estimated', isVerified: false, estimatedAge, ageBracket, meetsMinimumAge, minimumAge, confidence, confidenceLevel, classification, notes, evaluatedAt }`.

---

### `await SkunkAge.verify(input, options?)`

Verifies age against a validated birth date or OCR scan result.

**Parameters:**
- `input`: Scan result object from `scan()`, ISO/date string, `Date`, or `{ birthDate, ocrConfidence?, declaredBirthDate?, declaredAge?, issueDate?, expiryDate?, dayFirst? }`.
- `options`: `{ minimumAge?, referenceDate?, ttlSeconds?, failedAttempts?, manualReviewOverride?: 'approve'|'reject', context? }`.

**Status values:** `'verified'`, `'underage'`, `'failed'`, `'manual_review_required'`, `'locked_out'`.

---

### `SkunkAge.getResult(now?)`

Returns the most recent operation result (or `null`). Verification results automatically compute `expired` and `needsReverification`.

---

### `SkunkAge.reset(options?)`

Clears stored result state and failed-attempt counters. Pass `{ resetConfig: true }` to restore default configuration.

---

## Subpath Exports

- `@skunkplatform/skunkage/errors` — `SkunkAgeError` hierarchy, `ErrorCodes`, `toStructuredError`
- `@skunkplatform/skunkage/config` — `DEFAULT_CONFIG`, `resolveConfig`, `sanitizeConfigForDisplay`
- `@skunkplatform/skunkage/ocr` — `scanDocument`, `validateImageInput`, `normalizeDate`, `validateBirthDate`, `extractDatesFromText`, `computeOcrConfidence`
- `@skunkplatform/skunkage/ai` — `calculateAge`, `classifyText`, `classifyAgeBracket`, `detectInconsistencies`, `evaluateConfidence`, `estimateAge`
- `@skunkplatform/skunkage/verification` — `verifyAge`, `isVerificationExpired`
- `@skunkplatform/skunkage/platform` — `authenticatePlatformRequest`, `checkPermission`, `buildPlatformResponse`, `evaluateServiceRestriction`
