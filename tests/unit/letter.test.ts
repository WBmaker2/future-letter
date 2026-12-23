import { describe, expect, it } from 'vitest';
import {
  MAX_BODY,
  MAX_RECIPIENT,
  MAX_TITLE,
} from '../../src/domain/constants';
import {
  addMonthsClamped,
  addYearsClamped,
  calendarDaysUntil,
  countChars,
  defaultOpenAt,
  finalizeSingleLine,
  formatDday,
  fromDatetimeLocalValue,
  getLetterFileBaseName,
  getSealCode,
  getSealDatePresets,
  getLetterStatus,
  limitChars,
  parseLetterPayload,
  PayloadValidationError,
  stripLineBreaks,
  toDatetimeLocalValue,
  validateOpenAt,
  validatePayloadForSeal,
} from '../../src/domain/letter';
import type { LetterPayload } from '../../src/domain/types';

const now = new Date(2026, 11, 23, 10, 30, 0, 0);

function future(ms: number): Date {
  return new Date(now.getTime() + ms);
}

describe('validateOpenAt', () => {
  it('과거 시각을 거부한다', () => {
    expect(validateOpenAt(future(-1000), now)).toContain('1분 뒤');
  });

  it('+1분 미만을 거부하고 정확히 +1분은 통과한다', () => {
    expect(validateOpenAt(future(59_999), now)).toContain('1분 뒤');
    expect(validateOpenAt(future(60_000), now)).toBeNull();
  });

  it('정확히 +50년은 통과하고 +50년+1ms는 거부한다', () => {
    const max = addYearsClamped(now, 50);
    expect(validateOpenAt(max, now)).toBeNull();
    expect(validateOpenAt(new Date(max.getTime() + 1), now)).toContain('50년');
  });

  it('잘못된 날짜를 거부한다', () => {
    expect(validateOpenAt(new Date('invalid'), now)).toContain('다시');
  });
});

describe('날짜 계산', () => {
  it('2월 29일은 다음 해 2월 28일로 보정한다', () => {
    const leap = new Date(2028, 1, 29, 12, 0, 0, 0);
    const next = addYearsClamped(leap, 1);
    expect([next.getFullYear(), next.getMonth(), next.getDate()]).toEqual([
      2029, 1, 28,
    ]);
  });

  it('기본 열람일은 내년 같은 날 09:00이다', () => {
    const result = defaultOpenAt(new Date(2026, 11, 23, 15, 40, 0, 0));
    expect([
      result.getFullYear(),
      result.getMonth(),
      result.getDate(),
      result.getHours(),
      result.getMinutes(),
    ]).toEqual([2027, 11, 23, 9, 0]);
  });

  it('윤년 2월 29일의 기본 열람일은 2월 28일이다', () => {
    const result = defaultOpenAt(new Date(2028, 1, 29, 10, 0, 0, 0));
    expect([result.getFullYear(), result.getMonth(), result.getDate()]).toEqual([
      2029, 1, 28,
    ]);
  });

  it('6개월·1년·3년 뒤 프리셋을 09:00으로 만든다', () => {
    const now = new Date(2026, 11, 23, 15, 40, 0, 0);
    const presets = getSealDatePresets(now);
    expect(presets.map((preset) => preset.label)).toEqual([
      '1년 뒤',
      '6개월 뒤',
      '3년 뒤',
    ]);
    expect(presets[0]!.date.getFullYear()).toBe(2027);
    expect(presets[1]!.date.getMonth()).toBe(5);
    expect(presets[1]!.date.getDate()).toBe(23);
    expect(presets[2]!.date.getFullYear()).toBe(2029);
    for (const preset of presets) {
      expect(preset.date.getHours()).toBe(9);
      expect(preset.date.getMinutes()).toBe(0);
    }
  });

  it('월말을 넘어가는 개월 계산을 보정한다', () => {
    const result = addMonthsClamped(new Date(2026, 7, 31, 9, 0, 0, 0), 6);
    expect([result.getFullYear(), result.getMonth(), result.getDate()]).toEqual([
      2027, 1, 28,
    ]);
    const leap = addMonthsClamped(new Date(2027, 7, 31, 9, 0, 0, 0), 6);
    expect([leap.getFullYear(), leap.getMonth(), leap.getDate()]).toEqual([
      2028, 1, 29,
    ]);
  });

  it('봉인 번호와 파일 기본 이름을 만든다', () => {
    expect(getSealCode('fl_9a7033f7-56ee-40f9-a2ad-cf6c8282357a')).toBe(
      '82357A',
    );
    expect(getSealCode('fl_12345')).toBe('012345');
    expect(
      getLetterFileBaseName({
        id: 'fl_9a7033f7-56ee-40f9-a2ad-cf6c8282357a',
        openAt: new Date(2027, 11, 23, 9, 0, 0, 0).toISOString(),
      }),
    ).toBe('future-letter_2027-12-23_82357A');
  });

  it('D-day는 로컬 달력 날짜 차이로 계산한다', () => {
    const open = new Date(2026, 11, 25, 0, 5, 0, 0);
    expect(calendarDaysUntil(open, new Date(2026, 11, 23, 23, 55, 0, 0))).toBe(2);
    expect(formatDday(open, now)).toBe('D-2');
    expect(formatDday(new Date(2026, 11, 23, 18, 0, 0, 0), now)).toBe(
      '오늘 열 수 있어요',
    );
  });

  it('datetime-local 값을 로컬 시간으로 왕복 변환한다', () => {
    const date = new Date(2027, 11, 23, 9, 0, 0, 0);
    const value = toDatetimeLocalValue(date);
    expect(value).toBe('2027-12-23T09:00');
    expect(fromDatetimeLocalValue(value)?.getTime()).toBe(date.getTime());
    expect(fromDatetimeLocalValue('2027-02-30T09:00')).toBeNull();
    expect(fromDatetimeLocalValue('2027-12-23T09:00:30')?.getSeconds()).toBe(30);
  });
});

