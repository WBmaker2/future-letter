import { base64ToBytes, bytesToBase64 } from './base64';
import { CryptoUnavailableError, DecryptError } from './errors';
import {
  FORMAT,
  IV_BYTES,
  SALT_BYTES,
  SEAL_ITERATIONS,
  VERSION,
} from '../domain/constants';
import { normalizePassword, validatePasswordValue } from '../domain/password';
import { parseLetterPayload, PayloadValidationError } from '../domain/letter';
import { LetterFileError, validateLetterFile } from '../domain/schema';
import type { LetterPayload, SealedLetter } from '../domain/types';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function getCrypto(): Crypto {
  const cryptoApi = globalThis.crypto;
  if (
    !cryptoApi ||
    typeof cryptoApi.getRandomValues !== 'function' ||
    !cryptoApi.subtle
  ) {
    throw new CryptoUnavailableError();
  }
  return cryptoApi;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

function createLetterId(cryptoApi: Crypto): string {
  if (typeof cryptoApi.randomUUID === 'function') {
    return `fl_${cryptoApi.randomUUID()}`;
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `fl_${hex}`;
}

/**
 * 비밀번호에서 AES-GCM 키를 유도한다. openLetter는 파일에 적힌 iterations를 그대로 쓴다.
 * 테스트에서 낮은 iterations fixture를 만들 때도 이 함수를 사용한다.
 */
export async function deriveAesKey(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const cryptoApi = getCrypto();
  const passwordBytes = encoder.encode(normalizePassword(password));
  const baseKey = await cryptoApi.subtle.importKey(
    'raw',
    toArrayBuffer(passwordBytes),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function sealLetter(
  payload: LetterPayload,
  password: string,
  openAt: Date,
  now = new Date(),
): Promise<SealedLetter> {
  const passwordError = validatePasswordValue(password);
  if (passwordError) throw new Error(passwordError);

  const normalizedPayload = parseLetterPayload(payload);
  if (Number.isNaN(openAt.getTime()) || Number.isNaN(now.getTime())) {
    throw new Error('열람일이 올바르지 않아요.');
  }

  const cryptoApi = getCrypto();
  const id = createLetterId(cryptoApi);
  const createdAt = now.toISOString();
  const openAtIso = openAt.toISOString();
  const salt = cryptoApi.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = cryptoApi.getRandomValues(new Uint8Array(IV_BYTES));

  const key = await deriveAesKey(password, salt, SEAL_ITERATIONS);
  const aad = encoder.encode(`future-letter:v1|${id}|${openAtIso}`);
  const plaintext = encoder.encode(JSON.stringify(normalizedPayload));

  const encrypted = await cryptoApi.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    key,
    toArrayBuffer(plaintext),
  );

  return {
    format: FORMAT,
    version: VERSION,
    id,
    createdAt,
    openAt: openAtIso,
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: SEAL_ITERATIONS,
      salt: bytesToBase64(salt),
    },
    cipher: {
      name: 'AES-GCM',
      iv: bytesToBase64(iv),
    },
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function openLetter(
  sealedInput: SealedLetter,
  password: string,
): Promise<LetterPayload> {
  let sealed: SealedLetter;
  try {
    sealed = validateLetterFile(sealedInput);
  } catch (error) {
    if (error instanceof LetterFileError) throw new DecryptError();
    throw error;
  }

  const cryptoApi = getCrypto();
  let salt: Uint8Array;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    salt = base64ToBytes(sealed.kdf.salt);
    iv = base64ToBytes(sealed.cipher.iv);
    ciphertext = base64ToBytes(sealed.ciphertext);
  } catch {
    throw new DecryptError();
  }

  let key: CryptoKey;
  try {
    key = await deriveAesKey(password, salt, sealed.kdf.iterations);
  } catch (error) {
    if (error instanceof CryptoUnavailableError) throw error;
    throw new DecryptError();
  }

  const aad = encoder.encode(`future-letter:v1|${sealed.id}|${sealed.openAt}`);
  let decrypted: ArrayBuffer;
  try {
    decrypted = await cryptoApi.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(aad),
        tagLength: 128,
      },
      key,
      toArrayBuffer(ciphertext),
    );
  } catch {
    throw new DecryptError();
  }

  try {
    const text = decoder.decode(new Uint8Array(decrypted));
    const raw: unknown = JSON.parse(text);
    return parseLetterPayload(raw);
  } catch (error) {
    if (error instanceof PayloadValidationError) throw new DecryptError();
    throw new DecryptError();
  }
}
