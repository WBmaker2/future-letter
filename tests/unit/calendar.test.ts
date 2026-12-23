import { describe, expect, it } from 'vitest';
import {
  buildOpenEventIcs,
  formatIcsUtc,
  getCalendarFileName,
} from '../../src/domain/calendar';

const sealed = {
  id: 'fl_00000000-0000-4000-8000-000000082357',
  openAt: '2027-12-23T00:00:00.000Z',
};
const now = new Date('2026-12-23T05:00:00.000Z');

function unfold(ics: string): string {
  return ics.replace(/\r\n[ \t]/g, '');
}

describe('calendar ics', () => {
  it('UTC 시각을 ICS 형식으로 바꾼다', () => {
    expect(formatIcsUtc(new Date('2027-12-23T00:30:00.000Z'))).toBe(
      '20271223T003000Z',
    );
  });

  it('열람일 이벤트를 만들고 편지 내용은 넣지 않는다', () => {
    const ics = buildOpenEventIcs(sealed, now);
    const unfolded = unfold(ics);

    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(unfolded).toContain(`UID:${sealed.id}@future-letter.local`);
    expect(unfolded).toContain('DTSTAMP:20261223T050000Z');
    expect(unfolded).toContain('DTSTART:20271223T000000Z');
    expect(unfolded).toContain('DTEND:20271223T003000Z');
    expect(unfolded).toContain('SUMMARY:미래의 나에게 편지 열기');
    expect(unfolded).toContain('BEGIN:VALARM');
    expect(ics).not.toContain('졸업하는 나에게');
    expect(ics).not.toContain('편지 본문');
  });

  it('날짜가 잘못되면 오류를 낸다', () => {
    expect(() =>
      buildOpenEventIcs({ ...sealed, openAt: 'not-a-date' }, now),
    ).toThrow();
  });

  it('캘린더 파일명에 열람일과 봉인 번호를 넣는다', () => {
    const localSealed = {
      ...sealed,
      openAt: new Date(2027, 11, 23, 9, 0, 0, 0).toISOString(),
    };
    expect(getCalendarFileName(localSealed)).toBe(
      'future-letter-open_2027-12-23_082357.ics',
    );
  });
});
