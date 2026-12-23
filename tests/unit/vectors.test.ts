import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openLetterAuto, openLetterV2 } from '../../src/crypto/letter-crypto-v2';
import { validateLetterFile } from '../../src/domain/schema';
import type { SealedLetterV2 } from '../../src/domain/types';

const PASSWORD = 'vector-password-1234';
const RECOVERY = '0123-4567-89AB-CDEF-GHJK';
const GUARDIAN = 'MNPQ-RSTV-WXYZ-2345-6789';

function load(name: string): unknown {
  return JSON.parse(
    readFileSync(new URL(`../../docs/format-vectors/${name}`, import.meta.url), 'utf8'),
  );
}

describe('format test vectors', () => {
  it('v1 테스트 벡터를 비밀번호로 연다', async () => {
    const v1 = validateLetterFile(load('v1-basic.fletter'));
    const opened = await openLetterAuto(v1, PASSWORD);
    expect(opened.payload).toMatchObject({
      recipient: '1년 뒤의 나',
      title: '테스트 벡터 v1',
      theme: 'classic',
    });
    expect(opened.attachments).toEqual([]);
  });

  it('v2 테스트 벡터를 비밀번호·보관자 키로 연다', async () => {
    const sealed = validateLetterFile(load('v2-recovery-guardian.fletter'));
    expect(sealed.version).toBe(2);
    const opened = await openLetterAuto(sealed, {
      password: PASSWORD,
      guardianCode: GUARDIAN,
    });
    expect(opened.payload.title).toBe('테스트 벡터 v2');
    expect(opened.payload.theme).toBe('starry');
    expect(opened.attachments).toHaveLength(2);
    expect(Array.from(opened.attachments[0]!.data)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(Array.from(opened.attachments[1]!.data)).toEqual([9, 10, 11, 12, 13, 14]);
  });

  it('v2 테스트 벡터를 복구 코드·보관자 키로 연다', async () => {
    const sealed = validateLetterFile(
      load('v2-recovery-guardian.fletter'),
    ) as SealedLetterV2;
    const opened = await openLetterV2(sealed, {
      recoveryCode: ` ${RECOVERY.toLowerCase()} `,
      guardianCode: GUARDIAN,
    });
    expect(opened.payload.title).toBe('테스트 벡터 v2');
    expect(opened.attachments).toHaveLength(2);
  });
});
