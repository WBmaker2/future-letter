import { DecryptError } from '../crypto/errors';
import { openLetter, sealLetter } from '../crypto/letter-crypto';
import { MESSAGES } from '../data/messages';
import { MAX_FILE_BYTES, MAX_RECIPIENT } from '../domain/constants';
import {
  countChars,
  finalizeSingleLine,
  formatDateTimeDot,
  parseLetterPayload,
} from '../domain/letter';
import {
  LetterFileError,
  parseLetterFileText,
  serializeLetterFile,
  validateLetterFile,
} from '../domain/schema';
import type {
  LastSealed,
  LetterPayload,
  LetterRecord,
  SealedLetter,
  Settings,
} from '../domain/types';
import { isTheme } from '../domain/types';
import { clearDraft } from '../storage/draft';
import {
  deleteLetter,
  getAllLetters,
  getSettings,
  putLetter,
  putSettings,
  StorageUnavailableError,
} from '../storage/idb';
import { DEFAULT_SETTINGS, getState, setState } from './store';

export interface ImportResult {
  record: LetterRecord;
  persisted: boolean;
  warning: string | null;
}

export interface OpenResult {
  payload: LetterPayload;
  record: LetterRecord;
}

export interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const sessionPayloads = new Map<string, LetterPayload>();
let installPromptEvent: InstallPromptEvent | null = null;
let applyUpdateHandler: (() => void) | null = null;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeSettings(raw: unknown): Settings {
  if (!isPlainObject(raw)) return { ...DEFAULT_SETTINGS };

  const theme = isTheme(raw.theme) ? raw.theme : DEFAULT_SETTINGS.theme;
  const recipient =
    typeof raw.lastRecipient === 'string'
      ? finalizeSingleLine(raw.lastRecipient)
      : '';
  const lastRecipient =
    recipient && countChars(recipient) <= MAX_RECIPIENT
      ? recipient
      : DEFAULT_SETTINGS.lastRecipient;

  return {
    theme,
    lastRecipient,
    installDismissed: raw.installDismissed === true,
  };
}

function normalizeRecord(raw: unknown): LetterRecord | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.storageKey !== 'string' ||
    raw.storageKey.length === 0 ||
    typeof raw.addedAt !== 'number' ||
    !Number.isFinite(raw.addedAt) ||
    (raw.source !== 'local' && raw.source !== 'imported')
  ) {
    return null;
  }
  if (
    raw.openedAt !== undefined &&
    (typeof raw.openedAt !== 'number' || !Number.isFinite(raw.openedAt))
  ) {
    return null;
  }

  let sealed: SealedLetter;
  try {
    sealed = validateLetterFile(raw);
  } catch {
    return null;
  }

  return {
    ...sealed,
    storageKey: raw.storageKey,
    addedAt: raw.addedAt,
    ...(raw.openedAt !== undefined ? { openedAt: raw.openedAt } : {}),
    source: raw.source,
  };
}

export async function initApp(): Promise<void> {
  let settings: Settings = { ...DEFAULT_SETTINGS };
  let records: LetterRecord[] = [];
  let storageAvailable = true;
  let storageMessage: string | null = null;

  try {
    const [storedSettings, storedRecords] = await Promise.all([
      getSettings(),
      getAllLetters(),
    ]);
    settings = normalizeSettings(storedSettings);
    records = storedRecords
      .map(normalizeRecord)
      .filter((record): record is LetterRecord => record !== null);
  } catch {
    storageAvailable = false;
    storageMessage = MESSAGES.storageUnavailable;
  }

  setState({
    settings,
    records,
    storageAvailable,
    storageMessage,
    installAvailable:
      Boolean(installPromptEvent) && !settings.installDismissed,
  });
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  const next: Settings = { ...getState().settings, ...patch };
  setState({ settings: next });
  try {
    await putSettings(next);
  } catch {
    // 설정 저장 실패는 편지 기능을 막지 않는다.
  }
}

function upsertRecord(record: LetterRecord): void {
  const records = getState().records.filter(
    (item) => item.storageKey !== record.storageKey,
  );
  records.push(record);
  setState({ records });
}

function removeRecord(storageKey: string): void {
  setState({
    records: getState().records.filter((item) => item.storageKey !== storageKey),
  });
}

