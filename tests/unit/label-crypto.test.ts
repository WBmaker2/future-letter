import { describe, expect, it } from 'vitest';
import {
  decryptCardLabel,
  encryptCardLabel,
} from '../../src/crypto/label-crypto';
import { DecryptError } from '../../src/crypto/errors';

async function makeKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

describe('card label crypto', () => {
  it('기기 키로 별명을 암호화하고 복호화한다', async () => {
    const key = await makeKey();
    const encrypted = await encryptCardLabel(key, '2027 졸업 편지');
    expect(encrypted.ciphertext).not.toContain('졸업');
    expect(encrypted.iv).not.toBe(encrypted.ciphertext);
    await expect(decryptCardLabel(key, encrypted)).resolves.toBe(
      '2027 졸업 편지',
    );
  });

  it('같은 별명도 매번 다른 IV와 암호문을 만든다', async () => {
    const key = await makeKey();
    const first = await encryptCardLabel(key, '같은 별명');
    const second = await encryptCardLabel(key, '같은 별명');
    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });

  it('다른 키나 변조된 암호문은 실패한다', async () => {
    const key = await makeKey();
    const otherKey = await makeKey();
    const encrypted = await encryptCardLabel(key, '비밀 별명');
    await expect(decryptCardLabel(otherKey, encrypted)).rejects.toBeInstanceOf(
      DecryptError,
    );
    await expect(
      decryptCardLabel(key, { ...encrypted, ciphertext: 'AAAA' }),
    ).rejects.toBeInstanceOf(DecryptError);
  });
});
