# Changelog

All notable changes to `@skunkplatform/skunkage` are documented in this file.

## [1.0.0] - 2027-01-01

### Added
- Project foundation with ESM exports, structured `SkunkAgeError` hierarchy, validated configuration, safe redacting logger, and versioning.
- Strict image input validation (magic-byte sniffing for PNG/JPEG/WebP, MIME mismatch check, size limits, SSRF/XSS/executable rejection).
- Pluggable OCR engine (`scanDocument`) with pre-extracted text support and confidence scoring.
- Date extraction, normalization, leap-year validation, ambiguity detection, and birth-date validation utilities.
- AI processing module with UTC age calculation, text classification, inconsistency detection, confidence evaluation, and strict separation of `estimated` vs `verified` results.
- Explicit prohibition of facial recognition and biometric age estimation.
- Verification engine with minimum-age checks, configurable brackets, expiration/re-verification policies, failed-attempt lockout, and manual review routing.
- Public API: `SkunkAge.initialize`, `scan`, `estimate`, `verify`, `getResult`, `reset`, and `createSkunkAgeInstance`.
- SkunkPlatform integration helpers (auth validation, permission checks, standardized response envelopes, feature restriction checks).
- Documentation suite and comprehensive `node:test` test suite.
