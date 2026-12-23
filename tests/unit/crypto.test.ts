import { afterEach, describe, expect, it, vi } from 'vitest';
import { base64ToBytes, bytesToBase64 } from '../../src/crypto/base64';
import {
  CryptoUnavailableError,
  DecryptError,
} from '../../src/crypto/errors';
import {
  deriveAesKey,
  openLetter,
  sealLetter,
} from '../../src/crypto/letter-crypto';
import { SEAL_ITERATIONS } from '../../src/domain/constants';
import type { LetterPayload } from '../../src/domain/types';
import type { SealedLetterV1 } from '../../src/domain/types';

const payload: LetterPayload = {
  recipient: '1년 뒤의 나',
  title: '졸업하는 나에게',
  body: '지금의 나는 조금 긴장되지만, 잘하고 있을 거라고 믿어.\n꼭 웃고 있기를!',
  theme: 'classic',
};

const now = new Date('2026-12-23T00:00:00.000Z');
const openAt = new Date('2027-12-23T00:00:00.000Z');

function flipFirstByte(base64: string): string {
  const bytes = base64ToBytes(base64);
  bytes[0] = (bytes[0]! + 1) % 256;
  return bytesToBase64(bytes);
}

async function sealWithIterations(
  input: LetterPayload,
  password: string,
  iterations: number,
): Promise<SealedLetterV1> {
  const id = 'fl_00000000-0000-4000-8000-000000000001';
  const createdAt = now.toISOString();
  const openAtIso = openAt.toISOString();
  const salt = new Uint8Array(16).fill(7);
  const iv = new Uint8Array(12).fill(9);
  const key = await deriveAesKey(password, salt, iterations);
  const aad = new TextEncoder().encode(
    `future-letter:v1|${id}|${openAtIso}`,
  );
  const plaintext = new TextEncoder().encode(JSON.stringify(input));
  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: aad,
      tagLength: 128,
    },
    key,
    plaintext,
  );
  return {
    format: 'future-letter',
    version: 1,
    id,
    createdAt,
    openAt: openAtIso,
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations,
      salt: bytesToBase64(salt),
    },
    cipher: { name: 'AES-GCM', iv: bytesToBase64(iv) },
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('base64', () => {
  it('왕복 변환한다', () => {
    const bytes = new Uint8Array([0, 1, 2, 254, 255]);
    expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(
      Array.from(bytes),
    );
  });

  it('엄격하지 않은 base64를 거부한다', () => {
    expect(() => base64ToBytes('abc')).toThrow();
    expect(() => base64ToBytes('ab=c')).toThrow();
    expect(() => base64ToBytes('ab cd')).toThrow();
    expect(() => base64ToBytes('@@@@')).toThrow();
  });
});

describe('letter-crypto', () => {
  it('봉인한 편지를 같은 비밀번호로 열면 원문이 복원된다', async () => {
    const sealed = await sealLetter(payload, '1234', openAt, now);
    expect(sealed.format).toBe('future-letter');
    expect(sealed.version).toBe(1);
    expect(sealed.kdf.iterations).toBe(SEAL_ITERATIONS);
    expect(sealed.openAt).toBe(openAt.toISOString());

    const opened = await openLetter(sealed, '1234');
    expect(opened).toEqual(payload);
  });

  it('틀린 비밀번호는 DecryptError로 실패한다', async () => {
    const sealed = await sealLetter(payload, '1234', openAt, now);
    await expect(openLetter(sealed, '1235')).rejects.toBeInstanceOf(DecryptError);
  });

  it('NFKC로 같은 비밀번호를 인식한다', async () => {
    const sealed = await sealLetter(payload, 'ＡＢＣＤ', openAt, now);
    await expect(openLetter(sealed, 'ABCD')).resolves.toEqual(payload);
  });

  it('앞뒤 공백도 비밀번호 문자로 취급한다', async () => {
    const sealed = await sealLetter(payload, ' abcd ', openAt, now);
    await expect(openLetter(sealed, 'abcd')).rejects.toBeInstanceOf(DecryptError);
    await expect(openLetter(sealed, ' abcd ')).resolves.toEqual(payload);
  });

  it('salt와 IV가 매번 달라 같은 내용도 암호문이 다르다', async () => {
    const first = await sealLetter(payload, '1234', openAt, now);
    const second = await sealLetter(payload, '1234', openAt, now);
    expect(first.id).not.toBe(second.id);
    expect(first.kdf.salt).not.toBe(second.kdf.salt);
    expect(first.cipher.iv).not.toBe(second.cipher.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
    await expect(openLetter(first, '1234')).resolves.toEqual(payload);
    await expect(openLetter(second, '1234')).resolves.toEqual(payload);
  });

  it('ciphertext를 1바이트 바꾸면 복호화가 실패한다', async () => {
    const sealed = await sealLetter(payload, '1234', openAt, now);
    const tampered: SealedLetterV1 = {
      ...sealed,
      ciphertext: flipFirstByte(sealed.ciphertext),
    };
    await expect(openLetter(tampered, '1234')).rejects.toBeInstanceOf(DecryptError);
  });

  it('openAt을 바꾸면 AAD 불일치로 실패한다', async () => {
    const sealed = await sealLetter(payload, '1234', openAt, now);
    const tampered: SealedLetterV1 = {
      ...sealed,
      openAt: new Date(openAt.getTime() + 86_400_000).toISOString(),
    };
    await expect(openLetter(tampered, '1234')).rejects.toBeInstanceOf(DecryptError);
  });

  it('id를 바꾸면 AAD 불일치로 실패한다', async () => {
    const sealed = await sealLetter(payload, '1234', openAt, now);
    const tampered: SealedLetterV1 = {
      ...sealed,
      id: 'fl_00000000-0000-4000-8000-000000000002',
    };
    await expect(openLetter(tampered, '1234')).rejects.toBeInstanceOf(DecryptError);
  });

  it('잘못된 base64 salt는 손상된 파일로 거부한다', async () => {
    const sealed = await sealLetter(payload, '1234', openAt, now);
    const tampered: SealedLetterV1 = {
      ...sealed,
      kdf: { ...sealed.kdf, salt: '!!!!' },
    };
    await expect(openLetter(tampered, '1234')).rejects.toBeInstanceOf(DecryptError);
  });

  it('파일에 적힌 iterations를 사용해 복호화한다', async () => {
    const sealed = await sealWithIterations(payload, '1234', 100_000);
    expect(sealed.kdf.iterations).toBe(100_000);
    await expect(openLetter(sealed, '1234')).resolves.toEqual(payload);
  });

  it('crypto.subtle이 없으면 CryptoUnavailableError를 던진다', async () => {
    vi.stubGlobal('crypto', {});
    await expect(sealLetter(payload, '1234', openAt, now)).rejects.toBeInstanceOf(
      CryptoUnavailableError,
    );
  });

  it('비밀번호가 4자 미만이면 봉인하지 않는다', async () => {
    await expect(sealLetter(payload, '123', openAt, now)).rejects.toThrow(
      '4자 이상',
    );
  });
});
