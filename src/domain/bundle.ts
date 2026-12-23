import {
  BUNDLE_FORMAT,
  BUNDLE_VERSION,
  MAX_BUNDLE_FILE_BYTES,
  MAX_BUNDLE_LETTERS,
} from './constants';
import { LetterFileError, validateLetterFile } from './schema';
import type { SealedLetter } from './types';

export interface LetterBundle {
  format: typeof BUNDLE_FORMAT;
  version: typeof BUNDLE_VERSION;
  exportedAt: string;
  letters: SealedLetter[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function serializeBundle(
  letters: SealedLetter[],
  now = new Date(),
): string {
  if (letters.length > MAX_BUNDLE_LETTERS) {
    throw new LetterFileError(
      'BUNDLE_TOO_LARGE',
      `백업 파일에는 한 번에 ${MAX_BUNDLE_LETTERS}통까지 담을 수 있어요.`,
    );
  }

  const bundle: LetterBundle = {
    format: BUNDLE_FORMAT,
    version: BUNDLE_VERSION,
    exportedAt: now.toISOString(),
    letters: letters.map((letter) => validateLetterFile(letter)),
  };
  return JSON.stringify(bundle, null, 2);
}

export function parseBundleText(text: string): SealedLetter[] {
  if (typeof text !== 'string') {
    throw new LetterFileError('INVALID_JSON', '백업 파일을 읽을 수 없어요.');
  }

  const bytes = new TextEncoder().encode(text);
  if (bytes.byteLength > MAX_BUNDLE_FILE_BYTES) {
    throw new LetterFileError(
      'BUNDLE_TOO_LARGE',
      '백업 파일이 너무 커요. 20MB 이하의 .fletters 파일만 가져올 수 있어요.',
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new LetterFileError(
      'INVALID_JSON',
      '백업 파일을 읽을 수 없어요. 파일이 손상됐을 수 있어요.',
    );
  }

  if (!isPlainObject(parsed) || parsed.format !== BUNDLE_FORMAT) {
    throw new LetterFileError(
      'NOT_BUNDLE',
      '우체통 백업 파일(.fletters)이 아니에요.',
    );
  }
  if (typeof parsed.version !== 'number' || !Number.isInteger(parsed.version)) {
    throw new LetterFileError('INVALID_FIELD', '백업 파일이 손상됐어요.');
  }
  if (parsed.version !== BUNDLE_VERSION) {
    if (parsed.version > BUNDLE_VERSION) {
      throw new LetterFileError(
        'NEWER_VERSION',
        '이 앱보다 새 버전에서 만든 백업 파일이에요.',
      );
    }
    throw new LetterFileError(
      'UNSUPPORTED_VERSION',
      '지원하지 않는 백업 파일 버전이에요.',
    );
  }
  if (!Array.isArray(parsed.letters)) {
    throw new LetterFileError('INVALID_FIELD', '백업 파일이 손상됐어요.');
  }
  if (parsed.letters.length > MAX_BUNDLE_LETTERS) {
    throw new LetterFileError(
      'BUNDLE_TOO_LARGE',
      `백업 파일에는 한 번에 ${MAX_BUNDLE_LETTERS}통까지 담을 수 있어요.`,
    );
  }

  const letters: SealedLetter[] = [];
  for (const raw of parsed.letters) {
    try {
      letters.push(validateLetterFile(raw));
    } catch {
      throw new LetterFileError(
        'INVALID_FIELD',
        '백업 파일 안의 편지가 손상됐어요. 파일 전체를 가져오지 않았어요.',
      );
    }
  }
  return letters;
}
