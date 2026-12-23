import {
  DEFAULT_THEME,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_NAME,
  MAX_ATTACHMENTS,
  MAX_BODY,
  MAX_OPEN_YEARS,
  MAX_RECIPIENT,
  MAX_TITLE,
  MIN_OPEN_OFFSET_MS,
} from './constants';
import type {
  AttachmentMeta,
  LetterPayload,
  LetterRecord,
  LetterStatus,
  PayloadFieldErrors,
  SealedLetter,
  Theme,
} from './types';
import { isTheme } from './types';

export class PayloadValidationError extends Error {
  constructor(message = '편지 내용이 올바르지 않아요.') {
    super(message);
    this.name = 'PayloadValidationError';
  }
}

export function normalizeNfc(value: string): string {
  return value.normalize('NFC');
}

export function countChars(value: string): number {
  return [...normalizeNfc(value)].length;
}

export function limitChars(
  value: string,
  max: number,
): { value: string; truncated: boolean } {
  const normalized = normalizeNfc(value);
  const chars = [...normalized];
  if (chars.length <= max) return { value: normalized, truncated: false };
  return { value: chars.slice(0, max).join(''), truncated: true };
}

export function stripLineBreaks(value: string): string {
  return normalizeNfc(value).replace(/[\r\n\t]+/g, ' ');
}

export function finalizeSingleLine(value: string): string {
  return normalizeNfc(value)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[ \u00a0]{2,}/g, ' ')
    .trim();
}

export function addYearsClamped(date: Date, years: number): Date {
  const targetYear = date.getFullYear() + years;
  const month = date.getMonth();
  const lastDay = new Date(targetYear, month + 1, 0).getDate();
  const result = new Date(
    targetYear,
    month,
    1,
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  );
  result.setDate(Math.min(date.getDate(), lastDay));
  return result;
}

export function addMonthsClamped(date: Date, months: number): Date {
  const target = new Date(
    date.getFullYear(),
    date.getMonth() + months,
    1,
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  );
  const lastDay = new Date(
    target.getFullYear(),
    target.getMonth() + 1,
    0,
  ).getDate();
  target.setDate(Math.min(date.getDate(), lastDay));
  return target;
}

export function dateAtNine(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    9,
    0,
    0,
    0,
  );
}

export function defaultOpenAt(now: Date): Date {
  return addYearsClamped(dateAtNine(now), 1);
}

export interface SealDatePreset {
  id: '6m' | '1y' | '3y';
  label: string;
  date: Date;
}

export function getSealDatePresets(now: Date): SealDatePreset[] {
  const base = dateAtNine(now);
  return [
    { id: '1y', label: '1년 뒤', date: addYearsClamped(base, 1) },
    { id: '6m', label: '6개월 뒤', date: addMonthsClamped(base, 6) },
    { id: '3y', label: '3년 뒤', date: addYearsClamped(base, 3) },
  ];
}

