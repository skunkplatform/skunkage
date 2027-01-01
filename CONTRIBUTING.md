# Contributing to `@skunkplatform/skunkage`

Thank you for contributing to SkunkAge!

## Guidelines

1. **Zero unnecessary dependencies:** Prefer Node.js built-in modules (`node:crypto`, `node:test`, `fetch`, etc.).
2. **Privacy & security first:** Never log raw document text, never persist identity documents, and never hardcode API keys or secrets.
3. **No biometrics:** Do not add facial recognition or biometric age estimation.
4. **Keep modules independent:** Keep OCR, AI processing, verification, and platform integration cleanly decoupled.
5. **Test everything:** Run `npm test` before submitting changes and include tests for new behavior and edge cases.
6. **Keep docs synchronized:** Update `API.md` and `CHANGELOG.md` whenever public interfaces change.
