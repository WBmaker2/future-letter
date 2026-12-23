import { describe, expect, it } from 'vitest';
import {
  DecryptError,
  GuardianRequiredError,
} from '../../src/crypto/errors';
import { sealLetter } from '../../src/crypto/letter-crypto';
import {
  makeAttachmentMeta,
  openLetterAuto,
  openLetterV2,
  sealLetterV2,
} from '../../src/crypto/letter-crypto-v2';
import {
  formatRecoveryCode,
  generateRecoveryCode,
  normalizeRecoveryCode,
} from '../../src/crypto/recovery-code';
import type { AttachmentInput, LetterPayload } from '../../src/domain/types';
import { validateLetterFile } from '../../src/domain/schema';

const payload: LetterPayload = {
  recipient: '1년 뒤의 나',
  title: '졸업하는 나에게',
  body: '지금의 나는 잘 지내고 있어. 미래의 나도 웃고 있기를!',
  theme: 'starry',
};
const now = new Date('2026-12-23T00:00:00.000Z');
const openAt = new Date('2027-12-23T00:00:00.000Z');

function attachments(): AttachmentInput[] {
  return [
    makeAttachmentMeta({
      kind: 'image',
      mime: 'image/jpeg',
      name: '여름 사진.jpg',
      data: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]),
    }),
    makeAttachmentMeta({
      kind: 'audio',
      mime: 'audio/webm',
      name: '음성 편지.webm',
      data: new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2, 1]),
    }),
  ];
}

describe('recovery code', () => {
  it('20자리 코드를 4자씩 묶어 만든다', () => {
    const code = generateRecoveryCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){4}$/);
    expect(normalizeRecoveryCode(code)).toHaveLength(20);
  });

  it('소문자·공백·헷갈리는 글자를 정규화한다', () => {
    expect(normalizeRecoveryCode('ab ci l0o1')).toBe('ABC11001');
    expect(formatRecoveryCode('abcd1234efgh5678jkmn')).toBe(
      'ABCD-1234-EFGH-5678-JKMN',
    );
  });
});

