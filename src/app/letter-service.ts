import { CryptoUnavailableError, DecryptError } from '../crypto/errors';
import { getFileFingerprint } from '../crypto/fingerprint';
import { decryptCardLabel, encryptCardLabel } from '../crypto/label-crypto';
import { openLetterAuto, sealLetterV2 } from '../crypto/letter-crypto-v2';
import { MESSAGES } from '../data/messages';
import { parseBundleText, serializeBundle } from '../domain/bundle';
import { buildOpenEventIcs, getCalendarFileName } from '../domain/calendar';
import {
  DB_NAME,
  MAX_BUNDLE_FILE_BYTES,
  MAX_LABEL,
  MAX_RECIPIENT,
  MAX_V2_FILE_BYTES,
} from '../domain/constants';
import {
  countChars,
  finalizeSingleLine,
  formatDateDash,
  formatDateTimeDot,
  getLetterFileBaseName,
  getSealCode,
  parseLetterPayload,
} from '../domain/letter';
import {
  LetterFileError,
  parseLetterFileText,
  serializeLetterFile,
  validateLetterFile,
} from '../domain/schema';
import type {
  DecryptedAttachment,
  LastSealed,
  LetterPayload,
  LetterRecord,
  OpenCredentials,
  SealOptions,
  SealedLetter,
  Settings,
} from '../domain/types';
import { isReadingTheme, isTheme } from '../domain/types';
import { clearDraft } from '../storage/draft';
import {
  closeDb,
  deleteLabel,
  deleteLetter,
  getAllLabels,
  getAllLetters,
  getDeviceKey,
  getSettings,
  putLabel,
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

export interface BundleImportResult {
  imported: number;
  skipped: number;
  persisted: number;
  transient: number;
}

export interface OpenResult {
  payload: LetterPayload;
  record: LetterRecord;
  attachments: DecryptedAttachment[];
}

export interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const sessionPayloads = new Map<string, LetterPayload>();
const sessionAttachments = new Map<string, DecryptedAttachment[]>();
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

  const lastBackupAt =
    typeof raw.lastBackupAt === 'number' && Number.isFinite(raw.lastBackupAt)
      ? raw.lastBackupAt
      : null;

  return {
    theme,
    lastRecipient,
    installDismissed: raw.installDismissed === true,
    sharedDeviceMode: raw.sharedDeviceMode === true,
    readingTheme: isReadingTheme(raw.readingTheme)
      ? raw.readingTheme
      : DEFAULT_SETTINGS.readingTheme,
    lastBackupAt,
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

async function loadLabels(): Promise<Record<string, string>> {
  const records = await getAllLabels();
  if (records.length === 0) return {};

  const labels: Record<string, string> = {};
  try {
    const key = await getDeviceKey();
    for (const record of records) {
      try {
        labels[record.storageKey] = await decryptCardLabel(key, record);
      } catch {
        // 복호화할 수 없는 별명은 조용히 건너뛴다.
      }
    }
  } catch {
    // 기기 키를 만들 수 없으면 별명 없이 동작한다.
  }
  return labels;
}

export async function initApp(): Promise<void> {
  let settings: Settings = { ...DEFAULT_SETTINGS };
  let records: LetterRecord[] = [];
  let labels: Record<string, string> = {};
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
    try {
      labels = await loadLabels();
    } catch {
      labels = {};
    }
  } catch {
    storageAvailable = false;
    storageMessage = MESSAGES.storageUnavailable;
  }

  setState({
    settings,
    records,
    labels,
    storageAvailable,
    storageMessage,
    installAvailable:
      Boolean(installPromptEvent) && !settings.installDismissed,
  });
  void refreshStorageStatus(false);
}

export async function refreshStorageStatus(
  requestPersist = false,
): Promise<void> {
  let persisted: boolean | null = null;
  let usage: number | null = null;
  let quota: number | null = null;

  const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (storage) {
    try {
      if (requestPersist && typeof storage.persist === 'function') {
        persisted = await storage.persist();
      } else if (typeof storage.persisted === 'function') {
        persisted = await storage.persisted();
      }
    } catch {
      persisted = null;
    }
    try {
      if (typeof storage.estimate === 'function') {
        const estimate = await storage.estimate();
        usage = typeof estimate.usage === 'number' ? estimate.usage : null;
        quota = typeof estimate.quota === 'number' ? estimate.quota : null;
      }
    } catch {
      usage = null;
      quota = null;
    }
  }

  setState({
    storagePersisted: persisted,
    storageUsage: usage,
    storageQuota: quota,
  });
}

export function canRequestPersistentStorage(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.storage?.persist === 'function'
  );
}

