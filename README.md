# SkunkAge™

**Package:** `@skunkplatform/skunkage`  
**Organization:** SkunkPlatform  
**Version:** `1.0.0` (API version `2027-01-01`)

SkunkAge is a modular, privacy-first age verification and estimation library built with zero runtime dependencies for Node.js (`>= 18.0.0`).

## Key Features

- **Strict Image Validation:** Magic-byte format verification (PNG, JPEG, WebP), MIME mismatch rejection, size enforcement, SSRF URL blocking, and executable/SVG/script payload rejection.
- **Pluggable OCR Engine:** Accepts any custom `ocrProvider(buffer, metadata)` function (e.g., Tesseract.js, cloud OCR APIs, or internal SkunkPlatform microservices) as well as pre-extracted `{ text, confidence }` payloads.
- **Date Normalization & Validation:** Extracts labeled/unlabeled dates (`YYYY-MM-DD`, `DD/MM/YYYY`, `MM/DD/YYYY`, `DD MMM YYYY`, `MMM DD, YYYY`), checks leap years and calendar bounds, detects ambiguity, and rejects future or implausible birth dates.
- **AI Processing & Inconsistency Detection:** Accurate UTC age calculation, text categorization, conflict detection across birth/issue/expiry dates, and confidence scoring. **Strictly prohibits facial recognition and biometric estimation.**
- **Separation of Estimates vs. Verifications:** Every estimate is flagged `resultType: 'estimated'` and `isVerified: false`; estimates can never be passed into `verify()` as verified identity evidence.
- **Verification Policies:** Minimum-age enforcement, configurable age brackets, expiration & re-verification flags, failed-attempt lockouts, and manual review routing.
- **SkunkPlatform Integration:** Env-backed API key validation, custom auth/permission hooks, standardized response envelopes, and feature-level age restriction checks.

## Quick Start

```js
import SkunkAge from '@skunkplatform/skunkage';

SkunkAge.initialize({
  minimumAge: 18,
  minOcrConfidence: 0.7,
  locale: 'en-GB',
});

// Scan pre-extracted OCR text (or configure ocrProvider for raw image buffers)
const scan = await SkunkAge.scan({
  text: 'IDENTITY CARD\nDOB: 14/05/2000\nIssued: 01/06/2021\nExpiry: 01/06/2031',
  confidence: 0.94,
});

// Verify age from the scan result
const verification = await SkunkAge.verify(scan, { minimumAge: 18 });
console.log(verification.status, verification.isVerified, verification.age);
// -> 'verified', true, 26

// Non-biometric estimation (always unverified)
const estimate = await SkunkAge.estimate('I am 20 years old');
console.log(estimate.resultType, estimate.isVerified);
// -> 'estimated', false
```

## Documentation

- [API Reference](./API.md)
- [Installation Guide](./INSTALLATION.md)
- [Security Policy](./SECURITY.md)
- [Privacy Policy](./PRIVACY.md)
- [Changelog](./CHANGELOG.md)
- [Contributing Guide](./CONTRIBUTING.md)
- [License](./LICENSE)

---

© 2027 SkunkPlatform — SkunkAge™
