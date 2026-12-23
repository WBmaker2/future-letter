import {
  readAndValidateFile,
  readBundleFileText,
} from '../app/letter-service';
import { MESSAGES } from '../data/messages';
import { parseBundleText } from '../domain/bundle';
import {
  formatKoreanDateTime,
  getSealCode,
} from '../domain/letter';
import type { SealedLetter } from '../domain/types';
import { h, clearNode } from './dom';
import { svgIcon } from './icons';
import { printNode } from './print';
import { showToast } from './toast';

interface InspectedLetter {
  fileName: string;
  sealed: SealedLetter;
}

function printSummary(rows: InspectedLetter[], errors: number): void {
  const now = new Date();
  const dueCount = rows.filter(
    (row) => Date.parse(row.sealed.openAt) <= now.getTime(),
  ).length;
  const sorted = [...rows].sort(
    (a, b) => Date.parse(a.sealed.openAt) - Date.parse(b.sealed.openAt),
  );

  const table = h(
    'table',
    { class: 'teacher-table' },
    h(
      'thead',
      null,
      h(
        'tr',
        null,
        h('th', { text: '열람일' }),
        h('th', { text: '봉인 번호' }),
        h('th', { text: '형식' }),
        h('th', { text: '파일' }),
      ),
    ),
    h(
      'tbody',
      null,
      ...sorted.map((row) =>
        h(
          'tr',
          null,
          h('td', { text: formatKoreanDateTime(new Date(row.sealed.openAt)) }),
          h('td', { text: `No. ${getSealCode(row.sealed.id)}` }),
          h('td', { text: `v${row.sealed.version}` }),
          h('td', { text: row.fileName }),
        ),
      ),
    ),
  );

  printNode(
    h(
      'article',
      { class: 'teacher-print' },
      h('p', { class: 'eyebrow', text: '교사용 파일 점검' }),
      h('h1', { text: '우체통 제출 파일 요약' }),
      h('p', {
        text: `${formatKoreanDateTime(now)} 기준 · 편지 ${rows.length}통 · 열람일 도래 ${dueCount}통 · 확인 오류 ${errors}건`,
      }),
      h('p', {
        class: 'teacher-print-note',
        text: '이 요약은 파일 이름과 메타데이터만 확인한 결과예요. 편지 본문은 복호화하지 않았고 비밀번호도 묻지 않았어요.',
      }),
      sorted.length > 0 ? table : h('p', { text: '확인된 편지 파일이 없어요.' }),
    ),
    '미래의 나에게 — 교사용 파일 점검 요약',
  );
}

function printNumberLabels(): void {
  const labels = Array.from({ length: 30 }, (_, index) =>
    h(
      'div',
      { class: 'classroom-label' },
      h('strong', { text: `No. ${String(index + 1).padStart(2, '0')}` }),
      h('span', { text: '열람일 ________________' }),
      h('span', { text: '봉인 번호 ____________' }),
    ),
  );
  printNode(
    h(
      'article',
      { class: 'classroom-labels-page' },
      h('h1', { text: '우체통 번호 라벨 (1~30)' }),
      h('p', {
        text: '학생 이름 없이 번호만 사용하세요. 잘라서 봉투·보관함에 붙일 수 있어요.',
      }),
      h('div', { class: 'classroom-labels' }, ...labels),
    ),
    '미래의 나에게 — 번호 라벨',
  );
}

