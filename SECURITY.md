# Security Policy — SkunkAge™

## Supported Versions

| Version | Supported |
| ------- | --------- |
| 1.0.x   | Yes       |

## Built-in Security Safeguards

1. **Image Validation & Upload Safety**
   - Binary magic-byte signature verification for PNG, JPEG, and WebP.
   - Rejects mismatched declared MIME types.
   - Blocks executables (PE/ELF), scripts, HTML, XML, and SVG payloads.
   - Enforces configurable `maxFileSizeBytes` (default 5 MiB, hard cap 25 MiB).
   - Rejects remote `http://` / `https://` URLs directly to prevent SSRF attacks.

2. **Credential Protection**
   - No API keys or secrets are hardcoded anywhere in the codebase.
   - Platform API key comparison uses `crypto.timingSafeEqual`.
   - `sanitizeConfigForDisplay()` and `stripCredentials()` redact sensitive keys.

3. **No Biometric / Facial Recognition**
   - Facial appearance and biometric estimation are prohibited at both configuration (`allowBiometricEstimation: true` rejected) and runtime (`SKUNKAGE_BIOMETRIC_PROHIBITED`).

4. **Rate Limiting & Lockout**
   - Failed verification attempts are tracked and locked out after `maxFailedAttempts` (default `5`).

5. **Safe Error Handling**
   - Structured `SkunkAgeError` objects never expose stack traces or raw document contents in serialized JSON responses.

## Reporting a Vulnerability

Please report security issues privately to the SkunkPlatform security team rather than opening a public issue.
