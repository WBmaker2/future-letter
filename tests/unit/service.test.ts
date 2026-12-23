// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DecryptError, GuardianRequiredError } from '../../src/crypto/errors';
import { makeAttachmentMeta } from '../../src/crypto/letter-crypto-v2';
import { DEFAULT_SETTINGS } from '../../src/app/store';
import {
  clearAllSessionPayloads,
  clearCardLabel,
  deleteRecord,
  getRecord,
  getSessionAttachments,
  importBundleText,
  importRecord,
  initApp,
  openRecord,
  readAndValidateFile,
  sealCurrent,
  setCardLabel,
  wipeAllData,
} from '../../src/app/letter-service';
import { setState, getState } from '../../src/app/store';
import { serializeBundle } from '../../src/domain/bundle';
import { DB_NAME, MAX_V2_FILE_BYTES } from '../../src/domain/constants';
import { serializeLetterFile, validateLetterFile } from '../../src/domain/schema';
import type { LetterPayload } from '../../src/domain/types';
import { clearDraft, loadDraft, saveDraft } from '../../src/storage/draft';
import {
  closeDb,
  getAllLabels,
  getAllLetters,
  getLetter,
} from '../../src/storage/idb';

const payload: LetterPayload = {
  recipient: '1년 뒤의 나',
  title: '졸업하는 나에게',
  body: '지금의 나는 잘 지내고 있어. 미래의 나도 웃고 있기를!',
  theme: 'classic',
};

const now = new Date('2026-12-23T00:00:00.000Z');
const openAt = new Date('2027-12-23T00:00:00.000Z');

async function resetDatabase(): Promise<void> {
  await closeDb();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  if (!globalThis.crypto?.subtle) vi.stubGlobal('crypto', webcrypto);
  await resetDatabase();
  clearAllSessionPayloads();
  clearDraft();
  setState({
    records: [],
    settings: { ...DEFAULT_SETTINGS },
    labels: {},
    storageAvailable: true,
    storageMessage: null,
    storagePersisted: null,
    storageUsage: null,
    storageQuota: null,
    lastSealed: null,
    updateAvailable: false,
    installAvailable: false,
  });
  await initApp();
});

afterEach(async () => {
  clearDraft();
  await resetDatabase();
  vi.unstubAllGlobals();
});