export async function requestPersistentStorage(): Promise<boolean | null> {
  if (!canRequestPersistentStorage()) {
    await refreshStorageStatus(false);
    return null;
  }
  await refreshStorageStatus(true);
  return getState().storagePersisted;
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

export function getSessionAttachments(
  storageKey: string,
): DecryptedAttachment[] {
  return sessionAttachments.get(storageKey) ?? [];
}

export function setSessionPayload(
  storageKey: string,
  payload: LetterPayload,
  attachments: DecryptedAttachment[] = [],
): void {
  sessionPayloads.set(storageKey, payload);
  if (attachments.length > 0) sessionAttachments.set(storageKey, attachments);
  else sessionAttachments.delete(storageKey);
}

export function clearSessionPayload(storageKey: string): void {
  sessionPayloads.delete(storageKey);
  sessionAttachments.delete(storageKey);
}

export function clearAllSessionPayloads(): void {
  sessionPayloads.clear();
  sessionAttachments.clear();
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
    `${getLetterFileBaseName(sealed)}.fletter`,
    content,
    'application/json',
  );
}

export function downloadCalendarInvite(
  sealed: Pick<SealedLetter, 'id' | 'openAt'>,
): void {
  const content = buildOpenEventIcs(sealed);
  downloadBlob(
    getCalendarFileName(sealed),
    content,
    'text/calendar;charset=utf-8',
  );
}

export function downloadKeySheet(
  sealed: Pick<SealedLetter, 'id' | 'openAt'>,
  recoveryCode: string | null,
  guardianCode: string | null,
): void {
  if (!recoveryCode && !guardianCode) return;
  const openAt = new Date(sealed.openAt);
  const lines = [
    '미래의 나에게 — 복구·보관자 키 메모',
    '',
    `봉인 번호: No. ${getSealCode(sealed.id)}`,
    `열람일: ${formatDateTimeDot(openAt)}`,
    `ID: ${sealed.id}`,
    '',
  ];
  if (recoveryCode) {
    lines.push(
      '[복구 코드]',
      recoveryCode,
      '→ 비밀번호를 잊었을 때 이 코드로 편지를 열 수 있어요. .fletter 파일과 따로 보관하세요.',
      '',
    );
  }
  if (guardianCode) {
    lines.push(
      '[보관자 키]',
      guardianCode,
      '→ 믿을 수 있는 보관자(교사·부모 등)에게 전달하세요. 열람일 전에는 건네지 않는 약속이 필요해요.',
      '',
    );
  }
  lines.push(
    '이 메모에는 편지 본문이 없습니다. 하지만 키를 가진 사람은 파일을 열 수 있으니 안전한 곳에 보관하세요.',
  );
  downloadBlob(
    `future-letter-keys_${formatDateDash(openAt)}_${getSealCode(sealed.id)}.txt`,
    `\uFEFF${lines.join('\n')}\n`,
    'text/plain;charset=utf-8',
  );
}

