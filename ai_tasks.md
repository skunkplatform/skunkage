# SkunkAge™ — AI Development Tasks

**Organization:** SkunkPlatform
**Project:** SkunkAge
**Package:** `@skunkplatform/skunkage`
**Project Year:** 2027
**Status:** Development

---

## 1. Project Overview

Build SkunkAge, an AI-powered age verification and estimation service developed by SkunkPlatform.

SkunkAge uses OCR, AI processing, validation algorithms, and secure APIs to process age-related information.

The project must be modular, secure, maintainable, and suitable for integration with other SkunkPlatform services.

## 2. AI Agent Instructions

You are the autonomous software development agent responsible for implementing SkunkAge.

Your responsibilities:

- Inspect the existing repository before making changes.
- Understand existing architecture and dependencies.
- Create a development plan.
- Implement tasks in logical order.
- Avoid unnecessary dependencies.
- Never invent API endpoints or undocumented functionality.
- Write production-quality code.
- Test implementations before marking tasks complete.
- Document all public APIs.
- Preserve existing working functionality.

Do not claim a feature is implemented unless it actually works.

## 3. Development Tasks

### Phase 1 — Project Foundation

- [ ] Inspect the existing project.
- [ ] Establish project architecture.
- [ ] Configure package metadata.
- [ ] Create the main entry point.
- [ ] Configure error handling.
- [ ] Implement configuration management.
- [ ] Create reusable utility functions.
- [ ] Establish versioning.

### Phase 2 — OCR Engine

- [ ] Implement image input processing.
- [ ] Implement OCR text extraction.
- [ ] Support document text recognition.
- [ ] Normalize extracted dates.
- [ ] Validate date formats.
- [ ] Detect invalid or incomplete information.
- [ ] Implement OCR confidence scoring.
- [ ] Handle unsupported image formats.

### Phase 3 — AI Processing

- [ ] Implement age calculation from verified birth dates.
- [ ] Implement AI-assisted text classification.
- [ ] Detect inconsistent extracted information.
- [ ] Implement confidence evaluation.
- [ ] Implement result classification.
- [ ] Separate estimated results from verified results.

Important:
AI must not automatically treat a facial appearance estimate as verified age. Do not introduce facial recognition or biometric identification.

### Phase 4 — Age Verification

- [ ] Implement birth-date validation.
- [ ] Implement minimum-age requirements.
- [ ] Implement configurable age thresholds.
- [ ] Implement verification result objects.
- [ ] Implement expiration and re-verification policies.
- [ ] Handle failed verification attempts.
- [ ] Implement manual review support.

### Phase 5 — Public API

Implement a modular API with the following proposed interface:

```js
SkunkAge.initialize(config);

SkunkAge.scan(image);

SkunkAge.estimate(input);

SkunkAge.verify(input, options);

SkunkAge.getResult();

SkunkAge.reset();
```

Requirements:

- Consistent return types.
- Async processing where necessary.
- Structured error objects.
- Input validation.
- No exposed private credentials.
- Documented parameters and return values.

These are proposed interfaces, not existing implemented APIs.

### Phase 6 — Security and Privacy

- [ ] Validate all incoming files.
- [ ] Restrict file sizes.
- [ ] Prevent malicious file uploads.
- [ ] Protect sensitive personal information.
- [ ] Avoid unnecessary storage of identity documents.
- [ ] Implement secure processing.
- [ ] Avoid logging document contents.
- [ ] Implement retention and deletion policies.
- [ ] Protect API credentials.
- [ ] Review applicable privacy regulations.

### Phase 7 — SkunkPlatform Integration

- [ ] Integrate with SkunkPlatform authentication where appropriate.
- [ ] Implement service configuration.
- [ ] Create integration-ready API responses.
- [ ] Implement permission checks.
- [ ] Support configurable age restrictions.
- [ ] Document integration procedures.

### Phase 8 — Geometry Dash API Compatibility

Keep this module completely separate from age verification.

- [ ] Research the Geometry Dash / Boomlings API.
- [ ] Review [https://boomlings.dev/](https://boomlings.dev/)
- [ ] Create an optional API adapter.
- [ ] Document supported API operations.
- [ ] Implement request validation.
- [ ] Handle API errors and rate limits.
- [ ] Do not invent undocumented endpoints.
- [ ] Do not expose authentication credentials.

Geometry Dash integration must never be used to determine or verify someone's age.

### Phase 9 — Documentation

Create:

- [ ] README.md
- [ ] API.md
- [ ] INSTALLATION.md
- [ ] SECURITY.md
- [ ] PRIVACY.md
- [ ] CHANGELOG.md
- [ ] CONTRIBUTING.md
- [ ] LICENSE

Document all public functions and their parameters.

### Phase 10 — Testing

- [ ] OCR tests.
- [ ] Date validation tests.
- [ ] Age calculation tests.
- [ ] Invalid input tests.
- [ ] API tests.
- [ ] Security tests.
- [ ] Error handling tests.
- [ ] Integration tests.
- [ ] Package installation tests.

## 4. Development Rules

1. Prefer existing project dependencies.
2. Avoid unnecessary external packages.
3. Keep modules independent.
4. Use clear function names.
5. Validate all user inputs.
6. Never hardcode API secrets.
7. Never expose sensitive personal data.
8. Keep documentation synchronized with implementation.
9. Do not delete existing project functionality without authorization.
10. Do not mark incomplete tasks as completed.

## 5. Completion Requirements

SkunkAge is considered ready for release when:

- OCR functionality works.
- Date validation works.
- Age calculations are accurate.
- Verification results are distinguishable from estimates.
- API functions are documented.
- Security tests pass.
- Privacy safeguards are implemented.
- Package installation succeeds.
- All critical tests pass.

## 6. Final AI Report

When development is complete, generate a report containing:

- Implemented features.
- Modified files.
- Created files.
- Dependencies.
- API documentation.
- Test results.
- Known limitations.
- Remaining tasks.
- Release readiness.

**Final instruction:** Work incrementally, prioritize correctness and security, and verify every implementation before reporting completion.

---

© 2027 SkunkPlatform — SkunkAge™