describe('getLetterStatus', () => {
  const base = {
    openAt: new Date(2027, 0, 1, 0, 0, 0, 0).toISOString(),
  };

  it('열람일 전에는 sealed', () => {
    expect(getLetterStatus(base, new Date(2026, 11, 31, 23, 59, 59))).toBe(
      'sealed',
    );
  });

  it('열람일 이후 openedAt이 없으면 available', () => {
    expect(getLetterStatus(base, new Date(2027, 0, 1, 0, 0, 0))).toBe(
      'available',
    );
  });

  it('openedAt이 있으면 opened', () => {
    expect(
      getLetterStatus({ ...base, openedAt: Date.now() }, new Date(2027, 0, 2)),
    ).toBe('opened');
  });

  it('시계를 열람일 전으로 돌리면 openedAt이 있어도 sealed', () => {
    expect(
      getLetterStatus(
        { ...base, openedAt: Date.now() },
        new Date(2026, 11, 31, 23, 59, 59),
      ),
    ).toBe('sealed');
  });
});

describe('문자열 규칙', () => {
  it('코드 포인트 수로 센다', () => {
    expect(countChars('가😀')).toBe(2);
    expect(countChars('e\u0301')).toBe(1);
  });

  it('최대 글자 수로 자른다', () => {
    expect(limitChars('abcdef', 3)).toEqual({ value: 'abc', truncated: true });
    expect(limitChars('abc', 3)).toEqual({ value: 'abc', truncated: false });
    expect(limitChars('가😀나', 2).value).toBe('가😀');
  });

  it('한 줄 입력에서 줄바꿈을 공백으로 바꾸고 정리한다', () => {
    expect(stripLineBreaks('a\nb\tc')).toBe('a b c');
    expect(finalizeSingleLine('  a\n b   c  ')).toBe('a b c');
  });
});

describe('payload validation', () => {
  const valid: LetterPayload = {
    recipient: '1년 뒤의 나',
    title: '졸업하는 나에게',
    body: '편지 본문',
    theme: 'classic',
  };

  it('받는 사람과 본문이 비면 오류를 낸다', () => {
    const errors = validatePayloadForSeal({
      ...valid,
      recipient: '   ',
      body: ' \n ',
    });
    expect(errors.recipient).toBeTruthy();
    expect(errors.body).toBeTruthy();
  });

  it('제목은 비어도 된다', () => {
    expect(validatePayloadForSeal({ ...valid, title: '' })).toEqual({});
  });

  it('길이 상한을 검사한다', () => {
    const errors = validatePayloadForSeal({
      ...valid,
      recipient: '가'.repeat(MAX_RECIPIENT + 1),
      title: '가'.repeat(MAX_TITLE + 1),
      body: '가'.repeat(MAX_BODY + 1),
    });
    expect(errors.recipient).toBeTruthy();
    expect(errors.title).toBeTruthy();
    expect(errors.body).toBeTruthy();
  });

  it('복호화된 payload를 정규화하고 잘못된 값을 거부한다', () => {
    const parsed = parseLetterPayload({
      ...valid,
      recipient: '  2027년의 나  ',
      title: '  제목  ',
    });
    expect(parsed.recipient).toBe('2027년의 나');
    expect(parsed.title).toBe('제목');
    expect(() => parseLetterPayload({ ...valid, body: '   ' })).toThrow(
      PayloadValidationError,
    );
    expect(() => parseLetterPayload({ ...valid, theme: 'neon' })).toThrow(
      PayloadValidationError,
    );
    expect(() => parseLetterPayload(null)).toThrow(PayloadValidationError);
  });
});
