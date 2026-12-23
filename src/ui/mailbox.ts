import { navigate } from '../app/router';
import { subscribe, getState } from '../app/store';
import {
  applyUpdate,
  deleteRecord,
  dismissInstall,
  findDuplicates,
  getAllRecords,
  importRecord,
  promptInstall,
  readAndValidateFile,
} from '../app/letter-service';
import { MESSAGES } from '../data/messages';
import {
  formatDateDot,
  formatDateTimeDot,
  formatDday,
  formatKoreanDateTime,
  formatShortId,
  getLetterStatus,
} from '../domain/letter';
import type { LetterRecord, LetterStatus } from '../domain/types';
import { h, clearNode } from './dom';
import { svgIcon } from './icons';
import { openCertificateDialog } from './certificate';
import { openConfirmDialog, openDuplicateDialog } from './dialog';
import { showToast } from './toast';

type ImportStatusTone = 'info' | 'error';

function statusLabel(status: LetterStatus): string {
  if (status === 'available') return '열 수 있어요';
  if (status === 'opened') return '읽음';
  return '봉인됨';
}

function statusIcon(status: LetterStatus): 'unlock' | 'mail' | 'lock' {
  if (status === 'available') return 'unlock';
  if (status === 'opened') return 'mail';
  return 'lock';
}

function sortRecords(records: LetterRecord[], now: Date): LetterRecord[] {
  const priority: Record<LetterStatus, number> = {
    available: 0,
    sealed: 1,
    opened: 2,
  };
  return [...records].sort((a, b) => {
    const statusA = getLetterStatus(a, now);
    const statusB = getLetterStatus(b, now);
    if (priority[statusA] !== priority[statusB]) {
      return priority[statusA] - priority[statusB];
    }
    if (statusA === 'opened') {
      return (b.openedAt ?? b.addedAt) - (a.openedAt ?? a.addedAt);
    }
    return Date.parse(a.openAt) - Date.parse(b.openAt);
  });
}

function buildHeroArt(): HTMLElement {
  return h(
    'div',
    { class: 'hero-art', attrs: { 'aria-hidden': 'true' } },
    h(
      'div',
      { class: 'hero-postmark' },
      h('span', { text: 'TIME CAPSULE' }),
      h('strong', { text: 'LOCAL ONLY' }),
      h('span', { text: 'NO SERVER' }),
    ),
    h(
      'div',
      { class: 'hero-envelope' },
      h(
        'div',
        { class: 'hero-letter-peek' },
        h('span', { class: 'peek-line peek-line--long' }),
        h('span', { class: 'peek-line' }),
        h('span', { class: 'peek-line peek-line--short' }),
      ),
      h('div', { class: 'hero-envelope-flap' }),
      h('div', { class: 'hero-seal' }, svgIcon('sparkle', 24)),
    ),
    h('span', { class: 'hero-tape hero-tape--one' }),
    h('span', { class: 'hero-tape hero-tape--two' }),
  );
}