describe('letter envelope v2', () => {
  it('기본 봉인은 v2 봉투이며 비밀번호로 열 수 있다', async () => {
    const { sealed, recoveryCode, guardianCode } = await sealLetterV2(
      payload,
      '1234',
      openAt,
      {},
      now,
    );
    expect(sealed.version).toBe(2);
    expect(sealed.keyWraps.password.wrappedKey).toBeTruthy();
    expect(sealed.keyWraps.recovery).toBeUndefined();
    expect(sealed.keyWraps.guardian).toBeUndefined();
    expect(recoveryCode).toBeNull();
    expect(guardianCode).toBeNull();
    expect(validateLetterFile(sealed)).toEqual(sealed);

    const opened = await openLetterV2(sealed, '1234');
    expect(opened.payload).toEqual(payload);
    expect(opened.attachments).toEqual([]);
  });

  it('본문·첨부·파일 이름을 평문으로 저장하지 않는다', async () => {
    const { sealed } = await sealLetterV2(
      payload,
      '1234',
      openAt,
      { attachments: attachments(), recovery: true, guardian: true },
      now,
    );
    const raw = JSON.stringify(sealed);
    expect(raw).not.toContain('졸업하는 나에게');
    expect(raw).not.toContain('잘 지내고');
    expect(raw).not.toContain('여름 사진');
    expect(raw).not.toContain('음성 편지');
    expect(sealed.attachments).toHaveLength(2);
    expect(sealed.attachments?.[0]).not.toHaveProperty('name');
    expect(sealed.attachments?.[0]).not.toHaveProperty('mime');
  });

  it('비밀번호·복구 코드·보관자 키로 각각 열고 첨부를 복원한다', async () => {
    const inputAttachments = attachments();
    const { sealed, recoveryCode, guardianCode } = await sealLetterV2(
      payload,
      '1234',
      openAt,
      { attachments: inputAttachments, recovery: true, guardian: true },
      now,
    );
    expect(recoveryCode).toBeTruthy();
    expect(guardianCode).toBeTruthy();

    const byPassword = await openLetterV2(sealed, {
      password: '1234',
      guardianCode: guardianCode!,
    });
    expect(byPassword.payload.attachments).toHaveLength(2);
    expect(byPassword.attachments.map((item) => item.meta.name)).toEqual([
      '여름 사진.jpg',
      '음성 편지.webm',
    ]);
    expect(Array.from(byPassword.attachments[0]!.data)).toEqual(
      Array.from(inputAttachments[0]!.data),
    );
    expect(Array.from(byPassword.attachments[1]!.data)).toEqual(
      Array.from(inputAttachments[1]!.data),
    );

    const byRecovery = await openLetterV2(sealed, {
      recoveryCode: `${recoveryCode!.toLowerCase()} `,
      guardianCode: guardianCode!,
    });
    expect(byRecovery.payload).toEqual(byPassword.payload);
    expect(byRecovery.attachments).toHaveLength(2);
  });

  it('틀린 비밀번호·복구 코드는 실패한다', async () => {
    const { sealed } = await sealLetterV2(
      payload,
      '1234',
      openAt,
      { recovery: true },
      now,
    );
    await expect(openLetterV2(sealed, '9999')).rejects.toBeInstanceOf(DecryptError);
    await expect(
      openLetterV2(sealed, { recoveryCode: '0000-0000-0000-0000-0000' }),
    ).rejects.toBeInstanceOf(DecryptError);
    await expect(
      openLetterV2(sealed, { recoveryCode: '' }),
    ).rejects.toBeInstanceOf(DecryptError);
  });

  it('보관자 키가 없거나 틀리면 열 수 없다', async () => {
    const { sealed, recoveryCode, guardianCode } = await sealLetterV2(
      payload,
      '1234',
      openAt,
      { guardian: true, recovery: true },
      now,
    );
    await expect(openLetterV2(sealed, '1234')).rejects.toBeInstanceOf(
      GuardianRequiredError,
    );
    await expect(
      openLetterV2(sealed, { password: '1234', guardianCode: 'wrong' }),
    ).rejects.toBeInstanceOf(DecryptError);
    await expect(
      openLetterV2(sealed, {
        recoveryCode: recoveryCode!,
        guardianCode: '0000-0000-0000-0000-0000',
      }),
    ).rejects.toBeInstanceOf(DecryptError);
    await expect(
      openLetterV2(sealed, {
        recoveryCode: recoveryCode!,
        guardianCode: guardianCode!,
      }),
    ).resolves.toBeTruthy();
  });

  it('openAt·id·payload·첨부·wrap 변조를 감지한다', async () => {
    const { sealed, recoveryCode, guardianCode } = await sealLetterV2(
      payload,
      '1234',
      openAt,
      { attachments: attachments(), recovery: true, guardian: true },
      now,
    );
    const credentials = {
      password: '1234',
      guardianCode: guardianCode!,
    };

    const changedOpenAt = {
      ...sealed,
      openAt: new Date(openAt.getTime() + 60_000).toISOString(),
    };
    await expect(openLetterV2(changedOpenAt, credentials)).rejects.toBeInstanceOf(
      DecryptError,
    );

    const changedId = {
      ...sealed,
      id: 'fl_00000000-0000-4000-8000-000000000001',
    };
    await expect(openLetterV2(changedId, credentials)).rejects.toBeInstanceOf(
      DecryptError,
    );

    const changedPayload = {
      ...sealed,
      payload: { ...sealed.payload, ciphertext: 'AAAA' },
    };
    await expect(
      openLetterV2(changedPayload, credentials),
    ).rejects.toBeInstanceOf(DecryptError);

    const changedAttachment = {
      ...sealed,
      attachments: [
        { ...sealed.attachments![0]!, ciphertext: 'AAAA' },
        sealed.attachments![1]!,
      ],
    };
    await expect(
      openLetterV2(changedAttachment, credentials),
    ).rejects.toBeInstanceOf(DecryptError);

    const changedRecoveryWrap = {
      ...sealed,
      keyWraps: {
        ...sealed.keyWraps,
        recovery: {
          ...sealed.keyWraps.recovery!,
          wrappedKey: 'AAAA',
        },
      },
    };
    await expect(
      openLetterV2(changedRecoveryWrap, {
        recoveryCode: recoveryCode!,
        guardianCode: guardianCode!,
      }),
    ).rejects.toBeInstanceOf(DecryptError);
  });

  it('첨부 메타데이터와 데이터 크기가 다르면 봉인하지 않는다', async () => {
    const bad: AttachmentInput = {
      ...makeAttachmentMeta({
        kind: 'image',
        mime: 'image/jpeg',
        name: 'a.jpg',
        data: new Uint8Array([1, 2, 3]),
      }),
      size: 99,
    };
    await expect(
      sealLetterV2(payload, '1234', openAt, { attachments: [bad] }, now),
    ).rejects.toThrow('크기');
    const wrongMime = makeAttachmentMeta({
      kind: 'image',
      mime: 'audio/webm',
      name: 'a.jpg',
      data: new Uint8Array([1]),
    });
    await expect(
      sealLetterV2(payload, '1234', openAt, { attachments: [wrongMime] }, now),
    ).rejects.toThrow('형식');
  });

  it('openLetterAuto는 v1·v2를 모두 처리한다', async () => {
    const v1 = await sealLetter(payload, '1234', openAt, now);
    const openedV1 = await openLetterAuto(v1, '1234');
    expect(openedV1.payload).toEqual(payload);
    expect(openedV1.attachments).toEqual([]);

    const v2 = await sealLetterV2(payload, '1234', openAt, {}, now);
    const openedV2 = await openLetterAuto(v2.sealed, { password: '1234' });
    expect(openedV2.payload).toEqual(payload);
  });

  it('검증이 끝난 v2 파일만 통과시킨다', async () => {
    const { sealed } = await sealLetterV2(payload, '1234', openAt, {}, now);
    expect(validateLetterFile(sealed)).toEqual(sealed);

    const missingWrap = { ...sealed, keyWraps: { ...sealed.keyWraps, password: undefined } };
    expect(() => validateLetterFile(missingWrap)).toThrow();
    const shortWrap = {
      ...sealed,
      keyWraps: {
        ...sealed.keyWraps,
        password: { ...sealed.keyWraps.password, wrappedKey: 'AAAA' },
      },
    };
    expect(() => validateLetterFile(shortWrap)).toThrow();
  });
});
