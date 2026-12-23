import { serializeLetterFile } from '../domain/schema';
import type { SealedLetter } from '../domain/types';
import { CryptoUnavailableError } from './errors';

const encoder = new TextEncoder();

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

export async function getFileFingerprint(sealed: SealedLetter): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new CryptoUnavailableError();

  const text = serializeLetterFile(sealed);
  const digest = await subtle.digest(
    'SHA-256',
    toArrayBuffer(encoder.encode(text)),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

export function formatFingerprint(fullHex: string): string {
  return fullHex
    .slice(0, 16)
    .toUpperCase()
    .replace(/(.{4})/g, '$1 ')
    .trim();
}
