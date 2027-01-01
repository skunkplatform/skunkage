/**
 * Image input validation using magic-byte signatures, size limits, and MIME checks.
 * Prevents malicious uploads (SVG/XSS, HTML, scripts, executables, oversized buffers).
 */
import { ErrorCodes, SecurityError, ValidationError } from '../errors.js';
import { computeDigest } from '../utils.js';

const SIGNATURES = Object.freeze([
  {
    mime: 'image/png',
    ext: 'png',
    match: (buf) =>
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a,
  },
  {
    mime: 'image/jpeg',
    ext: 'jpg',
    match: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  {
    mime: 'image/webp',
    ext: 'webp',
    match: (buf) =>
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
]);

const SUSPICIOUS_PREFIXES = [
  Buffer.from('<!DOCTYPE', 'utf8'),
  Buffer.from('<html', 'utf8'),
  Buffer.from('<svg', 'utf8'),
  Buffer.from('<script', 'utf8'),
  Buffer.from('<?xml', 'utf8'),
  Buffer.from('<?php', 'utf8'),
  Buffer.from('#!/', 'utf8'),
  Buffer.from('MZ'), // PE executable
  Buffer.from([0x7f, 0x45, 0x4c, 0x46]), // ELF executable
];

/**
 * Detects MIME type strictly from binary magic bytes.
 * @param {Buffer} buffer
 * @returns {{ mime: string, ext: string } | null}
 */
export function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 3) return null;
  for (const sig of SIGNATURES) {
    if (sig.match(buffer)) {
      return { mime: sig.mime, ext: sig.ext };
    }
  }
  return null;
}

/**
 * Checks whether a buffer begins with a known script/HTML/SVG/executable signature.
 * @param {Buffer} buffer
 */
export function isSuspiciousPayload(buffer) {
  const head = buffer.subarray(0, Math.min(buffer.length, 64));
  const headLower = Buffer.from(head.toString('utf8').trimStart().toLowerCase(), 'utf8');

  for (const prefix of SUSPICIOUS_PREFIXES) {
    if (head.subarray(0, prefix.length).equals(prefix)) return true;
    const prefixLower = Buffer.from(prefix.toString('utf8').toLowerCase(), 'utf8');
    if (headLower.subarray(0, prefixLower.length).equals(prefixLower)) return true;
  }
  return false;
}

/**
 * Decodes a data URI or base64 image string into a Buffer + optional declared MIME.
 * @param {string} input
 */
function decodeStringImage(input) {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new ValidationError('Image string input must not be empty.', ErrorCodes.INVALID_INPUT);
  }

  // Explicitly reject remote URLs to prevent SSRF attacks
  if (/^https?:\/\//i.test(trimmed)) {
    throw new SecurityError(
      'Remote image URLs are not accepted directly; supply validated image bytes.',
      ErrorCodes.SECURITY_VIOLATION,
      { reason: 'ssrf_prevention' }
    );
  }

  const dataUriMatch = trimmed.match(/^data:([a-zA-Z0-9/+.-]+);base64,(.+)$/s);
  if (dataUriMatch) {
    const declaredMime = dataUriMatch[1].toLowerCase();
    const base64Body = dataUriMatch[2].replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/=]+$/.test(base64Body)) {
      throw new ValidationError('Malformed base64 image data.', ErrorCodes.INVALID_INPUT);
    }
    return { buffer: Buffer.from(base64Body, 'base64'), declaredMime };
  }

  // Reject raw file paths or markup strings
  if (trimmed.includes('..') || trimmed.includes('<svg') || trimmed.includes('<script')) {
    throw new SecurityError(
      'Potentially unsafe image string input rejected.',
      ErrorCodes.SECURITY_VIOLATION
    );
  }

  throw new ValidationError(
    'String image inputs must be a valid base64 data URI (e.g. data:image/png;base64,...).',
    ErrorCodes.UNSUPPORTED_FORMAT
  );
}

