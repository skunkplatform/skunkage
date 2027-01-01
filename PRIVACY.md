# Privacy Policy — SkunkAge™

SkunkAge is engineered with **privacy by design** to minimize collection, processing, and retention of personal information.

## Core Privacy Commitments

1. **No Identity Document Storage**
   - Raw image buffers and raw OCR text are never written to disk or persisted inside `SkunkAge` state.
   - `retentionPolicy.storeDocuments` and `retentionPolicy.storeRawOcrText` are locked to `false`.
   - Only SHA-256 digests (`documentDigest`) are retained for optional audit correlation.

2. **No Logging of Document Contents**
   - The built-in logger defaults to `'silent'`.
   - Even when enabled, `redactSensitiveText()` strips dates, email addresses, document IDs, and credential-like tokens before output.

3. **Retention & Deletion**
   - Verification results include an explicit `expiresAt` timestamp (`verificationTtlSeconds`, default 24 hours).
   - Calling `SkunkAge.reset()` immediately clears the stored result and attempt counters from memory.

4. **Regulatory Alignment Notes**
   - Designed to support data-minimization and purpose-limitation principles found in frameworks such as GDPR, CCPA/CPRA, and COPPA. Deployers remain responsible for obtaining lawful consent, jurisdiction-specific notices, and completing formal compliance reviews for their own applications.

5. **Non-Biometric Processing**
   - SkunkAge does not collect, derive, or process facial geometry or biometric identifiers.
