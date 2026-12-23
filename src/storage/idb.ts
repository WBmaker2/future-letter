import {
  DB_NAME,
  DB_VERSION,
  DEVICE_KEY_ID,
  LABELS_STORE,
  LETTERS_STORE,
  META_STORE,
  SETTINGS_KEY,
  SETTINGS_STORE,
} from '../domain/constants';
import type {
  EncryptedLabelRecord,
  LetterRecord,
  Settings,
} from '../domain/types';

export class StorageUnavailableError extends Error {
  constructor(
    message = '이 브라우저의 저장소를 사용할 수 없어요. 파일로만 보관해 주세요.',
  ) {
    super(message);
    this.name = 'StorageUnavailableError';
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;
let deviceKeyPromise: Promise<CryptoKey> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const idb = globalThis.indexedDB;
    if (!idb) {
      reject(new StorageUnavailableError());
      return;
    }

    let request: IDBOpenDBRequest;
    try {
      request = idb.open(DB_NAME, DB_VERSION);
    } catch {
      reject(new StorageUnavailableError());
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(LETTERS_STORE)) {
        const store = db.createObjectStore(LETTERS_STORE, {
          keyPath: 'storageKey',
        });
        store.createIndex('byId', 'id', { unique: false });
      }
      if (!db.objectStoreNames.contains(SETTINGS_STORE)) {
        db.createObjectStore(SETTINGS_STORE);
      }
      if (!db.objectStoreNames.contains(LABELS_STORE)) {
        db.createObjectStore(LABELS_STORE, { keyPath: 'storageKey' });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE);
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
        deviceKeyPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      reject(new StorageUnavailableError());
    };

    request.onblocked = () => {
      reject(
        new StorageUnavailableError(
          '다른 탭에서 저장소를 사용 중이에요. 잠시 후 다시 시도해 주세요.',
        ),
      );
    };
  }).catch((error: unknown) => {
    dbPromise = null;
    throw error instanceof StorageUnavailableError
      ? error
      : new StorageUnavailableError();
  });

  return dbPromise;
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new StorageUnavailableError());
    tx.onabort = () => reject(new StorageUnavailableError());
  });
}

export async function getAllLetters(): Promise<LetterRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(LETTERS_STORE, 'readonly');
    } catch {
      reject(new StorageUnavailableError());
      return;
    }
    const request = tx.objectStore(LETTERS_STORE).getAll();
    request.onsuccess = () => resolve(request.result as LetterRecord[]);
    request.onerror = () => reject(new StorageUnavailableError());
  });
}

export async function getLetter(
  storageKey: string,
): Promise<LetterRecord | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(LETTERS_STORE, 'readonly');
    } catch {
      reject(new StorageUnavailableError());
      return;
    }
    const request = tx.objectStore(LETTERS_STORE).get(storageKey);
    request.onsuccess = () =>
      resolve(request.result as LetterRecord | undefined);
    request.onerror = () => reject(new StorageUnavailableError());
  });
}

export async function findLettersById(id: string): Promise<LetterRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(LETTERS_STORE, 'readonly');
    } catch {
      reject(new StorageUnavailableError());
      return;
    }
    const index = tx.objectStore(LETTERS_STORE).index('byId');
    const request = index.getAll(id);
    request.onsuccess = () => resolve(request.result as LetterRecord[]);
    request.onerror = () => reject(new StorageUnavailableError());
  });
}

export async function putLetter(record: LetterRecord): Promise<void> {
  const db = await openDb();
  let tx: IDBTransaction;
  try {
    tx = db.transaction(LETTERS_STORE, 'readwrite');
  } catch {
    throw new StorageUnavailableError();
  }
  const done = transactionDone(tx);
  try {
    tx.objectStore(LETTERS_STORE).put(record);
  } catch {
    try {
      tx.abort();
    } catch {
      // 이미 종료된 트랜잭션
    }
    throw new StorageUnavailableError();
  }
  await done;
}

export async function deleteLetter(storageKey: string): Promise<void> {
  const db = await openDb();
  let tx: IDBTransaction;
  try {
    tx = db.transaction(LETTERS_STORE, 'readwrite');
  } catch {
    throw new StorageUnavailableError();
  }
  const done = transactionDone(tx);
  try {
    tx.objectStore(LETTERS_STORE).delete(storageKey);
  } catch {
    try {
      tx.abort();
    } catch {
      // 이미 종료된 트랜잭션
    }
    throw new StorageUnavailableError();
  }
  await done;
}

export async function getSettings(): Promise<Settings | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(SETTINGS_STORE, 'readonly');
    } catch {
      reject(new StorageUnavailableError());
      return;
    }
    const request = tx.objectStore(SETTINGS_STORE).get(SETTINGS_KEY);
    request.onsuccess = () => resolve(request.result as Settings | undefined);
    request.onerror = () => reject(new StorageUnavailableError());
  });
}