describe('letter service', () => {
  it('봉인하면 우체통에 암호문만 저장하고 초안을 지운다', async () => {
    saveDraft({ ...payload, updatedAt: Date.now() });
    const result = await sealCurrent(payload, '1234', openAt, true, now);

    expect(result.stored).toBe(true);
    expect(result.storageWarning).toBeNull();
    expect(result.fingerprint).toMatch(/^[0-9A-F]{64}$/);
    expect(getState().records).toHaveLength(1);
    expect(loadDraft()).toBeNull();

    const stored = getRecord(result.sealed.id);
    expect(stored).toBeDefined();
    expect(stored?.storageKey).toBe(result.sealed.id);

    const raw = JSON.stringify(await getLetter(result.sealed.id));
    expect(raw).not.toContain(payload.title);
    expect(raw).not.toContain(payload.body);
    expect(raw).not.toContain(payload.recipient);
  });

  it('우체통 보관을 끄면 파일만 남긴다', async () => {
    const result = await sealCurrent(payload, '1234', openAt, false, now);
    expect(result.stored).toBe(false);
    expect(result.keepLocal).toBe(false);
    expect(getState().records).toHaveLength(0);
  });

  it('비밀번호가 틀리면 열리지 않고, 맞으면 openedAt을 기록한다', async () => {
    const sealed = await sealCurrent(payload, '1234', openAt, true, now);
    const record = getRecord(sealed.sealed.id)!;

    await expect(openRecord(record, '9999')).rejects.toBeInstanceOf(DecryptError);
    expect(getRecord(record.storageKey)?.openedAt).toBeUndefined();

    const opened = await openRecord(record, '1234');
    expect(opened.payload).toEqual(payload);
    expect(opened.record.openedAt).toBeTypeOf('number');
    expect(getRecord(record.storageKey)?.openedAt).toBe(opened.record.openedAt);
    expect((await getLetter(record.storageKey))?.openedAt).toBe(
      opened.record.openedAt,
    );

    const again = await openRecord(opened.record, '1234');
    expect(again.record.openedAt).toBe(opened.record.openedAt);
  });

  it('같은 id를 다른 이름으로 보관하고 덮어쓰면 열람 기록을 지운다', async () => {
    const sealed = await sealCurrent(payload, '1234', openAt, false, now);
    const first = await importRecord(sealed.sealed, 'first');
    expect(first.persisted).toBe(true);
    expect(first.record.storageKey).toBe(sealed.sealed.id);

    await openRecord(first.record, '1234');
    expect(getRecord(first.record.storageKey)?.openedAt).toBeTypeOf('number');

    const copy = await importRecord(sealed.sealed, 'copy');
    expect(copy.record.storageKey).not.toBe(first.record.storageKey);
    expect(copy.record.id).toBe(sealed.sealed.id);
    expect(getState().records).toHaveLength(2);

    const overwritten = await importRecord(
      sealed.sealed,
      'overwrite',
      first.record.storageKey,
    );
    expect(overwritten.record.storageKey).toBe(first.record.storageKey);
    expect(overwritten.record.openedAt).toBeUndefined();
    expect(getState().records).toHaveLength(2);
    expect(getRecord(first.record.storageKey)?.openedAt).toBeUndefined();

    const openedCopy = await openRecord(copy.record, '1234');
    expect(openedCopy.payload).toEqual(payload);
  });

  it('삭제하면 저장소와 상태에서 모두 사라진다', async () => {
    const sealed = await sealCurrent(payload, '1234', openAt, true, now);
    const record = getRecord(sealed.sealed.id)!;
    await deleteRecord(record.storageKey);
    expect(getRecord(record.storageKey)).toBeUndefined();
    expect(await getLetter(record.storageKey)).toBeUndefined();
    expect(getState().records).toHaveLength(0);
  });

  it('파일을 검증하고 1MB 초과 파일을 거부한다', async () => {
    const sealed = await sealCurrent(payload, '1234', openAt, false, now);
    const text = serializeLetterFile(sealed.sealed);
    const file = new File([text], 'letter.fletter', {
      type: 'application/json',
    });
    await expect(readAndValidateFile(file)).resolves.toEqual(sealed.sealed);

    const tooLarge = new File(
      ['a'.repeat(MAX_V2_FILE_BYTES + 1)],
      'too-large.fletter',
      { type: 'application/json' },
    );
    await expect(readAndValidateFile(tooLarge)).rejects.toThrow('8MB');
  });

  it('카드 별명을 기기 키로 암호화해 저장하고 다시 불러온다', async () => {
    const sealed = await sealCurrent(payload, '1234', openAt, true, now);
    const key = sealed.sealed.id;

    await expect(setCardLabel(key, '  2027 졸업  ')).resolves.toBe('2027 졸업');
    expect(getState().labels[key]).toBe('2027 졸업');

    const stored = await getAllLabels();
    expect(stored).toHaveLength(1);
    expect(stored[0]?.iv).toBeTruthy();
    expect(stored[0]?.ciphertext).not.toContain('졸업');
    expect(JSON.stringify(stored)).not.toContain('2027 졸업');

    // 새로고침 시뮬레이션: 상태를 비우고 저장소에서 다시 읽는다.
    setState({ records: [], labels: {} });
    await initApp();
    expect(getState().records).toHaveLength(1);
    expect(getState().labels[key]).toBe('2027 졸업');

    await clearCardLabel(key);
    expect(getState().labels[key]).toBeUndefined();
    expect(await getAllLabels()).toEqual([]);

    await setCardLabel(key, '다시 붙인 별명');
    await deleteRecord(key);
    expect(await getAllLabels()).toEqual([]);
    expect(getState().labels[key]).toBeUndefined();
  });

  it('별명 길이를 제한하고 없는 편지에는 붙이지 않는다', async () => {
    const sealed = await sealCurrent(payload, '1234', openAt, true, now);
    await expect(
      setCardLabel(sealed.sealed.id, '가'.repeat(25)),
    ).rejects.toThrow('24자 이하');
    await expect(setCardLabel('missing', '별명')).rejects.toThrow('찾을 수 없어요');
  });

  it('우체통 번들을 다른 우체통으로 가져오고 중복은 건너뛴다', async () => {
    const first = await sealCurrent(payload, '1234', openAt, true, now);
    const secondPayload: LetterPayload = {
      ...payload,
      title: '두 번째 편지',
    };
    const second = await sealCurrent(secondPayload, '5678', openAt, true, now);

    const bundleText = serializeBundle(
      getState().records.map((item) => validateLetterFile(item)),
      new Date('2026-12-23T05:00:00.000Z'),
    );
    expect(bundleText).not.toContain(payload.body);
    expect(bundleText).not.toContain('storageKey');

    await resetDatabase();
    clearAllSessionPayloads();
    setState({
      records: [],
      settings: { ...DEFAULT_SETTINGS },
      labels: {},
      storageAvailable: true,
      storageMessage: null,
      storagePersisted: null,
      storageUsage: null,
      storageQuota: null,
      lastSealed: null,
      updateAvailable: false,
      installAvailable: false,
    });
    await initApp();

    const result = await importBundleText(bundleText);
    expect(result).toEqual({ imported: 2, skipped: 0, persisted: 2, transient: 0 });
    expect(getState().records).toHaveLength(2);

    const again = await importBundleText(bundleText);
    expect(again.imported).toBe(0);
    expect(again.skipped).toBe(2);

    const openedFirst = await openRecord(getRecord(first.sealed.id)!, '1234');
    expect(openedFirst.payload).toEqual(payload);
    const openedSecond = await openRecord(getRecord(second.sealed.id)!, '5678');
    expect(openedSecond.payload).toEqual(secondPayload);
  });

  it('복구 코드·보관자 키·첨부를 서비스로 왕복한다', async () => {
    const attachment = makeAttachmentMeta({
      kind: 'image',
      mime: 'image/jpeg',
      name: '그림.jpg',
      data: new Uint8Array([1, 2, 3, 4, 5]),
    });
    const sealed = await sealCurrent(payload, '1234', openAt, true, now, {
      recovery: true,
      guardian: true,
      attachments: [attachment],
    });
    expect(sealed.recoveryCode).toMatch(/^[0-9A-Z-]{24}$/);
    expect(sealed.guardianCode).toMatch(/^[0-9A-Z-]{24}$/);

    const record = getRecord(sealed.sealed.id)!;
    await expect(openRecord(record, '1234')).rejects.toBeInstanceOf(
      GuardianRequiredError,
    );

    const opened = await openRecord(record, {
      password: '1234',
      guardianCode: sealed.guardianCode!,
    });
    expect(opened.attachments).toHaveLength(1);
    expect(opened.attachments[0]?.meta.name).toBe('그림.jpg');
    expect(Array.from(opened.attachments[0]!.data)).toEqual([1, 2, 3, 4, 5]);
    expect(opened.payload.attachments?.[0]).toMatchObject({
      kind: 'image',
      mime: 'image/jpeg',
      name: '그림.jpg',
    });
    expect(getSessionAttachments(record.storageKey)).toHaveLength(1);

    const byRecovery = await openRecord(record, {
      recoveryCode: sealed.recoveryCode!,
      guardianCode: sealed.guardianCode!,
    });
    expect(byRecovery.attachments[0]?.meta.name).toBe('그림.jpg');
  });

  it('이 기기의 데이터를 모두 지우면 우체통·별명·설정·초안이 사라진다', async () => {
    const sealed = await sealCurrent(payload, '1234', openAt, true, now);
    await setCardLabel(sealed.sealed.id, '지울 별명');
    saveDraft({ ...payload, updatedAt: Date.now() });

    await wipeAllData();

    expect(getState().records).toEqual([]);
    expect(getState().labels).toEqual({});
    expect(getState().settings).toEqual(DEFAULT_SETTINGS);
    expect(loadDraft()).toBeNull();
    expect(await getAllLetters()).toEqual([]);
    expect(await getAllLabels()).toEqual([]);
  });
});
