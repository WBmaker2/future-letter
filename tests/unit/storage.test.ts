import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DB_NAME,
  DB_VERSION,
  LABELS_STORE,
  LETTERS_STORE,
  META_STORE,
  SETTINGS_STORE,
} from '../../src/domain/constants';
import type { LetterRecord, Settings } from '../../src/domain/types';
import {
  closeDb,
  deleteLabel,
  deleteLetter,
  findLettersById,
  getAllLabels,
  getAllLetters,
  getDeviceKey,
  getLetter,
  getSettings,
  putLabel,
  putLetter,
  putSettings,
  StorageUnavailableError,
} from '../../src/storage/idb';

function record(overrides: Partial<LetterRecord> = {}): LetterRecord {
  const base: LetterRecord = {
    format: 'future-letter',
    version: 1,
    id: 'fl_8c1f0b2e-0000-4000-8000-000000000001',
    createdAt: '2026-12-23T01:20:00.000Z',
    openAt: '2027-12-23T00:00:00.000Z',
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: 600_000,
      salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
    },
    cipher: { name: 'AES-GCM', iv: 'AAAAAAAAAAAAAAAA' },
    ciphertext: 'AAAAAAAAAAAAAAAAAAAAAA==',
    storageKey: 'fl_8c1f0b2e-0000-4000-8000-000000000001',
    addedAt: 1_700_000_000_000,
    source: 'local',
  };
  return { ...base, ...overrides } as LetterRecord;
}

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
  await resetDatabase();
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await resetDatabase();
});

describe('IndexedDB storage', () => {
  it('처음에는 편지와 설정이 비어 있다', async () => {
    expect(await getAllLetters()).toEqual([]);
    expect(await getSettings()).toBeUndefined();
  });

  it('편지를 저장하고 키와 id로 찾는다', async () => {
    const letter = record();
    await putLetter(letter);
    expect(await getLetter(letter.storageKey)).toEqual(letter);
    expect(await findLettersById(letter.id)).toEqual([letter]);
    expect(await getAllLetters()).toEqual([letter]);
  });

  it('같은 storageKey를 덮어쓰고 같은 id의 사본을 따로 보관한다', async () => {
    const first = record();
    const copy = record({
      storageKey: 'sk_00000000-0000-4000-8000-000000000002',
      addedAt: first.addedAt + 1,
      source: 'imported',
    });
    await putLetter(first);
    await putLetter(copy);
    expect(await findLettersById(first.id)).toHaveLength(2);
    expect(await getAllLetters()).toHaveLength(2);

    const updated = record({ openedAt: 1_700_000_000_100 });
    await putLetter(updated);
    expect(await getAllLetters()).toHaveLength(2);
    expect((await getLetter(first.storageKey))?.openedAt).toBe(1_700_000_000_100);
  });

  it('편지를 삭제한다', async () => {
    const letter = record();
    await putLetter(letter);
    await deleteLetter(letter.storageKey);
    expect(await getLetter(letter.storageKey)).toBeUndefined();
    expect(await getAllLetters()).toEqual([]);
  });

  it('설정을 저장하고 불러온다', async () => {
    const settings: Settings = {
      theme: 'starry',
      lastRecipient: '2027년의 나',
      installDismissed: true,
      sharedDeviceMode: true,
      readingTheme: 'dark',
      lastBackupAt: 1_700_000_000_000,
    };
    await putSettings(settings);
    expect(await getSettings()).toEqual(settings);
  });

  it('저장된 레코드에 편지 본문 평문이 없다', async () => {
    const letter = record();
    await putLetter(letter);
    const stored = JSON.stringify(await getLetter(letter.storageKey));
    expect(stored).not.toContain('졸업하는 나에게');
    expect(stored).not.toContain('편지 본문');
    expect(stored).not.toContain('1년 뒤의 나');
  });

  it('DB를 닫았다 다시 열어도 데이터가 남는다', async () => {
    const letter = record();
    await putLetter(letter);
    await closeDb();
    expect(await getLetter(letter.storageKey)).toEqual(letter);
  });

  it('IndexedDB를 쓸 수 없으면 StorageUnavailableError를 던진다', async () => {
    await closeDb();
    vi.stubGlobal('indexedDB', undefined);
    await expect(getAllLetters()).rejects.toBeInstanceOf(StorageUnavailableError);
  });

  it('카드 별명 암호문을 저장하고 삭제한다', async () => {
    const record = {
      storageKey: 'fl_demo',
      iv: 'AAAAAAAAAAAAAAAA',
      ciphertext: 'BBBBBBBBBBBBBBBBBBBBBB',
    };
    await putLabel(record);
    expect(await getAllLabels()).toEqual([record]);
    await putLabel({ ...record, ciphertext: 'CCCCCCCCCCCCCCCCCCCCCC' });
    expect((await getAllLabels())[0]?.ciphertext).toBe(
      'CCCCCCCCCCCCCCCCCCCCCC',
    );
    await deleteLabel('fl_demo');
    expect(await getAllLabels()).toEqual([]);
  });

  it('기기 키를 만들고 IndexedDB에 비추출 키로 보관한다', async () => {
    const key = await getDeviceKey();
    expect(key.extractable).toBe(false);
    expect(key.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 });

    await closeDb();
    const reopened = await getDeviceKey();
    expect(reopened.extractable).toBe(false);
    expect(reopened.usages).toEqual(['encrypt', 'decrypt']);
  });

  it('v1 데이터베이스를 v2로 올리면서 기존 편지를 보존한다', async () => {
    await closeDb();
    const old = record();

    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        const store = db.createObjectStore(LETTERS_STORE, {
          keyPath: 'storageKey',
        });
        store.createIndex('byId', 'id', { unique: false });
        db.createObjectStore(SETTINGS_STORE);
      };
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(LETTERS_STORE, 'readwrite');
        tx.objectStore(LETTERS_STORE).put(old);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });

    expect(await getAllLetters()).toEqual([old]);

    const info = await new Promise<{ version: number; stores: string[] }>(
      (resolve, reject) => {
        const request = indexedDB.open(DB_NAME);
        request.onsuccess = () => {
          const db = request.result;
          const stores = [...db.objectStoreNames];
          const version = db.version;
          db.close();
          resolve({ version, stores });
        };
        request.onerror = () => reject(request.error);
      },
    );
    expect(info.version).toBe(DB_VERSION);
    expect(info.stores).toContain(LABELS_STORE);
    expect(info.stores).toContain(META_STORE);
    expect(await getAllLabels()).toEqual([]);
  });
});
