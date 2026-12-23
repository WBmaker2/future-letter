import { base64ToBytes, bytesToBase64 } from './base64';
import { CryptoUnavailableError, DecryptError } from './errors';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export interface EncryptedLabel {
  iv: string;
  ciphertext: string;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

function getCrypto(): Crypto {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle) throw new CryptoUnavailableError();
  return cryptoApi;
}

export async function encryptCardLabel(
  key: CryptoKey,
  label: string,
): Promise<EncryptedLabel> {
  const cryptoApi = getCrypto();
  const iv = cryptoApi.getRandomValues(new Uint8Array(12));
  const plaintext = encoder.encode(label);
  const encrypted = await cryptoApi.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv), tagLength: 128 },
    key,
    toArrayBuffer(plaintext),
  );
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptCardLabel(
  key: CryptoKey,
  encrypted: EncryptedLabel,
): Promise<string> {
  const cryptoApi = getCrypto();
  try {
    const iv = base64ToBytes(encrypted.iv);
    const ciphertext = base64ToBytes(encrypted.ciphertext);
    const decrypted = await cryptoApi.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        tagLength: 128,
      },
      key,
      toArrayBuffer(ciphertext),
    );
    return decoder.decode(new Uint8Array(decrypted));
  } catch {
    throw new DecryptError('카드 별명을 읽지 못했어요.');
  }
}
