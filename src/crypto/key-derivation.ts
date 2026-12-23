import { CryptoUnavailableError } from './errors';
import { normalizePassword } from '../domain/password';

export const encoder = new TextEncoder();

export function getCrypto(): Crypto {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle || typeof cryptoApi.getRandomValues !== 'function') {
    throw new CryptoUnavailableError();
  }
  return cryptoApi;
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

export function createLetterId(cryptoApi: Crypto): string {
  if (typeof cryptoApi.randomUUID === 'function') {
    return `fl_${cryptoApi.randomUUID()}`;
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `fl_${hex}`;
}

export function createAttachmentId(cryptoApi: Crypto): string {
  if (typeof cryptoApi.randomUUID === 'function') {
    return `at_${cryptoApi.randomUUID()}`;
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `at_${hex}`;
}

/**
 * 비밀번호·복구 코드·보관자 키에서 AES-GCM 256비트 키를 유도한다.
 * 호출자는 복구 코드를 이미 정규화해 넘긴다. 비밀번호는 여기서 NFKC 정규화한다.
 */
export async function deriveAesKey(
  secret: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const cryptoApi = getCrypto();
  const secretBytes = encoder.encode(normalizePassword(secret));
  const baseKey = await cryptoApi.subtle.importKey(
    'raw',
    toArrayBuffer(secretBytes),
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
    ['wrapKey', 'unwrapKey', 'encrypt', 'decrypt'],
  );
}