function createLocalKey(prefix: 'sk' | 'tmp'): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return `${prefix}_${cryptoApi.randomUUID()}`;
  }
  const random =
    Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `${prefix}_${random}`;
}

export function isTransientRecord(record: Pick<LetterRecord, 'storageKey'>): boolean {
  return record.storageKey.startsWith('tmp_');
}

export function getAllRecords(): LetterRecord[] {
  return getState().records;
}

export function getRecord(storageKey: string): LetterRecord | undefined {
  return getState().records.find((record) => record.storageKey === storageKey);
}

export function findDuplicates(id: string): LetterRecord[] {
  return getState()
    .records.filter((record) => record.id === id)
    .sort((a, b) => a.addedAt - b.addedAt);
}

export function getSessionPayload(storageKey: string): LetterPayload | undefined {
  return sessionPayloads.get(storageKey);
}

export function setSessionPayload(
  storageKey: string,
  payload: LetterPayload,
): void {
  sessionPayloads.set(storageKey, payload);
}

export function clearSessionPayload(storageKey: string): void {
  sessionPayloads.delete(storageKey);
}

export function clearAllSessionPayloads(): void {
  sessionPayloads.clear();
}

function downloadBlob(filename: string, content: string | Blob, mime: string): void {
  if (typeof document === 'undefined') return;
  const blob =
    content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadSealed(sealed: SealedLetter): void {
  const content = serializeLetterFile(sealed);
  downloadBlob(
    `future-letter_${sealed.id}.fletter`,
    content,
    'application/json',
  );
}

export async function readAndValidateFile(file: File): Promise<SealedLetter> {
  if (file.size > MAX_FILE_BYTES) {
    throw new LetterFileError(
      'TOO_LARGE',
      '파일이 너무 커요. 1MB 이하의 .fletter 파일만 가져올 수 있어요.',
    );
  }

  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new LetterFileError(
      'INVALID_JSON',
      '파일을 읽지 못했어요. 다시 시도해 주세요.',
    );
  }
  return parseLetterFileText(text);
}

export async function sealCurrent(
  payload: LetterPayload,
  password: string,
  openAt: Date,
  keepLocal: boolean,
  now = new Date(),
): Promise<LastSealed> {
  const normalizedPayload = parseLetterPayload(payload);
  const sealed = await sealLetter(normalizedPayload, password, openAt, now);

  let stored = false;
  let storageWarning: string | null = null;

  if (keepLocal) {
    const record: LetterRecord = {
      ...sealed,
      storageKey: sealed.id,
      addedAt: now.getTime(),
      source: 'local',
    };

    if (getState().storageAvailable) {
      try {
        await putLetter(record);
        upsertRecord(record);
        stored = true;
      } catch {
        storageWarning = MESSAGES.storageWarning;
        setState({
          storageAvailable: false,
          storageMessage: MESSAGES.storageUnavailable,
        });
      }
    } else {
      storageWarning = MESSAGES.storageWarning;
    }
  }

  await updateSettings({
    theme: normalizedPayload.theme,
    lastRecipient: normalizedPayload.recipient,
  });

  const lastSealed: LastSealed = {
    sealed,
    payload: normalizedPayload,
    stored,
    keepLocal,
    storageWarning,
  };
  setState({ lastSealed });

  try {
    downloadSealed(sealed);
  } catch {
    // 자동 다운로드가 막히면 완료 화면의 재다운로드 버튼으로 다시 시도한다.
  }
  clearDraft();

  return lastSealed;
}

