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
};

export interface AppState {
  records: LetterRecord[];
  settings: Settings;
  storageAvailable: boolean;
  storageMessage: string | null;
  lastSealed: LastSealed | null;
  updateAvailable: boolean;
  installAvailable: boolean;
}

let state: AppState = {
  records: [],
  settings: { ...DEFAULT_SETTINGS },
  storageAvailable: true,
  storageMessage: null,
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