/**
 * Validates and normalizes an image input without persisting it to disk.
 * Supported inputs: Buffer, Uint8Array, ArrayBuffer, data URI string, or `{ data|buffer, mimeType }`.
 *
 * @param {Buffer|Uint8Array|ArrayBuffer|string|{ buffer?: Buffer, data?: Buffer|string, mimeType?: string }} input
 * @param {object} config
 * @returns {{ buffer: Buffer, mimeType: string, extension: string, sizeBytes: number, sha256: string }}
 */
export function validateImageInput(input, config) {
  let buffer;
  let declaredMime = null;

  if (Buffer.isBuffer(input)) {
    buffer = input;
  } else if (input instanceof Uint8Array) {
    buffer = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  } else if (input instanceof ArrayBuffer) {
    buffer = Buffer.from(input);
  } else if (typeof input === 'string') {
    const decoded = decodeStringImage(input);
    buffer = decoded.buffer;
    declaredMime = decoded.declaredMime;
  } else if (input && typeof input === 'object' && !Array.isArray(input)) {
    if (input.mimeType && typeof input.mimeType === 'string') {
      declaredMime = input.mimeType.toLowerCase().trim();
    }
    if (Buffer.isBuffer(input.buffer)) {
      buffer = input.buffer;
    } else if (input.data instanceof Uint8Array) {
      buffer = Buffer.from(input.data.buffer, input.data.byteOffset, input.data.byteLength);
    } else if (Buffer.isBuffer(input.data)) {
      buffer = input.data;
    } else if (typeof input.data === 'string') {
      const decoded = decodeStringImage(input.data);
      buffer = decoded.buffer;
      declaredMime = declaredMime ?? decoded.declaredMime;
    } else {
      throw new ValidationError('Image object must include a valid buffer or data property.');
    }
  } else {
    throw new ValidationError('Image input must be a Buffer, Uint8Array, ArrayBuffer, data URI, or image descriptor object.');
  }

  if (buffer.length === 0) {
    throw new ValidationError('Image payload is empty.', ErrorCodes.INVALID_INPUT);
  }

  if (buffer.length > config.maxFileSizeBytes) {
    throw new SecurityError(
      `Image exceeds maximum allowed size of ${config.maxFileSizeBytes} bytes.`,
      ErrorCodes.FILE_TOO_LARGE,
      { sizeBytes: buffer.length, maxFileSizeBytes: config.maxFileSizeBytes }
    );
  }

  if (isSuspiciousPayload(buffer)) {
    throw new SecurityError(
      'Image payload matched a disallowed executable, script, or markup signature.',
      ErrorCodes.SECURITY_VIOLATION,
      { reason: 'disallowed_signature' }
    );
  }

  const detected = detectImageFormat(buffer);
  if (!detected) {
    throw new ValidationError(
      'Unsupported or unrecognized image format. Supported formats are PNG, JPEG, and WebP.',
      ErrorCodes.UNSUPPORTED_FORMAT,
      { allowedMimeTypes: [...config.allowedMimeTypes] }
    );
  }

  if (!config.allowedMimeTypes.includes(detected.mime)) {
    throw new ValidationError(
      `Image format '${detected.mime}' is not allowed by current configuration.`,
      ErrorCodes.UNSUPPORTED_FORMAT,
      { detectedMime: detected.mime, allowedMimeTypes: [...config.allowedMimeTypes] }
    );
  }

  if (declaredMime && declaredMime !== detected.mime && !(declaredMime === 'image/jpg' && detected.mime === 'image/jpeg')) {
    throw new SecurityError(
      'Declared MIME type does not match actual image file signature.',
      ErrorCodes.SECURITY_VIOLATION,
      { declaredMime, detectedMime: detected.mime }
    );
  }

  return {
    buffer,
    mimeType: detected.mime,
    extension: detected.ext,
    sizeBytes: buffer.length,
    sha256: computeDigest(buffer),
  };
}
