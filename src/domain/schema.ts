import { base64ToBytes, Base64Error } from '../crypto/base64';
import {
  DATA_KEY_BYTES,
  FORMAT,
  ID_PATTERN,
  IV_BYTES,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  MAX_BASE64_CIPHERTEXT_CHARS,
  MAX_FILE_BYTES,
  MAX_ITERATIONS,
  MAX_V2_FILE_BYTES,
  MIN_ITERATIONS,
  SALT_BYTES,
  TAG_BYTES,
  VERSION,
  VERSION_V2,
} from './constants';
import type {
  EncryptedAttachment,
  KeyWrap,
  SealedLetter,
  SealedLetterV1,
  SealedLetterV2,
} from './types';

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
const ATTACHMENT_ID_PATTERN = /^at_[A-Za-z0-9-]{8,64}$/;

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

function decodeBase64Field(
  value: unknown,
  minBytes: number,
  maxBytes: number,
  field: string,
  code: LetterFileErrorCode = 'INVALID_FIELD',
): string {
  if (typeof value !== 'string') {
    throw new LetterFileError(code, `${CORRUPT_MESSAGE} (${field})`);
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
  if (bytes.length < minBytes || bytes.length > maxBytes) {
    throw new LetterFileError(code, `${CORRUPT_MESSAGE} (${field})`);
  }
  return value;
}

function decodeExactBase64(
  value: unknown,
  expectedLength: number,
  field: string,
): string {
  return decodeBase64Field(value, expectedLength, expectedLength, field);
}

function validateCommonHeader(raw: Record<string, unknown>): {
  id: string;
  createdAt: string;
  openAt: string;
} {
  if (typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id)) {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (id)`);
  }
  if (!isIsoDate(raw.createdAt) || !isIsoDate(raw.openAt)) {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (date)`);
  }
  if (!(Date.parse(raw.openAt) > Date.parse(raw.createdAt))) {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (openAt)`);
  }
  return { id: raw.id, createdAt: raw.createdAt, openAt: raw.openAt };
}

function validateV1Fields(raw: Record<string, unknown>): SealedLetterV1 {
  const header = validateCommonHeader(raw);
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
  if (typeof raw.ciphertext !== 'string') {
    throw new LetterFileError('INVALID_FIELD', CORRUPT_MESSAGE);
  }
  if (raw.ciphertext.length > MAX_BASE64_CIPHERTEXT_CHARS) {
    throw new LetterFileError(
      'TOO_LARGE',
      '파일이 너무 커요. 1MB 이하의 .fletter 파일만 가져올 수 있어요.',
    );
  }
  const ciphertext = decodeBase64Field(
    raw.ciphertext,
    TAG_BYTES,
    MAX_FILE_BYTES,
    'ciphertext',
  );

  return {
    format: FORMAT,
    version: VERSION,
    ...header,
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

function validateKeyWrap(value: unknown, label: string): KeyWrap {
  if (!isPlainObject(value) || !isPlainObject(value.kdf) || !isPlainObject(value.cipher)) {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (${label})`);
  }
  const kdf = value.kdf;
  if (kdf.name !== 'PBKDF2' || kdf.hash !== 'SHA-256') {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (${label}.kdf)`);
  }
  if (
    typeof kdf.iterations !== 'number' ||
    !Number.isInteger(kdf.iterations) ||
    kdf.iterations < MIN_ITERATIONS ||
    kdf.iterations > MAX_ITERATIONS
  ) {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (${label}.iterations)`);
  }
  const salt = decodeExactBase64(kdf.salt, SALT_BYTES, `${label}.salt`);

  const cipher = value.cipher;
  if (cipher.name !== 'AES-GCM') {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (${label}.cipher)`);
  }
  const iv = decodeExactBase64(cipher.iv, IV_BYTES, `${label}.iv`);
  const wrappedKey = decodeExactBase64(
    value.wrappedKey,
    DATA_KEY_BYTES + TAG_BYTES,
    `${label}.wrappedKey`,
  );

  return {
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: kdf.iterations,
      salt,
    },
    cipher: { name: 'AES-GCM', iv },
    wrappedKey,
  };
}

function validateV2Fields(raw: Record<string, unknown>): SealedLetterV2 {
  const header = validateCommonHeader(raw);
  if (!isPlainObject(raw.keyWraps) || !isPlainObject(raw.payload)) {
    throw new LetterFileError('INVALID_FIELD', CORRUPT_MESSAGE);
  }
  const wraps = raw.keyWraps;
  const password = validateKeyWrap(wraps.password, 'password');
  const recovery =
    wraps.recovery === undefined ? undefined : validateKeyWrap(wraps.recovery, 'recovery');
  const guardian =
    wraps.guardian === undefined ? undefined : validateKeyWrap(wraps.guardian, 'guardian');

  const payload = raw.payload;
  if (!isPlainObject(payload.cipher)) {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (payload.cipher)`);
  }
  if (payload.cipher.name !== 'AES-GCM') {
    throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (payload.cipher)`);
  }
  const payloadIv = decodeExactBase64(payload.cipher.iv, IV_BYTES, 'payload.iv');
  const payloadCiphertext = decodeBase64Field(
    payload.ciphertext,
    TAG_BYTES,
    MAX_V2_FILE_BYTES,
    'payload.ciphertext',
  );

  let attachments: EncryptedAttachment[] | undefined;
  if (raw.attachments !== undefined) {
    if (!Array.isArray(raw.attachments) || raw.attachments.length > MAX_ATTACHMENTS) {
      throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (attachments)`);
    }
    const ids = new Set<string>();
    attachments = raw.attachments.map((item) => {
      if (!isPlainObject(item)) {
        throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (attachment)`);
      }
      if (typeof item.id !== 'string' || !ATTACHMENT_ID_PATTERN.test(item.id)) {
        throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (attachment.id)`);
      }
      if (ids.has(item.id)) {
        throw new LetterFileError('INVALID_FIELD', `${CORRUPT_MESSAGE} (attachment.id)`);
      }
      ids.add(item.id);
      const iv = decodeExactBase64(item.iv, IV_BYTES, 'attachment.iv');
      const ciphertext = decodeBase64Field(
        item.ciphertext,
        TAG_BYTES,
        MAX_ATTACHMENT_BYTES + TAG_BYTES,
        'attachment.ciphertext',
      );
      return { id: item.id, iv, ciphertext };
    });
  }

  const result: SealedLetterV2 = {
    format: FORMAT,
    version: VERSION_V2,
    ...header,
    keyWraps: {
      password,
      ...(recovery ? { recovery } : {}),
      ...(guardian ? { guardian } : {}),
    },
    payload: {
      cipher: { name: 'AES-GCM', iv: payloadIv },
      ciphertext: payloadCiphertext,
    },
  };
  if (attachments) result.attachments = attachments;
  return result;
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
  if (raw.version !== VERSION && raw.version !== VERSION_V2) {
    if (raw.version > VERSION_V2) {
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

  return raw.version === VERSION
    ? validateV1Fields(raw)
    : validateV2Fields(raw);
}

export function parseLetterFileText(text: string): SealedLetter {
  if (typeof text !== 'string') {
    throw new LetterFileError('INVALID_JSON', CORRUPT_MESSAGE);
  }
  const bytes = new TextEncoder().encode(text);
  if (bytes.byteLength > MAX_V2_FILE_BYTES) {
    throw new LetterFileError(
      'TOO_LARGE',
      '파일이 너무 커요. 8MB 이하의 .fletter 파일만 가져올 수 있어요.',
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
  const sealed = validateLetterFile(parsed);
  if (sealed.version === VERSION && bytes.byteLength > MAX_FILE_BYTES) {
    throw new LetterFileError(
      'TOO_LARGE',
      '파일이 너무 커요. 1MB 이하의 .fletter 파일만 가져올 수 있어요.',
    );
  }
  return sealed;
}

export function serializeLetterFile(sealed: SealedLetter): string {
  return JSON.stringify(validateLetterFile(sealed), null, 2);
}
