import { getCalendarFileBaseName } from './letter';
import type { SealedLetter } from './types';

const encoder = new TextEncoder();

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

export function formatIcsUtc(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function foldLine(line: string): string[] {
  const parts: string[] = [];
  let current = '';
  let byteLength = 0;

  for (const char of line) {
    const charBytes = encoder.encode(char).byteLength;
    const limit = current.startsWith(' ') ? 72 : 73;
    if (current && byteLength + charBytes > limit) {
      parts.push(current);
      current = ` ${char}`;
      byteLength = 1 + charBytes;
    } else {
      current += char;
      byteLength += charBytes;
    }
  }
  parts.push(current);
  return parts;
}

export function buildOpenEventIcs(
  sealed: Pick<SealedLetter, 'id' | 'openAt'>,
  now = new Date(),
): string {
  const openAt = new Date(sealed.openAt);
  if (Number.isNaN(openAt.getTime()) || Number.isNaN(now.getTime())) {
    throw new Error('캘린더 일정을 만들 날짜가 올바르지 않아요.');
  }
  const endAt = new Date(openAt.getTime() + 30 * 60_000);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Future Letter//Time Capsule//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${sealed.id}@future-letter.local`,
    `DTSTAMP:${formatIcsUtc(now)}`,
    `DTSTART:${formatIcsUtc(openAt)}`,
    `DTEND:${formatIcsUtc(endAt)}`,
    `SUMMARY:${escapeIcsText('미래의 나에게 편지 열기')}`,
    `DESCRIPTION:${escapeIcsText('봉인한 편지를 열어 볼 시간이에요. .fletter 파일과 비밀번호를 준비해 주세요.')}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText('미래의 나에게 편지 열기')}`,
    'TRIGGER:-PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${lines.flatMap(foldLine).join('\r\n')}\r\n`;
}

export function getCalendarFileName(
  sealed: Pick<SealedLetter, 'id' | 'openAt'>,
): string {
  return `${getCalendarFileBaseName(sealed)}.ics`;
}
