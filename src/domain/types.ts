export type Theme = 'classic' | 'starry' | 'postbox';

export const THEME_VALUES: readonly Theme[] = ['classic', 'starry', 'postbox'];

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && (THEME_VALUES as readonly string[]).includes(value);
}

export interface KdfParams {
  name: 'PBKDF2';
  hash: 'SHA-256';
  iterations: number;
  salt: string;
}

export interface CipherParams {
  name: 'AES-GCM';
  iv: string;
}

export interface SealedLetter {
  format: 'future-letter';
  version: 1;
  id: string;
  createdAt: string;
  openAt: string;
  kdf: KdfParams;
  cipher: CipherParams;
  ciphertext: string;
}

export interface LetterPayload {
  recipient: string;
  title: string;
  body: string;
  theme: Theme;
}

export type LetterSource = 'local' | 'imported';

export interface LetterRecord extends SealedLetter {
  /** 로컬 저장 키. 최초 저장은 id, 사본은 sk_<uuid>, 저장소를 못 쓰면 tmp_<uuid> */
  storageKey: string;
  addedAt: number;
  openedAt?: number;
  source: LetterSource;
}

export type LetterStatus = 'sealed' | 'available' | 'opened';

export interface Settings {
  theme: Theme;
  lastRecipient: string;
  installDismissed: boolean;
}

export interface Draft {
  recipient: string;
  title: string;
  body: string;
  theme: Theme;
  updatedAt: number;
}

export interface LastSealed {
  sealed: SealedLetter;
  payload: LetterPayload;
  fingerprint: string;
  stored: boolean;
  keepLocal: boolean;
  storageWarning: string | null;
}

export interface EncryptedLabelRecord {
  storageKey: string;
  iv: string;
  ciphertext: string;
}

export type PasswordStrengthLevel = 'weak' | 'medium' | 'strong';

export interface PasswordStrength {
  level: PasswordStrengthLevel;
  label: string;
  hint: string;
}

export type PayloadField = 'recipient' | 'title' | 'body' | 'theme';
export type PayloadFieldErrors = Partial<Record<PayloadField, string>>;
