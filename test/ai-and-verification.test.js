import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveConfig } from '../src/config.js';
import { calculateAge, classifyText, detectInconsistencies, estimateAge } from '../src/ai/index.js';
import { verifyAge, isVerificationExpired } from '../src/verification/index.js';
import { ConfigurationError, ErrorCodes, SecurityError } from '../src/errors.js';

const REF_DATE = new Date('2027-01-01T12:00:00Z');

test('calculateAge handles before, on, and after birthday accurately', () => {
  assert.equal(calculateAge('2009-01-01', REF_DATE).years, 18);
  assert.equal(calculateAge('2009-01-02', REF_DATE).years, 17);
  assert.equal(calculateAge('2008-12-31', REF_DATE).years, 18);
  assert.equal(calculateAge('2000-02-29', new Date('2027-02-28T00:00:00Z')).years, 26);
  assert.equal(calculateAge('2000-02-29', new Date('2027-03-01T00:00:00Z')).years, 27);
});

test('classifyText identifies document categories without exposing text', () => {
  const passport = classifyText('PASSPORT\nDOB: 1995-04-10\nExpiry: 2030-04-10');
  assert.equal(passport.category, 'passport_document');
  assert.equal(passport.hasBirthDateLabel, true);
  assert.equal(passport.hasExpiryLabel, true);

  const self = classifyText('I am 19 years old');
  assert.equal(self.category, 'self_declared_statement');
});

test('detectInconsistencies flags mismatched dates and expired documents', () => {
  const mismatch = detectInconsistencies({
    extractedBirthDate: '2000-05-14',
    declaredBirthDate: '1999-05-14',
    declaredAge: 30,
    issueDate: '2020-01-01',
    expiryDate: '2025-01-01',
    referenceDate: REF_DATE,
  });
  assert.equal(mismatch.consistent, false);
  assert.ok(mismatch.inconsistencies.length >= 3);
});

test('estimateAge always returns unverified estimated results and blocks biometrics', () => {
  const cfg = resolveConfig({ minimumAge: 18 });
  const est = estimateAge('I am 22 years old', cfg, REF_DATE);
  assert.equal(est.resultType, 'estimated');
  assert.equal(est.isVerified, false);
  assert.equal(est.estimatedAge, 22);
  assert.equal(est.ageBracket, 'adult');

  assert.throws(
    () => estimateAge({ type: 'facial_appearance', facialEstimate: 25 }, cfg, REF_DATE),
    (err) => err instanceof SecurityError && err.code === ErrorCodes.BIOMETRIC_PROHIBITED
  );
  assert.throws(
    () => resolveConfig({ allowBiometricEstimation: true }),
    (err) => err instanceof ConfigurationError
  );
});

test('verifyAge enforces minimum age, rejects estimates, routes manual review, handles lockout & expiry', () => {
  const cfg = resolveConfig({
    minimumAge: 18,
    minOcrConfidence: 0.75,
    manualReviewConfidenceFloor: 0.5,
    maxFailedAttempts: 3,
    verificationTtlSeconds: 60,
  });

  // Verified adult
  const ok = verifyAge('2000-01-01', cfg, { referenceDate: REF_DATE });
  assert.equal(ok.status, 'verified');
  assert.equal(ok.isVerified, true);
  assert.equal(ok.resultType, 'verified');
  assert.equal(ok.age, 27);
  assert.equal(isVerificationExpired(ok, new Date(REF_DATE.getTime() + 30_000)), false);
  assert.equal(isVerificationExpired(ok, new Date(REF_DATE.getTime() + 61_000)), true);

  // Underage
  const under = verifyAge('2015-05-05', cfg, { referenceDate: REF_DATE });
  assert.equal(under.status, 'underage');
  assert.equal(under.isVerified, false);

  // Cannot pass an estimate to verify()
  const est = estimateAge({ declaredAge: 25 }, cfg, REF_DATE);
  assert.throws(
    () => verifyAge(est, cfg, { referenceDate: REF_DATE }),
    (err) => err instanceof SecurityError && err.code === ErrorCodes.BIOMETRIC_PROHIBITED
  );

  // Borderline confidence triggers manual review
  const review = verifyAge({ birthDate: '2000-01-01', ocrConfidence: 0.6 }, cfg, { referenceDate: REF_DATE });
  assert.equal(review.status, 'manual_review_required');
  assert.equal(review.manualReview.required, true);

  // Manual review override approves
  const approved = verifyAge(
    { birthDate: '2000-01-01', ocrConfidence: 0.6 },
    cfg,
    { referenceDate: REF_DATE, manualReviewOverride: 'approve' }
  );
  assert.equal(approved.status, 'verified');
  assert.equal(approved.isVerified, true);
  assert.equal(approved.manualReview.status, 'approved');

  // Lockout after maxFailedAttempts
  const locked = verifyAge('2000-01-01', cfg, { referenceDate: REF_DATE, failedAttempts: 3 });
  assert.equal(locked.status, 'locked_out');
  assert.equal(locked.attempts.locked, true);
});