function printClassroomPoster(): void {
  const poster = h(
    'article',
    { class: 'classroom-poster' },
    h('p', { class: 'eyebrow', text: '미래의 나에게 · 타임캡슐 편지' }),
    h('h1', { text: '40분, 미래의 나에게 쓰는 시간' }),
    h('img', {
      class: 'poster-qr',
      src: `${import.meta.env.BASE_URL}classroom-qr.svg`,
      alt: '미래의 나에게 앱 주소 QR 코드',
    }),
    h('p', {
      class: 'poster-url',
      text: 'https://wbmaker2.github.io/future-letter/',
    }),
    h(
      'ol',
      { class: 'poster-steps' },
      h('li', { text: '휴대폰 카메라나 브라우저로 QR을 찍거나 주소를 입력해요.' }),
      h('li', { text: '새 편지 쓰기 → 편지를 쓰고 열람일·비밀번호를 정해 봉인해요.' }),
      h('li', { text: '.fletter 파일과 인증서를 보관하고, 열람일을 캘린더에 추가해요.' }),
    ),
    h('p', {
      class: 'poster-note',
      text: '편지 본문과 비밀번호는 서버로 전송되지 않아요. 열람일 확인은 기기 시간 기준이라, 시간을 바꾸면 미리 볼 수 있어요.',
    }),
  );
  printNode(poster, '미래의 나에게 — 교실 안내 포스터');
}

