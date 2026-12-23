import { base64ToBytes, Base64Error } from '../crypto/base64';
import {
  FORMAT,
  ID_PATTERN,
  IV_BYTES,
  MAX_BASE64_CIPHERTEXT_CHARS,
  MAX_FILE_BYTES,
  MAX_ITERATIONS,
  MIN_ITERATIONS,
  SALT_BYTES,
  TAG_BYTES,
  VERSION,
} from './constants';
import type { SealedLetter } from './types';

export type LetterFileErrorCode =
  | 'NOT_LETTER'
  | 'NEWER_VERSION'
  | 'UNSUPPORTED_VERSION'
  | 'INVALID_FIELD'
  | 'INVALID_BASE64'
  | 'TOO_LARGE'
  | 'INVALID_JSON'
  | 'NOT_BUNDLE'
  | 'BUNDLE_TOO_LARGE';

export class LetterFileError extends Error {
  readonly code: LetterFileErrorCode;

  constructor(code: LetterFileErrorCode, message: string) {
    super(message);
    this.name = 'LetterFileError';
    this.code = code;
  }
}

const CORRUPT_MESSAGE = '편지 파일이 손상됐어요.';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < 20 || value.length > 40) return false;
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
      value,
    )
  ) {
    return false;
  }
  return Number.isFinite(Date.parse(value));
}

function decodeExactBase64(
  value: unknown,
  expectedLength: number,
  field: string,
): string {
  if (typeof value !== 'string') {
    throw new LetterFileError('INVALID_FIELD', CORRUPT_MESSAGE);
  }
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(value);
  } catch (error) {
    if (error instanceof Base64Error) {
      throw new LetterFileError('INVALID_BASE64', `${CORRUPT_MESSAGE} (${field})`);
    }
    throw error;
  }
  if (bytes.length !== expectedLength) {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (${field})`);
  }
  return value;
}

function decodeCiphertext(value: unknown): string {
  if (typeof value !== 'string') {
    throw new LetterFileError('INVALID_FIELD', CORRUPT_MESSAGE);
  }
  if (value.length > MAX_BASE64_CIPHERTEXT_CHARS) {
    throw new LetterFileError(
      'TOO_LARGE',
      '파일이 너무 커요. 1MB 이하의 .fletter 파일만 가져올 수 있어요.',
    );
  }
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(value);
  } catch (error) {
    if (error instanceof Base64Error) {
      throw new LetterFileError('INVALID_BASE64', `${CORRUPT_MESSAGE} (ciphertext)`);
    }
    throw error;
  }
  if (bytes.length < TAG_BYTES) {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (ciphertext)`);
  }
  return value;
}

export function validateLetterFile(raw: unknown): SealedLetter {
  if (!isPlainObject(raw) || raw.format !== FORMAT) {
    throw new LetterFileError(
      'NOT_LETTER',
      '편지 파일이 아니에요. .fletter 파일을 골라 주세요.',
    );
  }

  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version)) {
    throw new LetterFileError('INVALID_FIELD', CORRUPT_MESSAGE);
  }
  if (raw.version !== VERSION) {
    if (raw.version > VERSION) {
      throw new LetterFileError(
        'NEWER_VERSION',
        '이 앱보다 새 버전에서 만든 파일이에요.',
      );
    }
    throw new LetterFileError(
      'UNSUPPORTED_VERSION',
      '지원하지 않는 파일 버전이에요.',
    );
  }

  if (typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id)) {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (id)`);
  }
  if (!isIsoDate(raw.createdAt) || !isIsoDate(raw.openAt)) {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (date)`);
  }
  if (!(Date.parse(raw.openAt) > Date.parse(raw.createdAt))) {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (openAt)`);
  }

  if (!isPlainObject(raw.kdf) || !isPlainObject(raw.cipher)) {
    throw new LetterFileError('INVALID_FIELD', CORRUPT_MESSAGE);
  }

  const kdf = raw.kdf;
  if (kdf.name !== 'PBKDF2' || kdf.hash !== 'SHA-256') {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (kdf)`);
  }
  if (
    typeof kdf.iterations !== 'number' ||
    !Number.isInteger(kdf.iterations) ||
    kdf.iterations < MIN_ITERATIONS ||
    kdf.iterations > MAX_ITERATIONS
  ) {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (iterations)`);
  }
  const salt = decodeExactBase64(kdf.salt, SALT_BYTES, 'salt');

  const cipher = raw.cipher;
  if (cipher.name !== 'AES-GCM') {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (cipher)`);
  }
  const iv = decodeExactBase64(cipher.iv, IV_BYTES, 'iv');
  const ciphertext = decodeCiphertext(raw.ciphertext);

  return {
    format: FORMAT,
    version: VERSION,
    id: raw.id,
    createdAt: raw.createdAt,
    openAt: raw.openAt,
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: kdf.iterations,
      salt,
    },
    cipher: {
      name: 'AES-GCM',
      iv,
    },
    ciphertext,
  };
}

export function parseLetterFileText(text: string): SealedLetter {
  if (typeof text !== 'string') {
    throw new LetterFileError('INVALID_JSON', CORRUPT_MESSAGE);
  }
  const bytes = new TextEncoder().encode(text);
  if (bytes.byteLength > MAX_FILE_BYTES) {
    throw new LetterFileError(
      'TOO_LARGE',
      '파일이 너무 커요. 1MB 이하의 .fletter 파일만 가져올 수 있어요.',
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new LetterFileError(
      'INVALID_JSON',
      '편지 파일을 읽을 수 없어요. 파일이 손상됐을 수 있어요.',
    );
  }
  return validateLetterFile(parsed);
}

export function serializeLetterFile(sealed: SealedLetter): string {
  return JSON.stringify(validateLetterFile(sealed), null, 2);
}
