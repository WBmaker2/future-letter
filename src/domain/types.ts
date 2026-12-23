export type Theme = 'classic' | 'starry' | 'postbox';
export type ReadingTheme = 'paper' | 'dark' | 'contrast';
export type AttachmentKind = 'image' | 'audio';

export const THEME_VALUES: readonly Theme[] = ['classic', 'starry', 'postbox'];
export const READING_THEME_VALUES: readonly ReadingTheme[] = ['paper', 'dark', 'contrast'];

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && (THEME_VALUES as readonly string[]).includes(value);
}

export function isReadingTheme(value: unknown): value is ReadingTheme {
  return (
    typeof value === 'string' &&
    (READING_THEME_VALUES as readonly string[]).includes(value)
  );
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

/** v1: 비밀번호에서 바로 유도한 키로 본문을 암호화한다. */
export interface SealedLetterV1 {
  format: 'future-letter';
  version: 1;
  id: string;
  createdAt: string;
  openAt: string;
  kdf: KdfParams;
  cipher: CipherParams;
  ciphertext: string;
}

export interface KeyWrap {
  kdf: KdfParams;
  cipher: CipherParams;
  wrappedKey: string;
}

export interface EncryptedAttachment {
  id: string;
  iv: string;
  ciphertext: string;
}

export interface AttachmentMeta {
  id: string;
  kind: AttachmentKind;
  mime: string;
  name: string;
  size: number;
}

export interface AttachmentInput extends AttachmentMeta {
  data: Uint8Array;
}

export interface DecryptedAttachment {
  meta: AttachmentMeta;
  data: Uint8Array;
}

export interface SealedLetterKeyWraps {
  password: KeyWrap;
  recovery?: KeyWrap;
  guardian?: KeyWrap;
}

export interface SealedLetterPayloadCipher {
  cipher: CipherParams;
  ciphertext: string;
}

/**
 * v2: 랜덤 데이터 키(CEK)로 본문·첨부를 암호화하고,
 * 비밀번호·복구 코드·보관자 키로 CEK를 각각 감싼다.
 */
export interface SealedLetterV2 {
  format: 'future-letter';
  version: 2;
  id: string;
  createdAt: string;
  openAt: string;
  keyWraps: SealedLetterKeyWraps;
  payload: SealedLetterPayloadCipher;
  attachments?: EncryptedAttachment[];
}

export type SealedLetter = SealedLetterV1 | SealedLetterV2;

export interface LetterPayload {
  recipient: string;
  title: string;
  body: string;
  theme: Theme;
  attachments?: AttachmentMeta[];
}

export type LetterSource = 'local' | 'imported';

export type LetterRecord = SealedLetter & {
  /** 로컬 저장 키. 최초 저장은 id, 사본은 sk_<uuid>, 저장소를 못 쓰면 tmp_<uuid> */
  storageKey: string;
  addedAt: number;
  openedAt?: number;
  source: LetterSource;
};

export type LetterStatus = 'sealed' | 'available' | 'opened';

export interface Settings {
  theme: Theme;
  lastRecipient: string;
  installDismissed: boolean;
  sharedDeviceMode: boolean;
  readingTheme: ReadingTheme;
  lastBackupAt: number | null;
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
  recoveryCode: string | null;
  guardianCode: string | null;
  stored: boolean;
  keepLocal: boolean;
  storageWarning: string | null;
}

export interface OpenCredentials {
  password?: string;
  recoveryCode?: string;
  guardianCode?: string;
}

export interface OpenLetterResult {
  payload: LetterPayload;
  attachments: DecryptedAttachment[];
}

export interface SealOptions {
  recovery?: boolean;
  guardian?: boolean;
  attachments?: AttachmentInput[];
}

export interface EnvelopeSealResult {
  sealed: SealedLetterV2;
  recoveryCode: string | null;
  guardianCode: string | null;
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

export type PayloadField = 'recipient' | 'title' | 'body' | 'theme' | 'attachments';
export type PayloadFieldErrors = Partial<Record<PayloadField, string>>;
