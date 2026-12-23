import { describe, expect, it } from 'vitest';
import { formatFileSize } from '../../src/domain/format';

describe('formatFileSize', () => {
  it('B·KB·MB 단위로 읽기 쉽게 표시한다', () => {
    expect(formatFileSize(null)).toBe('알 수 없음');
    expect(formatFileSize(512)).toBe('512B');
    expect(formatFileSize(1536)).toBe('1.5KB');
    expect(formatFileSize(45 * 1024)).toBe('45KB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5MB');
  });
});