export async function readAndValidateFile(file: File): Promise<SealedLetter> {
  if (file.size > MAX_V2_FILE_BYTES) {
    throw new LetterFileError(
      'TOO_LARGE',
      '파일이 너무 커요. 8MB 이하의 .fletter 파일만 가져올 수 있어요.',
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

export async function readBundleFileText(file: File): Promise<string> {
  if (file.size > MAX_BUNDLE_FILE_BYTES) {
    throw new LetterFileError(
      'BUNDLE_TOO_LARGE',
      '백업 파일이 너무 커요. 20MB 이하의 .fletters 파일만 가져올 수 있어요.',
    );
  }
  try {
    return await file.text();
  } catch {
    throw new LetterFileError(
      'INVALID_JSON',
      '백업 파일을 읽지 못했어요. 다시 시도해 주세요.',
    );
  }
}

export async function sealCurrent(
  payload: LetterPayload,
  password: string,
  openAt: Date,
  keepLocal: boolean,
  now = new Date(),
  options: SealOptions = {},
): Promise<LastSealed> {
  const attachmentMetas = options.attachments?.map(
    ({ id, kind, mime, name, size }) => ({ id, kind, mime, name, size }),
  );
  const normalizedPayload = parseLetterPayload({
    ...payload,
    ...(attachmentMetas && attachmentMetas.length > 0
      ? { attachments: attachmentMetas }
      : {}),
  });
  const { sealed, recoveryCode, guardianCode } = await sealLetterV2(
    normalizedPayload,
    password,
    openAt,
    options,
    now,
  );

  let fingerprint = '';
  try {
    fingerprint = await getFileFingerprint(sealed);
  } catch {
    fingerprint = '';
  }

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
        void refreshStorageStatus(true);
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
    fingerprint,
    recoveryCode,
    guardianCode,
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
      void refreshStorageStatus(true);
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
  credentials: string | OpenCredentials,
): Promise<OpenResult> {
  const opened = await openLetterAuto(record, credentials);
  const payload = opened.payload;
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

  setSessionPayload(record.storageKey, payload, opened.attachments);
  return { payload, record: updated, attachments: opened.attachments };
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
    try {
      await deleteLabel(storageKey);
    } catch {
      // 별명 삭제 실패는 편지 삭제를 막지 않는다.
    }
  }

  removeRecord(storageKey);
  clearSessionPayload(storageKey);
  const labels = { ...getState().labels };
  delete labels[storageKey];
  setState({ labels });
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
    ...(payload.attachments?.length
      ? [
          `첨부: ${payload.attachments
            .map((item) => (item.kind === 'image' ? '사진 1장' : '음성 1개'))
            .join(', ')} (파일은 앱의 읽기 화면에서 저장할 수 있어요)`,
        ]
      : []),
    '',
    '---',
    '',
    payload.body,
    '',
  ].join('\n');

  downloadBlob(
    `${getLetterFileBaseName(record)}.txt`,
    `\uFEFF${content}`,
    'text/plain;charset=utf-8',
  );
}

export function exportBundle(): void {
  const records = getState().records;
  if (records.length === 0) {
    throw new Error('백업할 편지가 없어요.');
  }
  const now = new Date();
  const content = serializeBundle(
    records.map((record) => validateLetterFile(record)),
    now,
  );
  downloadBlob(
    `future-letter-backup_${formatDateDash(now)}.fletters`,
    content,
    'application/json',
  );
  void updateSettings({ lastBackupAt: now.getTime() });
}

export async function importBundleText(
  text: string,
): Promise<BundleImportResult> {
  const letters = parseBundleText(text);
  let imported = 0;
  let skipped = 0;
  let persisted = 0;
  let transient = 0;
  const seen = new Set<string>();

  for (const sealed of letters) {
    if (
      seen.has(sealed.id) ||
      getState().records.some((record) => record.id === sealed.id)
    ) {
      skipped += 1;
      seen.add(sealed.id);
      continue;
    }
    seen.add(sealed.id);
    const result = await importRecord(sealed, 'first');
    imported += 1;
    if (result.persisted) persisted += 1;
    else transient += 1;
  }

  return { imported, skipped, persisted, transient };
}

export async function setCardLabel(
  storageKey: string,
  rawLabel: string,
): Promise<string> {
  const record = getRecord(storageKey);
  if (!record) throw new Error('편지를 찾을 수 없어요.');

  const label = finalizeSingleLine(rawLabel);
  if (countChars(label) > MAX_LABEL) {
    throw new Error(`별명은 ${MAX_LABEL}자 이하로 적어 주세요.`);
  }
  if (!label) {
    await clearCardLabel(storageKey);
    return '';
  }

  if (isTransientRecord(record)) {
    setState({ labels: { ...getState().labels, [storageKey]: label } });
    return label;
  }

  if (!getState().storageAvailable) {
    throw new StorageUnavailableError(
      '별명을 저장하려면 이 브라우저의 저장소가 필요해요. 지금은 파일로만 보관 중이에요.',
    );
  }

  try {
    const key = await getDeviceKey();
    const encrypted = await encryptCardLabel(key, label);
    await putLabel({ storageKey, ...encrypted });
  } catch (error) {
    if (error instanceof CryptoUnavailableError) throw error;
    setState({
      storageAvailable: false,
      storageMessage: MESSAGES.storageUnavailable,
    });
    throw new StorageUnavailableError(
      '별명을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.',
    );
  }

  setState({ labels: { ...getState().labels, [storageKey]: label } });
  return label;
}

export async function clearCardLabel(storageKey: string): Promise<void> {
  if (!storageKey.startsWith('tmp_')) {
    try {
      await deleteLabel(storageKey);
    } catch {
      throw new StorageUnavailableError(
        '별명을 지우지 못했어요. 잠시 후 다시 시도해 주세요.',
      );
    }
  }
  const labels = { ...getState().labels };
  delete labels[storageKey];
  setState({ labels });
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

export async function wipeAllData(): Promise<void> {
  clearAllSessionPayloads();
  clearDraft();
  await closeDb();

  await new Promise<void>((resolve, reject) => {
    const idb = globalThis.indexedDB;
    if (!idb) {
      resolve();
      return;
    }
    const request = idb.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () =>
      reject(
        new StorageUnavailableError(
          '이 기기의 데이터를 지우지 못했어요. 잠시 후 다시 시도해 주세요.',
        ),
      );
    request.onblocked = () =>
      reject(
        new StorageUnavailableError(
          '다른 탭에서 앱을 사용 중이에요. 다른 탭을 닫고 다시 시도해 주세요.',
        ),
      );
  });

  setState({
    records: [],
    labels: {},
    settings: { ...DEFAULT_SETTINGS },
    storageAvailable: true,
    storageMessage: null,
    storagePersisted: null,
    storageUsage: null,
    storageQuota: null,
    lastSealed: null,
    installAvailable: false,
  });
  void refreshStorageStatus(false);
}

export function isDecryptError(error: unknown): error is DecryptError {
  return error instanceof DecryptError;
}
