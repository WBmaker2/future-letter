import {
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_LENGTH,
} from '../domain/constants';
import { CryptoUnavailableError } from './errors';

function getCrypto(): Crypto {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) throw new CryptoUnavailableError();
  return cryptoApi;
}

export function normalizeRecoveryCode(input: string): string {
  return input
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0')
    .replace(/[^0-9A-Z]/g, '');
}

export function formatRecoveryCode(code: string): string {
  const normalized = normalizeRecoveryCode(code);
  return normalized.replace(/(.{4})/g, '$1-').replace(/-$/, '');
}

export function generateRecoveryCode(): string {
  const cryptoApi = getCrypto();
  const bytes = cryptoApi.getRandomValues(new Uint8Array(RECOVERY_CODE_LENGTH));
  let raw = '';
  for (const byte of bytes) {
    raw += RECOVERY_CODE_ALPHABET[byte & 31];
  }
  return formatRecoveryCode(raw);
}
