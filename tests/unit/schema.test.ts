import { describe, expect, it } from 'vitest';
import { bytesToBase64 } from '../../src/crypto/base64';
import {
  MAX_FILE_BYTES,
  MAX_V2_FILE_BYTES,
  SALT_BYTES,
  IV_BYTES,
  TAG_BYTES,
} from '../../src/domain/constants';
import {
  LetterFileError,
  parseLetterFileText,
  serializeLetterFile,
  validateLetterFile,
} from '../../src/domain/schema';
import type { SealedLetterV1 } from '../../src/domain/types';

function base64OfLength(length: number, fill = 1): string {
  return bytesToBase64(new Uint8Array(length).fill(fill));
}

function validSealed(): SealedLetterV1 {
  return {
    format: 'future-letter',
    version: 1,
    id: 'fl_8c1f0b2e-0000-4000-8000-000000000001',
    createdAt: '2026-12-23T01:20:00.000Z',
    openAt: '2027-12-23T00:00:00.000Z',
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: 600_000,
      salt: base64OfLength(SALT_BYTES),
    },
    cipher: {
      name: 'AES-GCM',
      iv: base64OfLength(IV_BYTES, 2),
    },
    ciphertext: base64OfLength(TAG_BYTES + 4, 3),
  };
}

function asV1(value: unknown): SealedLetterV1 {
  return value as SealedLetterV1;
}

function expectCode(fn: () => unknown, code: string): void {
  try {
    fn();
    throw new Error('예외가 발생하지 않았어요.');
  } catch (error) {
    expect(error).toBeInstanceOf(LetterFileError);
    expect((error as LetterFileError).code).toBe(code);
  }
}

describe('schema validation', () => {
  it('유효한 파일을 통과시키고 알려진 필드만 남긴다', () => {
    const raw = {
      ...validSealed(),
      extra: '버려질 필드',
      kdf: { ...validSealed().kdf, extra: 1 },
    };
    const result = asV1(validateLetterFile(raw));
    expect(result).toEqual(validSealed());
    expect('extra' in result).toBe(false);
    expect('extra' in result.kdf).toBe(false);
  });

  it('편지 파일이 아니면 NOT_LETTER', () => {
    expectCode(() => validateLetterFile(null), 'NOT_LETTER');
    expectCode(() => validateLetterFile([]), 'NOT_LETTER');
    expectCode(() => validateLetterFile({ format: 'other' }), 'NOT_LETTER');
  });

  it('새 버전은 다른 필드를 검사하기 전에 새 버전 문구를 낸다', () => {
    expectCode(
      () => validateLetterFile({ format: 'future-letter', version: 3 }),
      'NEWER_VERSION',
    );
    try {
      validateLetterFile({ format: 'future-letter', version: 3 });
    } catch (error) {
      expect((error as Error).message).toContain('새 버전');
    }
  });

  it('0 이하 버전은 지원하지 않는 버전으로 거부한다', () => {
    expectCode(
      () => validateLetterFile({ format: 'future-letter', version: 0 }),
      'UNSUPPORTED_VERSION',
    );
    expectCode(
      () => validateLetterFile({ format: 'future-letter', version: '1' }),
      'INVALID_FIELD',
    );
  });

  it('필수 필드가 없으면 거부한다', () => {
    const raw = validSealed() as unknown as Record<string, unknown>;
    delete raw.id;
    expectCode(() => validateLetterFile(raw), 'INVALID_FIELD');
  });

  it('id 형식과 길이를 검사한다', () => {
    const short = { ...validSealed(), id: 'fl_abc' };
    expectCode(() => validateLetterFile(short), 'INVALID_FIELD');
    const eight = { ...validSealed(), id: 'fl_12345' };
    expect(validateLetterFile(eight).id).toBe('fl_12345');
    const badChar = { ...validSealed(), id: 'fl_abc_def' };
    expectCode(() => validateLetterFile(badChar), 'INVALID_FIELD');
  });

  it('날짜 형식과 openAt > createdAt을 검사한다', () => {
    expectCode(
      () => validateLetterFile({ ...validSealed(), createdAt: 'not-a-date' }),
      'INVALID_FIELD',
    );
    expectCode(
      () =>
        validateLetterFile({
          ...validSealed(),
          openAt: '2026-12-23T01:20:00.000Z',
        }),
      'INVALID_FIELD',
    );
  });

  it('iterations 경계를 검사한다', () => {
    const withIterations = (iterations: number) => ({
      ...validSealed(),
      kdf: { ...validSealed().kdf, iterations },
    });
    expectCode(() => validateLetterFile(withIterations(99_999)), 'INVALID_FIELD');
    expect(asV1(validateLetterFile(withIterations(100_000))).kdf.iterations).toBe(100_000);
    expect(asV1(validateLetterFile(withIterations(2_000_000))).kdf.iterations).toBe(2_000_000);
    expectCode(
      () => validateLetterFile(withIterations(2_000_001)),
      'INVALID_FIELD',
    );
    expectCode(
      () => validateLetterFile(withIterations(100_000.5)),
      'INVALID_FIELD',
    );
  });

  it('salt와 IV 길이를 검사한다', () => {
    expectCode(
      () =>
        validateLetterFile({
          ...validSealed(),
          kdf: { ...validSealed().kdf, salt: base64OfLength(15) },
        }),
      'INVALID_FIELD',
    );
    expectCode(
      () =>
        validateLetterFile({
          ...validSealed(),
          cipher: { ...validSealed().cipher, iv: base64OfLength(13) },
        }),
      'INVALID_FIELD',
    );
  });

  it('ciphertext가 16바이트 미만이면 거부한다', () => {
    expectCode(
      () =>
        validateLetterFile({
          ...validSealed(),
          ciphertext: base64OfLength(15),
        }),
      'INVALID_FIELD',
    );
    expect(
      asV1(
        validateLetterFile({
          ...validSealed(),
          ciphertext: base64OfLength(16),
        }),
      ).ciphertext,
    ).toBeTruthy();
  });

  it('잘못된 base64를 거부한다', () => {
    expectCode(
      () =>
        validateLetterFile({
          ...validSealed(),
          kdf: { ...validSealed().kdf, salt: 'not base64!' },
        }),
      'INVALID_BASE64',
    );
  });

  it('텍스트 파일 크기 1MB와 JSON 오류를 검사한다', () => {
    const text = serializeLetterFile(validSealed());
    expect(parseLetterFileText(text)).toEqual(validSealed());
    expectCode(() => parseLetterFileText('{'), 'INVALID_JSON');
    const oversizedV1 = {
      ...validSealed(),
      ciphertext: base64OfLength(800_000),
    };
    expectCode(
      () => parseLetterFileText(JSON.stringify(oversizedV1)),
      'TOO_LARGE',
    );
    expectCode(
      () => parseLetterFileText('a'.repeat(MAX_FILE_BYTES + 1)),
      'INVALID_JSON',
    );
    expectCode(
      () => parseLetterFileText('a'.repeat(MAX_V2_FILE_BYTES + 1)),
      'TOO_LARGE',
    );
  });
});
