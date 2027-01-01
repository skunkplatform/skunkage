import test from 'node:test';
import assert from 'node:assert/strict';
import SkunkAge, {
  createSkunkAgeInstance,
  buildPlatformResponse,
  evaluateServiceRestriction,
  toStructuredError,
  ValidationError,
} from '../src/index.js';
import { redactSensitiveText, stripCredentials } from '../src/utils.js';
import { AuthorizationError, ErrorCodes } from '../src/errors.js';

test('SkunkAge public API lifecycle works end-to-end', async () => {
  const init = SkunkAge.initialize({
    minimumAge: 18,
    minOcrConfidence: 0.7,
    locale: 'en-GB',
  });
  assert.equal(init.initialized, true);

  const scan = await SkunkAge.scan({
    text: 'NATIONAL ID\nDOB: 15/03/2000\nIssued: 01/01/2022\nExpiry: 01/01/2032',
    confidence: 0.95,
  });
  assert.equal(scan.operation, 'scan');
  assert.equal(scan.isVerified, false);
  assert.equal(scan.birthDate.iso, '2000-03-15');

  const verified = await SkunkAge.verify(scan, {
    referenceDate: new Date('2027-01-01T00:00:00Z'),
  });
  assert.equal(verified.status, 'verified');
  assert.equal(verified.isVerified, true);
  assert.equal(verified.age, 26);

  const stored = SkunkAge.getResult(new Date('2027-01-01T01:00:00Z'));
  assert.equal(stored.verificationId, verified.verificationId);
  assert.equal(stored.expired, false);

  const expiredView = SkunkAge.getResult(new Date('2027-01-05T00:00:00Z'));
  assert.equal(expiredView.expired, true);
  assert.equal(expiredView.needsReverification, true);

  SkunkAge.reset({ resetConfig: true });
  assert.equal(SkunkAge.getResult(), null);
});

test('SkunkPlatform auth, permissions, response envelopes, and feature restrictions work', async () => {
  const instance = createSkunkAgeInstance({
    minimumAge: 13,
    platform: {
      authValidator: async (ctx) => ({
        authenticated: ctx.token === 'valid-token',
        subject: 'user_123',
        permissions: ctx.permissions ?? ['skunkage:verify'],
      }),
    },
  });

  await assert.rejects(
    () => instance.verify('2000-01-01', { context: { token: 'bad-token' } }),
    (err) => err instanceof AuthorizationError && err.code === ErrorCodes.AUTH_ERROR
  );

  await assert.rejects(
    () => instance.estimate('I am 20', { context: { token: 'valid-token', permissions: ['skunkage:verify'] } }),
    (err) => err instanceof AuthorizationError && err.code === ErrorCodes.PERMISSION_DENIED
  );

  const res = await instance.verify('2005-01-01', {
    referenceDate: new Date('2027-01-01T00:00:00Z'),
    context: { token: 'valid-token', permissions: ['skunkage:verify'] },
  });
  const env = buildPlatformResponse('verify', res);
  assert.equal(env.service, 'skunkage');
  assert.equal(env.ok, true);

  const policy = { chat: 13, store: 18, lounge: 25 };
  assert.equal(evaluateServiceRestriction(res, policy, 'store').allowed, true);
  assert.equal(evaluateServiceRestriction(res, policy, 'lounge').allowed, false);
});

test('Privacy utilities redact dates, emails, doc IDs, and credentials', () => {
  const redacted = redactSensitiveText(
    'DOB 1999-05-20 email user@example.com id AB1234567 api_key=supersecret123'
  );
  assert.equal(redacted.includes('1999-05-20'), false);
  assert.equal(redacted.includes('user@example.com'), false);
  assert.equal(redacted.includes('AB1234567'), false);
  assert.equal(redacted.includes('supersecret123'), false);

  const safe = stripCredentials({ name: 'test', apiKey: 'secret', token: 'tok', password: 'pw' });
  assert.deepEqual(safe, { name: 'test' });

  const errObj = toStructuredError(new ValidationError('bad input'));
  assert.equal(errObj.error, true);
  assert.equal(errObj.code, ErrorCodes.INVALID_INPUT);
});
