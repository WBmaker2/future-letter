import { MAX_PASSWORD, MIN_PASSWORD } from './constants';
import type { PasswordStrength } from './types';

export function normalizePassword(value: string): string {
  return value.normalize('NFKC');
}

export function countCodePoints(value: string): number {
  return [...value].length;
}

export function validatePasswordValue(password: string): string | null {
  const normalized = normalizePassword(password);
  const length = countCodePoints(normalized);

  if (length === 0) return '비밀번호를 입력해 주세요.';
  if (length < MIN_PASSWORD) return `비밀번호는 ${MIN_PASSWORD}자 이상이어야 해요.`;
  if (length > MAX_PASSWORD) return `비밀번호는 ${MAX_PASSWORD}자 이하로 정해 주세요.`;
  return null;
}

export function validatePasswordPair(password: string, confirm: string): string | null {
  const valueError = validatePasswordValue(password);
  if (valueError) return valueError;

  if (countCodePoints(normalizePassword(confirm)) === 0) {
    return '비밀번호를 한 번 더 입력해 주세요.';
  }
  if (normalizePassword(password) !== normalizePassword(confirm)) {
    return '두 비밀번호가 서로 달라요.';
  }
  return null;
}

function countCharacterClasses(normalized: string): number {
  let classes = 0;
  if (/[a-z]/.test(normalized)) classes += 1;
  if (/[A-Z]/.test(normalized)) classes += 1;
  if (/[0-9]/.test(normalized)) classes += 1;
  if (/[^a-zA-Z0-9\s]/.test(normalized)) classes += 1;
  return classes;
}

export function getPasswordStrength(password: string): PasswordStrength {
  const normalized = normalizePassword(password);
  const length = countCodePoints(normalized);
  const classes = countCharacterClasses(normalized);

  if (length >= 10 && classes >= 3) {
    return {
      level: 'strong',
      label: '강함',
      hint: '좋아요. 꼭 기억할 수 있는 비밀번호인지 확인하세요.',
    };
  }
  if (length >= 6 && classes >= 2) {
    return {
      level: 'medium',
      label: '보통',
      hint: '조금 더 길게 만들어 보세요.',
    };
  }
  return {
    level: 'weak',
    label: '약함',
    hint: '6자 이상을 권장해요.',
  };
}
