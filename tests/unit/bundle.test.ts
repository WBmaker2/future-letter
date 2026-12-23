import { describe, expect, it } from 'vitest';
import { bytesToBase64 } from '../../src/crypto/base64';
import {
  MAX_BUNDLE_FILE_BYTES,
  MAX_BUNDLE_LETTERS,
} from '../../src/domain/constants';
import {
  parseBundleText,
  serializeBundle,
} from '../../src/domain/bundle';
import { LetterFileError } from '../../src/domain/schema';
import type { SealedLetter } from '../../src/domain/types';

function b64(length: number, fill: number): string {
  return bytesToBase64(new Uint8Array(length).fill(fill));
}

function sealed(index: number): SealedLetter {
  return {
    format: 'future-letter',
    version: 1,
    id: `fl_00000000-0000-4000-8000-00000000000${index}`,
    createdAt: '2026-12-23T01:20:00.000Z',
    openAt: '2027-12-23T00:00:00.000Z',
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: 600_000,
      salt: b64(16, index),
    },
    cipher: { name: 'AES-GCM', iv: b64(12, index) },
    ciphertext: b64(32, index),
  };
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

describe('fletters bundle', () => {
  const letters = [sealed(1), sealed(2)];

  it('암호문 배열을 번들로 만들고 다시 읽는다', () => {
    const text = serializeBundle(letters, new Date('2026-12-23T05:00:00.000Z'));
    const raw = JSON.parse(text) as Record<string, unknown>;
    expect(raw.format).toBe('future-letter-bundle');
    expect(raw.version).toBe(1);
    expect(raw.exportedAt).toBe('2026-12-23T05:00:00.000Z');
    expect(text).not.toContain('storageKey');
    expect(text).not.toContain('addedAt');
    expect(parseBundleText(text)).toEqual(letters);
  });

  it('번들 파일이 아니면 NOT_BUNDLE', () => {
    expectCode(() => parseBundleText('{}'), 'NOT_BUNDLE');
    expectCode(() => parseBundleText('[]'), 'NOT_BUNDLE');
  });

  it('JSON 오류와 버전 오류를 구분한다', () => {
    expectCode(() => parseBundleText('{'), 'INVALID_JSON');
    expectCode(
      () =>
        parseBundleText(
          JSON.stringify({ format: 'future-letter-bundle', version: 2 }),
        ),
      'NEWER_VERSION',
    );
    expectCode(
      () =>
        parseBundleText(
          JSON.stringify({ format: 'future-letter-bundle', version: 0 }),
        ),
      'UNSUPPORTED_VERSION',
    );
  });

  it('편지 배열과 개수 제한을 검사한다', () => {
    expectCode(
      () =>
        parseBundleText(
          JSON.stringify({ format: 'future-letter-bundle', version: 1, letters: 'x' }),
        ),
      'INVALID_FIELD',
    );
    const tooMany = Array.from({ length: MAX_BUNDLE_LETTERS + 1 }, (_, i) =>
      sealed(i % 10),
    );
    expectCode(
      () =>
        parseBundleText(
          JSON.stringify({
            format: 'future-letter-bundle',
            version: 1,
            letters: tooMany,
          }),
        ),
      'BUNDLE_TOO_LARGE',
    );
    expectCode(() => serializeBundle(tooMany), 'BUNDLE_TOO_LARGE');
  });

  it('손상된 편지가 하나라도 있으면 번들 전체를 거부한다', () => {
    const broken = { ...sealed(1), ciphertext: '!!!!' };
    expectCode(
      () =>
        parseBundleText(
          JSON.stringify({
            format: 'future-letter-bundle',
            version: 1,
            letters: [sealed(2), broken],
          }),
        ),
      'INVALID_FIELD',
    );
  });

  it('10MB를 넘는 백업 파일을 거부한다', () => {
    expectCode(
      () => parseBundleText('a'.repeat(MAX_BUNDLE_FILE_BYTES + 1)),
      'BUNDLE_TOO_LARGE',
    );
  });
});
