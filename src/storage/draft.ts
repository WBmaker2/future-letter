import {
  DRAFT_KEY,
  MAX_BODY,
  MAX_RECIPIENT,
  MAX_TITLE,
} from '../domain/constants';
import { countChars, normalizeNfc } from '../domain/letter';
import { isTheme, type Draft } from '../domain/types';

export type DraftSaveStatus = 'saved' | 'error';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateDraft(raw: unknown): Draft | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.recipient !== 'string' ||
    typeof raw.title !== 'string' ||
    typeof raw.body !== 'string' ||
    !isTheme(raw.theme) ||
    typeof raw.updatedAt !== 'number' ||
    !Number.isFinite(raw.updatedAt)
  ) {
    return null;
  }

  const recipient = normalizeNfc(raw.recipient);
  const title = normalizeNfc(raw.title);
  const body = normalizeNfc(raw.body);

  if (countChars(recipient) > MAX_RECIPIENT) return null;
  if (countChars(title) > MAX_TITLE) return null;
  if (countChars(body) > MAX_BODY) return null;

  return {
    recipient,
    title,
    body,
    theme: raw.theme,
    updatedAt: raw.updatedAt,
  };
}

export function loadDraft(): Draft | null {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    const raw = storage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return validateDraft(parsed);
  } catch {
    return null;
  }
}

export function saveDraft(draft: Draft): boolean {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return false;
    storage.setItem(DRAFT_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(): void {
  try {
    globalThis.localStorage?.removeItem(DRAFT_KEY);
  } catch {
    // 저장소를 쓸 수 없으면 지울 것도 없다.
  }
}

export interface DraftAutosaver {
  schedule(draft: Draft): void;
  flush(): void;
  cancel(): void;
  hasPending(): boolean;
}

export function createDraftAutosaver(
  onStatus: (status: DraftSaveStatus) => void,
  delay = 1000,
): DraftAutosaver {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: Draft | null = null;

  const flush = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (!pending) return;
    const draft = pending;
    pending = null;
    onStatus(saveDraft(draft) ? 'saved' : 'error');
  };

  const schedule = (draft: Draft): void => {
    pending = draft;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      flush();
    }, delay);
  };

  const cancel = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    pending = null;
  };

  return {
    schedule,
    flush,
    cancel,
    hasPending: () => pending !== null,
  };
}