export function validateOpenAt(openAt: Date, now: Date): string | null {
  if (Number.isNaN(openAt.getTime())) {
    return '열람 날짜와 시각을 다시 골라 주세요.';
  }

  const minTime = now.getTime() + MIN_OPEN_OFFSET_MS;
  const maxTime = addYearsClamped(now, MAX_OPEN_YEARS).getTime();

  if (openAt.getTime() < minTime) {
    return '열람일은 지금부터 1분 뒤 이후로 정해 주세요.';
  }
  if (openAt.getTime() > maxTime) {
    return `열람일은 지금부터 ${MAX_OPEN_YEARS}년 안으로 정해 주세요.`;
  }
  return null;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function toDatetimeLocalValue(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(
    date.getHours(),
  )}:${pad2(date.getMinutes())}`;
}

export function fromDatetimeLocalValue(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hours = Number(match[4]);
  const minutes = Number(match[5]);
  const seconds = match[6] ? Number(match[6]) : 0;

  const date = new Date(year, month - 1, day, hours, minutes, seconds, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hours ||
    date.getMinutes() !== minutes ||
    date.getSeconds() !== seconds
  ) {
    return null;
  }
  return date;
}

export function calendarDaysUntil(openAt: Date, now: Date): number {
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const openUtc = Date.UTC(openAt.getFullYear(), openAt.getMonth(), openAt.getDate());
  return Math.round((openUtc - todayUtc) / 86_400_000);
}

export function formatDday(openAt: Date, now: Date): string {
  if (Number.isNaN(openAt.getTime())) return '날짜 확인 필요';
  const days = calendarDaysUntil(openAt, now);
  return days <= 0 ? '오늘 열 수 있어요' : `D-${days}`;
}

export function getLetterStatus(
  record: Pick<LetterRecord, 'openAt' | 'openedAt'>,
  now: Date,
): LetterStatus {
  const openTime = Date.parse(record.openAt);
  if (!Number.isFinite(openTime) || now.getTime() < openTime) return 'sealed';
  if (record.openedAt !== undefined) return 'opened';
  return 'available';
}

const ATTACHMENT_MIME_BY_KIND: Record<AttachmentMeta['kind'], readonly string[]> = {
  image: ['image/jpeg'],
  audio: ['audio/webm', 'audio/ogg', 'audio/mp4'],
};

export function validateAttachmentMetaList(raw: unknown): AttachmentMeta[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_ATTACHMENTS) {
    throw new PayloadValidationError('첨부 정보가 올바르지 않아요.');
  }
  const ids = new Set<string>();
  const kinds = new Set<string>();
  const result: AttachmentMeta[] = [];

  for (const item of raw) {
    if (!isPlainObject(item)) {
      throw new PayloadValidationError('첨부 정보가 올바르지 않아요.');
    }
    const { id, kind, mime, name, size } = item;
    if (typeof id !== 'string' || !/^at_[A-Za-z0-9-]{8,64}$/.test(id) || ids.has(id)) {
      throw new PayloadValidationError('첨부 정보가 올바르지 않아요.');
    }
    ids.add(id);
    if (kind !== 'image' && kind !== 'audio') {
      throw new PayloadValidationError('첨부 종류가 올바르지 않아요.');
    }
    if (kinds.has(kind)) {
      throw new PayloadValidationError('사진은 한 장, 음성은 한 개까지 첨부할 수 있어요.');
    }
    kinds.add(kind);
    if (typeof mime !== 'string' || !ATTACHMENT_MIME_BY_KIND[kind].includes(mime)) {
      throw new PayloadValidationError('첨부 파일 형식이 올바르지 않아요.');
    }
    if (typeof name !== 'string') {
      throw new PayloadValidationError('첨부 이름이 올바르지 않아요.');
    }
    const safeName = finalizeSingleLine(name);
    if (!safeName || countChars(safeName) > MAX_ATTACHMENT_NAME) {
      throw new PayloadValidationError(
        `첨부 이름은 ${MAX_ATTACHMENT_NAME}자 이하로 적어 주세요.`,
      );
    }
    if (
      typeof size !== 'number' ||
      !Number.isInteger(size) ||
      size <= 0 ||
      size > MAX_ATTACHMENT_BYTES
    ) {
      throw new PayloadValidationError('첨부 파일 크기가 허용 범위를 넘었어요.');
    }
    result.push({ id, kind, mime, name: safeName, size });
  }
  return result;
}

export function validatePayloadForSeal(payload: LetterPayload): PayloadFieldErrors {
  const errors: PayloadFieldErrors = {};
  const recipient = finalizeSingleLine(payload.recipient);
  const title = finalizeSingleLine(payload.title);
  const body = normalizeNfc(payload.body);

  if (!recipient) {
    errors.recipient = '받는 사람을 적어 주세요.';
  } else if (countChars(recipient) > MAX_RECIPIENT) {
    errors.recipient = `받는 사람은 ${MAX_RECIPIENT}자 이하로 적어 주세요.`;
  }

  if (countChars(title) > MAX_TITLE) {
    errors.title = `제목은 ${MAX_TITLE}자 이하로 적어 주세요.`;
  }

  if (!body.trim()) {
    errors.body = '편지 내용을 적어 주세요.';
  } else if (countChars(body) > MAX_BODY) {
    errors.body = `편지 내용은 ${MAX_BODY.toLocaleString('ko-KR')}자 이하로 적어 주세요.`;
  }

  if (!isTheme(payload.theme)) {
    errors.theme = '편지지 테마를 다시 골라 주세요.';
  }

  try {
    validateAttachmentMetaList(payload.attachments);
  } catch (error) {
    errors.attachments =
      error instanceof Error ? error.message : '첨부 정보가 올바르지 않아요.';
  }

  return errors;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseLetterPayload(raw: unknown): LetterPayload {
  if (!isPlainObject(raw)) throw new PayloadValidationError();
  if (
    typeof raw.recipient !== 'string' ||
    typeof raw.title !== 'string' ||
    typeof raw.body !== 'string' ||
    !isTheme(raw.theme)
  ) {
    throw new PayloadValidationError();
  }

  const payload: LetterPayload = {
    recipient: finalizeSingleLine(raw.recipient),
    title: finalizeSingleLine(raw.title),
    body: normalizeNfc(raw.body),
    theme: raw.theme,
  };
  const attachments = validateAttachmentMetaList(raw.attachments);
  if (attachments.length > 0) payload.attachments = attachments;

  const errors = validatePayloadForSeal(payload);
  const firstError = Object.values(errors)[0];
  if (firstError) throw new PayloadValidationError(firstError);
  return payload;
}

export function defaultPayload(theme: Theme = DEFAULT_THEME): LetterPayload {
  return { recipient: '', title: '', body: '', theme };
}

export function formatKoreanDateTime(date: Date): string {
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatDateDot(date: Date): string {
  return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`;
}

export function formatDateTimeDot(date: Date): string {
  return `${formatDateDot(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatTime(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatDateDash(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getSealCode(id: string): string {
  const compact = id
    .replace(/^fl_/, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  return compact.slice(-6).padStart(6, '0');
}

export function getLetterFileBaseName(
  sealed: Pick<SealedLetter, 'id' | 'openAt'>,
): string {
  return `future-letter_${formatDateDash(new Date(sealed.openAt))}_${getSealCode(sealed.id)}`;
}

export function getCalendarFileBaseName(
  sealed: Pick<SealedLetter, 'id' | 'openAt'>,
): string {
  return `future-letter-open_${formatDateDash(new Date(sealed.openAt))}_${getSealCode(sealed.id)}`;
}

export function formatShortId(id: string): string {
  return id.length > 12 ? `${id.slice(0, 10)}…` : id;
}

export function formatShortStorageKey(storageKey: string): string {
  return storageKey.length > 12 ? `${storageKey.slice(0, 10)}…` : storageKey;
}