export function mountTeacherView(root: HTMLElement): () => void {
  const rows: InspectedLetter[] = [];
  const errors: Array<{ fileName: string; message: string }> = [];

  const fileInput = h('input', {
    type: 'file',
    id: 'teacher-file-input',
    class: 'file-input',
    multiple: true,
    accept: '.fletter,.fletters,application/json',
    tabIndex: -1,
    attrs: { 'aria-hidden': 'true' },
  });
  const pickButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-primary btn-large',
      on: { click: () => fileInput.click() },
    },
    svgIcon('upload', 18),
    '점검할 파일 고르기',
  );
  const printButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-secondary',
      on: { click: () => printSummary(rows, errors.length) },
    },
    svgIcon('print', 17),
    '요약 인쇄',
  );
  const labelsButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-secondary',
      on: { click: () => printNumberLabels() },
    },
    svgIcon('print', 17),
    '번호 라벨 인쇄(1~30)',
  );
  const posterButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-secondary',
      on: { click: () => printClassroomPoster() },
    },
    svgIcon('print', 17),
    '교실 안내 포스터 인쇄',
  );

  const status = h('p', {
    class: 'import-status',
    role: 'status',
    attrs: { 'aria-live': 'polite' },
    hidden: true,
  });
  const summary = h('div', { class: 'teacher-summary' });
  const resultArea = h('div', { class: 'teacher-results' });

  function renderResults(): void {
    const now = new Date();
    const dueCount = rows.filter(
      (row) => Date.parse(row.sealed.openAt) <= now.getTime(),
    ).length;

    clearNode(summary);
    clearNode(resultArea);
    printButton.disabled = rows.length === 0;
    labelsButton.disabled = false;

    summary.append(
      h(
        'div',
        { class: 'teacher-stat' },
        h('span', { text: '확인한 편지' }),
        h('strong', { text: `${rows.length}통` }),
      ),
      h(
        'div',
        { class: 'teacher-stat' },
        h('span', { text: '열람일 도래' }),
        h('strong', { text: `${dueCount}통` }),
      ),
      h(
        'div',
        { class: 'teacher-stat' },
        h('span', { text: '확인 오류' }),
        h('strong', { text: `${errors.length}건` }),
      ),
    );

    if (rows.length === 0 && errors.length === 0) {
      resultArea.append(
        h('p', {
          class: 'empty-teacher-note',
          text: '아직 확인한 파일이 없어요. .fletter 파일이나 .fletters 백업 파일을 골라 주세요.',
        }),
      );
    }

    if (rows.length > 0) {
      const sorted = [...rows].sort(
        (a, b) => Date.parse(a.sealed.openAt) - Date.parse(b.sealed.openAt),
      );
      resultArea.append(
        h(
          'div',
          { class: 'teacher-table-wrap' },
          h(
            'table',
            { class: 'teacher-table' },
            h(
              'thead',
              null,
              h(
                'tr',
                null,
                h('th', { text: '열람일' }),
                h('th', { text: '봉인 번호' }),
                h('th', { text: '형식' }),
                h('th', { text: '파일' }),
              ),
            ),
            h(
              'tbody',
              null,
              ...sorted.map((row) =>
                h(
                  'tr',
                  null,
                  h('td', {
                    text: formatKoreanDateTime(new Date(row.sealed.openAt)),
                  }),
                  h('td', { text: `No. ${getSealCode(row.sealed.id)}` }),
                  h('td', { text: `v${row.sealed.version}` }),
                  h('td', { text: row.fileName }),
                ),
              ),
            ),
          ),
        ),
      );
    }

    if (errors.length > 0) {
      resultArea.append(
        h(
          'div',
          { class: 'teacher-errors', attrs: { role: 'alert' } },
          h('strong', { text: '확인하지 못한 파일' }),
          h(
            'ul',
            null,
            ...errors.map((error) =>
              h('li', { text: `${error.fileName}: ${error.message}` }),
            ),
          ),
        ),
      );
    }
  }

  async function handleFiles(files: File[]): Promise<void> {
    status.hidden = false;
    status.textContent = '파일 메타데이터를 확인하는 중…';
    const list = files;
    let added = 0;
    for (const file of list) {
      try {
        if (file.name.toLowerCase().endsWith('.fletters')) {
          const text = await readBundleFileText(file);
          const letters = parseBundleText(text);
          for (const sealed of letters) {
            rows.push({ fileName: file.name, sealed });
            added += 1;
          }
        } else {
          const sealed = await readAndValidateFile(file);
          rows.push({ fileName: file.name, sealed });
          added += 1;
        }
      } catch (error) {
        errors.push({
          fileName: file.name,
          message: error instanceof Error ? error.message : MESSAGES.importFailed,
        });
      }
    }
    status.textContent = `점검 완료 · 새로 확인한 편지 ${added}통 · 오류 ${errors.length}건`;
    renderResults();
    if (added > 0) showToast(`편지 ${added}통의 메타데이터를 확인했어요.`, 'success');
  }

  fileInput.addEventListener('change', () => {
    const files = [...(fileInput.files ?? [])];
    fileInput.value = '';
    if (files.length > 0) void handleFiles(files);
  });

  const view = h(
    'section',
    { class: 'view teacher-view' },
    h(
      'div',
      { class: 'view-top' },
      h(
        'a',
        { class: 'back-link', href: '#/mailbox' },
        svgIcon('arrowLeft', 17),
        '우체통',
      ),
      h(
        'a',
        { class: 'btn btn-ghost btn-small', href: '#/classroom' },
        svgIcon('clock', 16),
        '교실 봉인식 타이머',
      ),
    ),
    h(
      'header',
      { class: 'view-heading' },
      h('p', { class: 'eyebrow', text: '교사용 도구' }),
      h('h1', { class: 'view-title', text: '제출 파일 점검기' }),
      h('p', {
        class: 'lede',
        text: '학생이 제출한 .fletter·.fletters 파일의 개수, 열람일, 봉인 번호만 확인해요. 비밀번호를 묻지 않고 편지 본문·첨부를 복호화하지 않아요.',
      }),
    ),
    h(
      'div',
      { class: 'teacher-actions' },
      pickButton,
      printButton,
      labelsButton,
      posterButton,
      fileInput,
    ),
    status,
    h(
      'div',
      { class: 'seal-notice' },
      svgIcon('shield', 19),
      h('div', null,
        h('p', { text: '이 점검기는 파일의 겉포장만 읽어요. 편지 내용은 학생의 비밀번호를 알아야만 열 수 있고, 교사는 내용을 볼 수 없어요.' }),
        h('p', { text: '파일 이름과 열람일은 보관·반환 안내에만 사용하고, 학생 실명과 함께 공개하지 마세요.' }),
      ),
    ),
    summary,
    resultArea,
  );

  root.append(view);
  renderResults();

  return () => {
    fileInput.value = '';
  };
}
