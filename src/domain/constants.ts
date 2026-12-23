import type { Theme } from './types';

export const APP_NAME = '미래의 나에게';
export const FORMAT = 'future-letter' as const;
export const VERSION = 1 as const;

export const SEAL_ITERATIONS = 600_000;
export const MIN_ITERATIONS = 100_000;
export const MAX_ITERATIONS = 2_000_000;

export const SALT_BYTES = 16;
export const IV_BYTES = 12;
export const TAG_BYTES = 16;
export const MAX_FILE_BYTES = 1_048_576;
export const MAX_BASE64_CIPHERTEXT_CHARS = 1_398_104;

export const MAX_RECIPIENT = 40;
export const MAX_TITLE = 60;
export const MAX_BODY = 5_000;
export const MAX_LABEL = 24;

export const MIN_PASSWORD = 4;
export const MAX_PASSWORD = 64;

export const MIN_OPEN_OFFSET_MS = 60_000;
export const MAX_OPEN_YEARS = 50;

export const DEFAULT_RECIPIENT = '1년 뒤의 나';
export const DEFAULT_THEME: Theme = 'classic';

export const DRAFT_KEY = 'future-letter:v1:draft';

export const DB_NAME = 'future-letter';
export const DB_VERSION = 2;
export const LETTERS_STORE = 'letters';
export const SETTINGS_STORE = 'settings';
export const LABELS_STORE = 'labels';
export const META_STORE = 'meta';
export const SETTINGS_KEY = 'app';
export const DEVICE_KEY_ID = 'device-key';

export const BUNDLE_FORMAT = 'future-letter-bundle';
export const BUNDLE_VERSION = 1;
export const MAX_BUNDLE_FILE_BYTES = 10_485_760;
export const MAX_BUNDLE_LETTERS = 200;

export const ID_PATTERN = /^fl_[A-Za-z0-9-]{5,61}$/;
