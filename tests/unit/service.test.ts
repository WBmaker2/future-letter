// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DecryptError } from '../../src/crypto/errors';
import { DEFAULT_SETTINGS } from '../../src/app/store';
import {
  clearAllSessionPayloads,
  deleteRecord,
  getRecord,
  importRecord,
  initApp,
  openRecord,
  readAndValidateFile,
  sealCurrent,
} from '../../src/app/letter-service';
import { setState, getState } from '../../src/app/store';
import { DB_NAME, MAX_FILE_BYTES } from '../../src/domain/constants';
import { serializeLetterFile } from '../../src/domain/schema';
import type { LetterPayload } from '../../src/domain/types';
import { clearDraft, loadDraft, saveDraft } from '../../src/storage/draft';
import { closeDb, getLetter } from '../../src/storage/idb';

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
    storageAvailable: true,
    storageMessage: null,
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
      ['a'.repeat(MAX_FILE_BYTES + 1)],
      'too-large.fletter',
      { type: 'application/json' },
    );
    await expect(readAndValidateFile(tooLarge)).rejects.toThrow('1MB');
  });
});