export async function putSettings(settings: Settings): Promise<void> {
  const db = await openDb();
  let tx: IDBTransaction;
  try {
    tx = db.transaction(SETTINGS_STORE, 'readwrite');
  } catch {
    throw new StorageUnavailableError();
  }
  const done = transactionDone(tx);
  try {
    tx.objectStore(SETTINGS_STORE).put(settings, SETTINGS_KEY);
  } catch {
    try {
      tx.abort();
    } catch {
      // 이미 종료된 트랜잭션
    }
    throw new StorageUnavailableError();
  }
  await done;
}

export async function getAllLabels(): Promise<EncryptedLabelRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(LABELS_STORE, 'readonly');
    } catch {
      reject(new StorageUnavailableError());
      return;
    }
    const request = tx.objectStore(LABELS_STORE).getAll();
    request.onsuccess = () =>
      resolve(request.result as EncryptedLabelRecord[]);
    request.onerror = () => reject(new StorageUnavailableError());
  });
}

async function putLabelRecord(record: EncryptedLabelRecord): Promise<void> {
  const db = await openDb();
  let tx: IDBTransaction;
  try {
    tx = db.transaction(LABELS_STORE, 'readwrite');
  } catch {
    throw new StorageUnavailableError();
  }
  const done = transactionDone(tx);
  try {
    tx.objectStore(LABELS_STORE).put(record);
  } catch {
    try {
      tx.abort();
    } catch {
      // 이미 종료된 트랜잭션
    }
    throw new StorageUnavailableError();
  }
  await done;
}

export async function putLabel(record: EncryptedLabelRecord): Promise<void> {
  await putLabelRecord(record);
}

export async function deleteLabel(storageKey: string): Promise<void> {
  const db = await openDb();
  let tx: IDBTransaction;
  try {
    tx = db.transaction(LABELS_STORE, 'readwrite');
  } catch {
    throw new StorageUnavailableError();
  }
  const done = transactionDone(tx);
  try {
    tx.objectStore(LABELS_STORE).delete(storageKey);
  } catch {
    try {
      tx.abort();
    } catch {
      // 이미 종료된 트랜잭션
    }
    throw new StorageUnavailableError();
  }
  await done;
}

function isCryptoKeyLike(value: unknown): value is CryptoKey {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as CryptoKey).type === 'secret' &&
    typeof (value as CryptoKey).algorithm === 'object' &&
    Array.isArray((value as CryptoKey).usages)
  );
}

async function readMeta(db: IDBDatabase, key: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(META_STORE, 'readonly');
    } catch {
      reject(new StorageUnavailableError());
      return;
    }
    const request = tx.objectStore(META_STORE).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new StorageUnavailableError());
  });
}

async function writeMeta(
  db: IDBDatabase,
  key: string,
  value: unknown,
): Promise<void> {
  let tx: IDBTransaction;
  try {
    tx = db.transaction(META_STORE, 'readwrite');
  } catch {
    throw new StorageUnavailableError();
  }
  const done = transactionDone(tx);
  try {
    tx.objectStore(META_STORE).put(value, key);
  } catch {
    try {
      tx.abort();
    } catch {
      // 이미 종료된 트랜잭션
    }
    throw new StorageUnavailableError();
  }
  await done;
}

/**
 * 카드 별명 암호화에만 쓰는 기기 로컬 키를 가져오거나 만든다.
 * 추출 불가능한 대칭키(AES-GCM)를 IndexedDB에 구조화 복제로 저장한다.
 */
export function getDeviceKey(): Promise<CryptoKey> {
  if (deviceKeyPromise) return deviceKeyPromise;

  deviceKeyPromise = (async () => {
    const db = await openDb();
    const existing = await readMeta(db, DEVICE_KEY_ID);
    if (isCryptoKeyLike(existing)) return existing;

    const cryptoApi = globalThis.crypto;
    if (!cryptoApi?.subtle) {
      throw new StorageUnavailableError(
        '카드 별명을 암호화할 수 없어요. HTTPS 또는 localhost에서 열어 주세요.',
      );
    }

    const key = await cryptoApi.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    await writeMeta(db, DEVICE_KEY_ID, key);
    return key;
  })().catch((error: unknown) => {
    deviceKeyPromise = null;
    throw error instanceof StorageUnavailableError
      ? error
      : new StorageUnavailableError('카드 별명을 저장할 기기 키를 만들지 못했어요.');
  });

  return deviceKeyPromise;
}

export async function closeDb(): Promise<void> {
  const pending = dbPromise;
  dbPromise = null;
  deviceKeyPromise = null;
  if (!pending) return;
  try {
    const db = await pending;
    db.close();
  } catch {
    // 열지 못한 DB는 닫을 것도 없다.
  }
}
