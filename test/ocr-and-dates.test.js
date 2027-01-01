import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveConfig } from '../src/config.js';
import {
  validateImageInput,
  normalizeDate,
  validateBirthDate,
  extractDatesFromText,
  scanDocument,
} from '../src/ocr/index.js';
import { ErrorCodes, OcrError, SecurityError, ValidationError } from '../src/errors.js';

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_HEADER = Buffer.from('RIFF\x00\x00\x00\x00WEBP\x00\x00', 'binary');

test('validateImageInput accepts valid PNG, JPEG, WebP buffers and data URI', () => {
  const cfg = resolveConfig({});
  assert.equal(validateImageInput(PNG_HEADER, cfg).mimeType, 'image/png');
  assert.equal(validateImageInput(JPEG_HEADER, cfg).mimeType, 'image/jpeg');
  assert.equal(validateImageInput(WEBP_HEADER, cfg).mimeType, 'image/webp');

  const dataUri = `data:image/png;base64,${PNG_HEADER.toString('base64')}`;
  const res = validateImageInput(dataUri, cfg);
  assert.equal(res.mimeType, 'image/png');
  assert.equal(res.sha256.length, 64);
});

test('validateImageInput rejects SVG, scripts, executables, SSRF URLs, MIME mismatch, and oversized files', () => {
  const cfg = resolveConfig({ maxFileSizeBytes: 64 });

  assert.throws(
    () => validateImageInput(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), cfg),
    (err) => err instanceof SecurityError && err.code === ErrorCodes.SECURITY_VIOLATION
  );
  assert.throws(
    () => validateImageInput(Buffer.from('MZ\x90\x00\x03\x00'), cfg),
    (err) => err instanceof SecurityError
  );
  assert.throws(
    () => validateImageInput('https://example.com/id.png', cfg),
    (err) => err instanceof SecurityError && err.code === ErrorCodes.SECURITY_VIOLATION
  );
  assert.throws(
    () => validateImageInput({ buffer: PNG_HEADER, mimeType: 'image/jpeg' }, cfg),
    (err) => err instanceof SecurityError && err.code === ErrorCodes.SECURITY_VIOLATION
  );
  assert.throws(
    () => validateImageInput(Buffer.concat([PNG_HEADER, Buffer.alloc(100)]), cfg),
    (err) => err instanceof SecurityError && err.code === ErrorCodes.FILE_TOO_LARGE
  );
  assert.throws(
    () => validateImageInput(Buffer.from('not an image at all'), cfg),
    (err) => err instanceof ValidationError && err.code === ErrorCodes.UNSUPPORTED_FORMAT
  );
  assert.throws(
    () => validateImageInput(Buffer.alloc(0), cfg),
    (err) => err instanceof ValidationError && err.code === ErrorCodes.INVALID_INPUT
  );
});

test('normalizeDate validates formats, leap years, and flags ambiguity', () => {
  assert.equal(normalizeDate('2000-02-29').valid, true);
  assert.equal(normalizeDate('2000-02-29').iso, '2000-02-29');
  assert.equal(normalizeDate('1900-02-29').valid, false);
  assert.equal(normalizeDate('2023-02-29').valid, false);
  assert.equal(normalizeDate('14/05/2000', { dayFirst: true }).iso, '2000-05-14');
  assert.equal(normalizeDate('05/14/2000', { dayFirst: false }).iso, '2000-05-14');
  assert.equal(normalizeDate('04/07/2000', { dayFirst: true }).ambiguous, true);
  assert.equal(normalizeDate('14 Jan 2000').iso, '2000-01-14');
  assert.equal(normalizeDate('Jan 14, 2000').iso, '2000-01-14');
  assert.equal(normalizeDate('invalid-date').valid, false);
});

test('validateBirthDate rejects future and implausibly old dates', () => {
  const ref = new Date('2027-01-01T00:00:00Z');
  assert.equal(validateBirthDate('2028-01-01', { referenceDate: ref }).valid, false);
  assert.equal(validateBirthDate('1860-01-01', { referenceDate: ref, maxAgeYears: 130 }).valid, false);
  assert.equal(validateBirthDate('2005-06-15', { referenceDate: ref }).valid, true);
});

test('extractDatesFromText extracts labeled birth, issue, and expiry dates', () => {
  const text = 'PASSPORT\nDOB: 14/05/2000\nIssued: 01/06/2021\nExpiry: 01/06/2031';
  const found = extractDatesFromText(text, { dayFirst: true });
  assert.ok(found.some((c) => c.label === 'birth_date' && c.normalized.iso === '2000-05-14'));
  assert.ok(found.some((c) => c.label === 'issue_date' && c.normalized.iso === '2021-06-01'));
  assert.ok(found.some((c) => c.label === 'expiry_date' && c.normalized.iso === '2031-06-01'));
});

test('scanDocument requires ocrProvider for binary images and never returns raw text', async () => {
  const cfgNoProvider = resolveConfig({});
  await assert.rejects(
    () => scanDocument(PNG_HEADER, cfgNoProvider),
    (err) => err instanceof OcrError && err.code === ErrorCodes.OCR_PROVIDER_MISSING
  );

  const cfgWithProvider = resolveConfig({
    locale: 'en-GB',
    ocrProvider: async (_buf, meta) => {
      assert.equal(meta.mimeType, 'image/png');
      return {
        text: 'ID CARD\nDate of Birth: 20/08/1998\nExpiry: 20/08/2030',
        confidence: 0.94,
      };
    },
  });

  const result = await scanDocument(PNG_HEADER, cfgWithProvider);
  assert.equal(result.birthDate.iso, '1998-08-20');
  assert.equal(result.documentDates.expiryDate, '2030-08-20');
  assert.equal(result.meetsConfidenceThreshold, true);
  assert.equal('rawText' in result, false);
  assert.equal('text' in result, false);
});