export async function importRecord(
  sealedInput: SealedLetter,
  choice: 'first' | 'overwrite' | 'copy',
  overwriteStorageKey?: string,
): Promise<ImportResult> {
  const state = getState();
  const sealed = validateLetterFile(sealedInput);

  let storageKey: string;
  if (choice === 'copy') {
    storageKey = createLocalKey('sk');
  } else if (choice === 'overwrite') {
    const target =
      state.records.find((record) => record.storageKey === overwriteStorageKey) ??
      state.records.find((record) => record.id === sealed.id);
    if (!target) return importRecord(sealed, 'first');
    storageKey = target.storageKey;
  } else {
    storageKey = state.records.some(
      (record) => record.storageKey === sealed.id,
    )
      ? createLocalKey('sk')
      : sealed.id;
  }

  const baseRecord: LetterRecord = {
    ...sealed,
    storageKey,
    addedAt: Date.now(),
    source: 'imported',
  };

  const canPersist = state.storageAvailable && !storageKey.startsWith('tmp_');
  if (canPersist) {
    try {
      await putLetter(baseRecord);
      upsertRecord(baseRecord);
      clearSessionPayload(storageKey);
      return { record: baseRecord, persisted: true, warning: null };
    } catch {
      setState({
        storageAvailable: false,
        storageMessage: MESSAGES.storageUnavailable,
      });
    }
  }

  if (choice === 'overwrite' && !storageKey.startsWith('tmp_')) {
    throw new StorageUnavailableError(
      '덮어쓰지 못했어요. 이 브라우저의 저장소를 사용할 수 없어요.',
    );
  }

  const tmpKey = storageKey.startsWith('tmp_')
    ? storageKey
    : createLocalKey('tmp');
  const record: LetterRecord = { ...baseRecord, storageKey: tmpKey };
  upsertRecord(record);
  clearSessionPayload(tmpKey);
  return { record, persisted: false, warning: MESSAGES.transientRecord };
}

export async function openRecord(
  record: LetterRecord,
  password: string,
): Promise<OpenResult> {
  const payload = await openLetter(record, password);
  let updated = record;

  if (record.openedAt === undefined) {
    updated = { ...record, openedAt: Date.now() };
    if (!isTransientRecord(record)) {
      try {
        await putLetter(updated);
      } catch {
        setState({
          storageAvailable: false,
          storageMessage: MESSAGES.storageUnavailable,
        });
      }
    }
    upsertRecord(updated);
  }

  setSessionPayload(record.storageKey, payload);
  return { payload, record: updated };
}

export async function deleteRecord(storageKey: string): Promise<void> {
  const record = getRecord(storageKey);
  if (!record) return;

  if (!isTransientRecord(record)) {
    try {
      await deleteLetter(storageKey);
    } catch {
      setState({
        storageAvailable: false,
        storageMessage: MESSAGES.storageUnavailable,
      });
      throw new StorageUnavailableError(MESSAGES.deleteFailed);
    }
  }

  removeRecord(storageKey);
  clearSessionPayload(storageKey);
}

export function exportText(record: LetterRecord, payload: LetterPayload): void {
  const created = new Date(record.createdAt);
  const open = new Date(record.openAt);
  const content = [
    '미래의 나에게',
    '',
    `받는 사람: ${payload.recipient}`,
    `제목: ${payload.title || '제목 없음'}`,
    `봉인일: ${formatDateTimeDot(created)}`,
    `열람일: ${formatDateTimeDot(open)}`,
    '',
    '---',
    '',
    payload.body,
    '',
  ].join('\n');

  downloadBlob(
    `future-letter_${record.id}.txt`,
    `\uFEFF${content}`,
    'text/plain;charset=utf-8',
  );
}

export function setUpdateAvailable(value: boolean): void {
  setState({ updateAvailable: value });
}

export function registerUpdateHandler(handler: () => void): void {
  applyUpdateHandler = handler;
}

export function applyUpdate(): void {
  applyUpdateHandler?.();
}

export function setInstallPrompt(event: InstallPromptEvent | null): void {
  installPromptEvent = event;
  setState({
    installAvailable:
      Boolean(event) && !getState().settings.installDismissed,
  });
}

export async function promptInstall(): Promise<
  'accepted' | 'dismissed' | 'unavailable'
> {
  const event = installPromptEvent;
  if (!event) return 'unavailable';
  installPromptEvent = null;
  setState({ installAvailable: false });
  try {
    await event.prompt();
    const choice = await event.userChoice;
    return choice.outcome;
  } catch {
    return 'dismissed';
  }
}

export async function dismissInstall(): Promise<void> {
  installPromptEvent = null;
  setState({ installAvailable: false });
  await updateSettings({ installDismissed: true });
}

export function isDecryptError(error: unknown): error is DecryptError {
  return error instanceof DecryptError;
}