export function mountMailbox(root: HTMLElement): () => void {
  const fileInput = h('input', {
    type: 'file',
    id: 'import-input',
    class: 'file-input',
    accept: '.fletter,application/json',
    tabIndex: -1,
    attrs: { 'aria-hidden': 'true' },
  });

  const importStatus = h('p', {
    id: 'import-status',
    class: 'import-status',
    role: 'status',
    attrs: { 'aria-live': 'polite' },
    hidden: true,
  });

  const banners = h('div', { class: 'mailbox-banners' });
  const countEl = h('p', {
    class: 'section-count',
    id: 'mailbox-count',
    attrs: { 'aria-live': 'polite' },
  });
  const grid = h('div', { class: 'letter-grid' });
  const empty = h('div', { class: 'empty-state-wrap' });

  const importButton = h(
    'button',
    { type: 'button', class: 'btn btn-secondary', id: 'import-button' },
    svgIcon('upload', 18),
    '파일 고르기',
  );

  const importZone = h(
    'section',
    {
      class: 'import-zone',
      id: 'import-zone',
      attrs: { 'aria-labelledby': 'import-title' },
    },
    h(
      'div',
      { class: 'import-copy' },
      h('p', { class: 'eyebrow', text: '파일 가져오기' }),
      h('h2', {
        class: 'import-title',
        id: 'import-title',
        text: '다른 기기에서 봉인한 편지가 있나요?',
      }),
      h('p', {
        class: 'import-lede',
        text: '.fletter 파일을 고르거나 이 영역으로 끌어다 놓으세요. 파일은 이 브라우저 밖으로 나가지 않아요.',
      }),
      h(
        'div',
        { class: 'import-actions' },
        importButton,
        h('span', { class: 'import-hint', text: '.fletter · 1MB 이하' }),
      ),
      importStatus,
    ),
    h(
      'div',
      { class: 'import-drop', attrs: { 'aria-hidden': 'true' } },
      h('div', { class: 'import-slot' }, svgIcon('mail', 28)),
      h('span', { class: 'import-drop-label', text: '여기에 놓기' }),
    ),
  );

  const hero = h(
    'section',
    { class: 'mailbox-hero', attrs: { 'aria-labelledby': 'mailbox-title' } },
    h(
      'div',
      { class: 'hero-copy' },
      h('p', { class: 'eyebrow', text: '타임캡슐 우체통' }),
      h(
        'h1',
        { class: 'hero-title', id: 'mailbox-title' },
        '미래의 날짜를 정해, ',
        h('span', { class: 'hero-highlight', text: '지금의 마음' }),
        '을 봉인해 두세요.',
      ),
      h('p', {
        class: 'hero-lede',
        text: '편지는 이 브라우저에서 암호화되고, 서버로는 아무것도 보내지 않아요. 열람일이 되면 비밀번호로 다시 열어 볼 수 있어요.',
      }),
      h(
        'div',
        { class: 'hero-actions' },
        h(
          'a',
          { class: 'btn btn-primary btn-large', href: '#/write' },
          svgIcon('pen', 19),
          '새 편지 쓰기',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-secondary btn-large',
            id: 'hero-import',
          },
          svgIcon('upload', 18),
          '파일 가져오기',
        ),
      ),
      h('p', {
        class: 'hero-note',
        text: '봉인한 편지는 .fletter 파일로 내려받아 직접 보관할 수 있어요.',
      }),
    ),
    buildHeroArt(),
  );

  const view = h(
    'section',
    { class: 'view mailbox-view' },
    hero,
    banners,
    h(
      'section',
      { class: 'mailbox-section', attrs: { 'aria-labelledby': 'letters-title' } },
      h(
        'div',
        { class: 'section-head' },
        h(
          'div',
          null,
          h('p', { class: 'eyebrow', text: '이 기기의 우체통' }),
          h('h2', {
            class: 'section-title',
            id: 'letters-title',
            text: '봉인한 편지',
          }),
        ),
        countEl,
      ),
      grid,
      empty,
    ),
    importZone,
    fileInput,
  );

  function setImportStatus(text: string, tone: ImportStatusTone = 'info'): void {
    importStatus.hidden = false;
    importStatus.textContent = text;
    importStatus.classList.toggle('is-error', tone === 'error');
    importStatus.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  }

  function hideImportStatus(): void {
    importStatus.hidden = true;
    importStatus.textContent = '';
    importStatus.classList.remove('is-error');
  }

  async function handleDelete(record: LetterRecord, trigger: HTMLElement): Promise<void> {
    const ok = await openConfirmDialog({
      title: '이 편지를 우체통에서 삭제할까요?',
      message:
        '이 기기의 우체통에서만 삭제돼요. 내려받은 .fletter 파일은 그대로 남아요.',
      confirmLabel: '삭제하기',
      cancelLabel: '취소',
      tone: 'danger',
      trigger,
    });
    if (!ok) return;

    try {
      await deleteRecord(record.storageKey);
      showToast(MESSAGES.deleted, 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : MESSAGES.deleteFailed, 'error');
    }
  }

  function buildCard(record: LetterRecord, now: Date): HTMLElement {
    const status = getLetterStatus(record, now);
    const openDate = new Date(record.openAt);
    const createdDate = new Date(record.createdAt);
    const dday = formatDday(openDate, now);
    const isTransient = record.storageKey.startsWith('tmp_');
    const openedAt = record.openedAt ? new Date(record.openedAt) : null;
    const titleId = `card-title-${record.storageKey.replace(/[^a-zA-Z0-9_-]/g, '')}`;

    const openButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-primary btn-small',
        on: {
          click: () => {
            navigate(`#/letter/${encodeURIComponent(record.storageKey)}`);
          },
        },
      },
      status === 'opened' ? '다시 읽기' : '열기',
      svgIcon('arrowRight', 16),
    );

    const certificateButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-ghost btn-small',
        on: {
          click: () => openCertificateDialog(record, null, certificateButton),
        },
      },
      svgIcon('print', 16),
      '인증서',
    );

    const deleteButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-ghost btn-small btn-danger-ghost',
        on: {
          click: () => {
            void handleDelete(record, deleteButton);
          },
        },
      },
      svgIcon('trash', 16),
      '삭제',
    );

    const statusText =
      status === 'opened'
        ? openedAt
          ? `${formatDateDot(openedAt)}에 열었어요`
          : '열람 완료'
        : dday;

    return h(
      'article',
      {
        class: `letter-card letter-card--${status}`,
        dataset: { status },
        attrs: { 'aria-labelledby': titleId },
      },
      h(
        'div',
        { class: 'card-top' },
        h(
          'span',
          { class: 'card-stamp' },
          svgIcon(statusIcon(status), 15),
          statusLabel(status),
        ),
        h('span', { class: 'card-id', text: formatShortId(record.id) }),
      ),
      h('p', {
        class: 'card-source',
        text: isTransient
          ? '이 세션에만 보관'
          : record.source === 'local'
            ? '이 기기에서 봉인'
            : '파일에서 가져옴',
      }),
      h('h3', {
        class: 'card-title',
        id: titleId,
        text:
          status === 'available'
            ? '열 수 있는 편지'
            : status === 'opened'
              ? '읽은 편지'
              : '봉인한 편지',
      }),
      h(
        'p',
        { class: 'card-date' },
        svgIcon('calendar', 16),
        formatKoreanDateTime(openDate),
      ),
      h('p', { class: 'card-dday', text: statusText }),
      h(
        'div',
        { class: 'card-meta' },
        h('span', { text: `봉인 ${formatDateDot(createdDate)}` }),
        h('span', { text: `열람 ${formatDateTimeDot(openDate)}` }),
      ),
      h('div', { class: 'card-actions' }, openButton, certificateButton, deleteButton),
    );
  }

  function renderLetters(): void {
    const now = new Date();
    const records = getAllRecords();
    const sorted = sortRecords(records, now);
    const availableCount = records.filter(
      (record) => getLetterStatus(record, now) === 'available',
    ).length;

    countEl.textContent =
      records.length === 0
        ? '아직 봉인한 편지가 없어요'
        : `봉인한 편지 ${records.length}통 · 열 수 있는 편지 ${availableCount}통`;

    clearNode(grid);
    clearNode(empty);

    if (sorted.length === 0) {
      grid.hidden = true;
      empty.append(
        h(
          'div',
          { class: 'empty-state' },
          h(
            'div',
            { class: 'empty-art', attrs: { 'aria-hidden': 'true' } },
            h('div', { class: 'empty-envelope' }, svgIcon('mail', 42)),
            h('span', { class: 'empty-tape' }),
          ),
          h('h3', { text: '아직 봉인한 편지가 없어요' }),
          h('p', {
            text: '첫 편지를 써서 미래의 나에게 보내 보세요. 다른 기기에서 받은 .fletter 파일을 가져와도 돼요.',
          }),
          h(
            'a',
            { class: 'btn btn-primary', href: '#/write' },
            svgIcon('pen', 18),
            '새 편지 쓰기',
          ),
        ),
      );
      return;
    }

    grid.hidden = false;
    for (const record of sorted) {
      grid.append(buildCard(record, now));
    }
  }

  function renderBanners(): void {
    const state = getState();
    clearNode(banners);

    if (!state.storageAvailable) {
      const transientCount = state.records.filter((record) =>
        record.storageKey.startsWith('tmp_'),
      ).length;
      banners.append(
        h(
          'div',
          { class: 'notice-banner notice-banner--warning', attrs: { role: 'status' } },
          svgIcon('alert', 20),
          h(
            'div',
            { class: 'banner-copy' },
            h('strong', { text: '우체통 저장을 사용할 수 없어요' }),
            h('p', {
              text:
                (state.storageMessage ?? MESSAGES.storageUnavailable) +
                (transientCount > 0
                  ? ` 이 세션에만 보관된 편지가 ${transientCount}통 있어요.`
                  : ''),
            }),
          ),
        ),
      );
    }

    if (state.updateAvailable) {
      const updateButton = h(
        'button',
        {
          type: 'button',
          class: 'btn btn-secondary btn-small',
          on: { click: () => applyUpdate() },
        },
        svgIcon('refresh', 16),
        '새로고침',
      );
      banners.append(
        h(
          'div',
          { class: 'notice-banner notice-banner--update' },
          svgIcon('sparkle', 20),
          h(
            'div',
            { class: 'banner-copy' },
            h('strong', { text: '새 버전이 준비됐어요' }),
            h('p', { text: '새로고침하면 최신 버전으로 열려요. 쓰던 초안은 먼저 저장돼요.' }),
          ),
          updateButton,
        ),
      );
    }

    if (state.installAvailable && !state.settings.installDismissed) {
      const installButton = h(
        'button',
        {
          type: 'button',
          class: 'btn btn-secondary btn-small',
          on: {
            click: () => {
              void promptInstall().then((outcome) => {
                if (outcome === 'accepted') {
                  showToast('설치를 시작했어요. 홈 화면에서 열 수 있어요.', 'success');
                }
              });
            },
          },
        },
        svgIcon('install', 16),
        '앱으로 설치',
      );
      const dismissButton = h(
        'button',
        {
          type: 'button',
          class: 'btn btn-ghost btn-small',
          on: { click: () => void dismissInstall() },
        },
        '나중에',
      );
      banners.append(
        h(
          'div',
          { class: 'notice-banner notice-banner--install' },
          svgIcon('install', 20),
          h(
            'div',
            { class: 'banner-copy' },
            h('strong', { text: '홈 화면에 설치할 수 있어요' }),
            h('p', { text: '설치하면 오프라인에서도 편지를 쓰고 열어 볼 수 있어요.' }),
          ),
          h('div', { class: 'banner-actions' }, installButton, dismissButton),
        ),
      );
    }
  }

  async function handleFile(file: File): Promise<void> {
    setImportStatus('파일을 확인하는 중…');
    let sealed;
    try {
      sealed = await readAndValidateFile(file);
    } catch (error) {
      setImportStatus(
        error instanceof Error ? error.message : MESSAGES.importFailed,
        'error',
      );
      return;
    }

    const duplicates = findDuplicates(sealed.id);
    let choice: 'first' | 'overwrite' | 'copy' = 'first';
    let overwriteKey: string | undefined;

    if (duplicates.length > 0) {
      const target = duplicates[0]!;
      const picked = await openDuplicateDialog({
        count: duplicates.length,
        targetAddedAt: target.addedAt,
        targetKey: target.storageKey,
        trigger: importButton,
      });
      if (picked === 'cancel') {
        setImportStatus('가져오기를 취소했어요.');
        return;
      }
      choice = picked;
      overwriteKey = target.storageKey;
    }

    setImportStatus('편지를 보관하는 중…');
    try {
      const result = await importRecord(sealed, choice, overwriteKey);
      if (result.warning) showToast(result.warning, 'info');
      navigate(`#/letter/${encodeURIComponent(result.record.storageKey)}`);
    } catch (error) {
      setImportStatus(
        error instanceof Error ? error.message : MESSAGES.importFailed,
        'error',
      );
    }
  }

  function chooseFile(): void {
    hideImportStatus();
    fileInput.click();
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (file) void handleFile(file);
  });

  importButton.addEventListener('click', chooseFile);

  importZone.addEventListener('dragover', (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    importZone.classList.add('is-dragover');
  });
  importZone.addEventListener('dragleave', (event) => {
    if (
      event.relatedTarget instanceof Node &&
      importZone.contains(event.relatedTarget)
    ) {
      return;
    }
    importZone.classList.remove('is-dragover');
  });
  importZone.addEventListener('drop', (event) => {
    event.preventDefault();
    importZone.classList.remove('is-dragover');
    const files = event.dataTransfer?.files;
    if (!files || files.length === 0) return;
    if (files.length > 1) {
      setImportStatus('한 번에 한 파일만 가져올 수 있어요.', 'error');
      return;
    }
    const file = files[0];
    if (file) void handleFile(file);
  });

  const unsubscribe = subscribe(() => {
    renderBanners();
    renderLetters();
  });

  function refreshIfIdle(): void {
    if (grid.contains(document.activeElement)) return;
    renderLetters();
  }

  const interval = window.setInterval(refreshIfIdle, 60_000);
  const onFocus = (): void => refreshIfIdle();
  const onVisibility = (): void => {
    if (document.visibilityState === 'visible') refreshIfIdle();
  };
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onVisibility);

  renderBanners();
  renderLetters();
  root.append(view);

  // hero-import 버튼은 view에 붙은 뒤에 찾아서 연결한다.
  const heroImportButton = view.querySelector<HTMLButtonElement>('#hero-import');
  if (heroImportButton) {
    heroImportButton.addEventListener('click', chooseFile);
  }

  return () => {
    unsubscribe();
    window.clearInterval(interval);
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
