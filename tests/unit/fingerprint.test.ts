import { describe, expect, it } from 'vitest';
import { bytesToBase64 } from '../../src/crypto/base64';
import {
  formatFingerprint,
  getFileFingerprint,
} from '../../src/crypto/fingerprint';
import type { SealedLetter } from '../../src/domain/types';

function fixture(): SealedLetter {
  return {
    format: 'future-letter',
    version: 1,
    id: 'fl_00000000-0000-4000-8000-000000000001',
    createdAt: '2026-12-23T01:20:00.000Z',
    openAt: '2027-12-23T00:00:00.000Z',
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: 600_000,
      salt: bytesToBase64(new Uint8Array(16).fill(1)),
    },
    cipher: { name: 'AES-GCM', iv: bytesToBase64(new Uint8Array(12).fill(2)) },
    ciphertext: bytesToBase64(new Uint8Array(32).fill(3)),
  };
}

describe('file fingerprint', () => {
  it('결정적인 SHA-256 16진수를 만든다', async () => {
    const first = await getFileFingerprint(fixture());
    const second = await getFileFingerprint(fixture());
    expect(first).toMatch(/^[0-9A-F]{64}$/);
    expect(first).toBe(second);
  });

  it('파일 내용이 바뀌면 지문이 바뀐다', async () => {
    const first = await getFileFingerprint(fixture());
    const changed = fixture();
    changed.openAt = '2027-12-24T00:00:00.000Z';
    const second = await getFileFingerprint(changed);
    expect(second).not.toBe(first);
  });

  it('앞 16자리를 4자씩 묶어 보여 준다', async () => {
    const fingerprint = await getFileFingerprint(fixture());
    const short = formatFingerprint(fingerprint);
    expect(short).toMatch(/^[0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4}$/);
    expect(short.replace(/ /g, '')).toBe(fingerprint.slice(0, 16));
  });
});
