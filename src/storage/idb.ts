import {
  DB_NAME,
  DB_VERSION,
  LETTERS_STORE,
  SETTINGS_KEY,
  SETTINGS_STORE,
} from '../domain/constants';
import type { LetterRecord, Settings } from '../domain/types';

export class StorageUnavailableError extends Error {
  constructor(
    message = '이 브라우저의 저장소를 사용할 수 없어요. 파일로만 보관해 주세요.',
  ) {
    super(message);
    this.name = 'StorageUnavailableError';
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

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
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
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

export async function closeDb(): Promise<void> {
  const pending = dbPromise;
  dbPromise = null;
  if (!pending) return;
  try {
    const db = await pending;
    db.close();
  } catch {
    // 열지 못한 DB는 닫을 것도 없다.
  }
}
