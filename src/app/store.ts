import { DEFAULT_RECIPIENT, DEFAULT_THEME } from '../domain/constants';
import type {
  LastSealed,
  LetterRecord,
  Settings,
} from '../domain/types';

export const DEFAULT_SETTINGS: Settings = {
  theme: DEFAULT_THEME,
  lastRecipient: DEFAULT_RECIPIENT,
  installDismissed: false,
  sharedDeviceMode: false,
  readingTheme: 'paper',
  lastBackupAt: null,
};

export interface AppState {
  records: LetterRecord[];
  settings: Settings;
  labels: Record<string, string>;
  storageAvailable: boolean;
  storageMessage: string | null;
  storagePersisted: boolean | null;
  storageUsage: number | null;
  storageQuota: number | null;
  lastSealed: LastSealed | null;
  updateAvailable: boolean;
  installAvailable: boolean;
}

let state: AppState = {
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
};

type Listener = (next: AppState) => void;
const listeners = new Set<Listener>();

export function getState(): AppState {
  return state;
}

export function setState(
  patch: Partial<AppState> | ((current: AppState) => Partial<AppState>),
): void {
  const nextPatch = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...nextPatch };
  for (const listener of [...listeners]) {
    listener(state);
  }
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
