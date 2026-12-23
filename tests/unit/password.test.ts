import { describe, expect, it } from 'vitest';
import {
  getPasswordStrength,
  normalizePassword,
  validatePasswordPair,
  validatePasswordValue,
} from '../../src/domain/password';

describe('password rules', () => {
  it('NFKC로 정규화한다', () => {
    expect(normalizePassword('ＡＢＣＤ')).toBe('ABCD');
  });

  it('3자는 거부하고 4자는 통과한다', () => {
    expect(validatePasswordValue('abc')).toContain('4자 이상');
    expect(validatePasswordValue('abcd')).toBeNull();
  });

  it('64자는 통과하고 65자는 거부한다', () => {
    expect(validatePasswordValue('a'.repeat(64))).toBeNull();
    expect(validatePasswordValue('a'.repeat(65))).toContain('64자 이하');
  });

  it('이모지도 코드 포인트 수로 센다', () => {
    expect(validatePasswordValue('😀😀😀😀')).toBeNull();
  });

  it('빈 비밀번호를 거부한다', () => {
    expect(validatePasswordValue('')).toContain('입력');
  });

  it('앞뒤 공백을 문자로 취급한다', () => {
    expect(validatePasswordValue(' ab ')).toBeNull();
    expect(validatePasswordValue('    ')).toBeNull();
  });

  it('확인 칸이 비거나 다르면 거부한다', () => {
    expect(validatePasswordPair('abcd', '')).toContain('한 번 더');
    expect(validatePasswordPair('abcd', 'abce')).toContain('서로 달라요');
    expect(validatePasswordPair('abcd', 'abcd')).toBeNull();
  });

  it('NFKC로 같은 비밀번호를 같은 값으로 본다', () => {
    expect(validatePasswordPair('ＡＢＣＤ', 'ABCD')).toBeNull();
  });

  it('강도 힌트를 계산한다', () => {
    expect(getPasswordStrength('aaaa').level).toBe('weak');
    expect(getPasswordStrength('abcd1234').level).toBe('medium');
    expect(getPasswordStrength('Abcd1234!@').level).toBe('strong');
  });
});
