import { navigate } from '../app/router';
import { getState, subscribe } from '../app/store';
import {
  clearSessionPayload,
  deleteRecord,
  downloadCalendarInvite,
  exportText,
  getRecord,
  getSessionAttachments,
  getSessionPayload,
  isTransientRecord,
  openRecord,
} from '../app/letter-service';
import { MESSAGES } from '../data/messages';
import { formatFileSize } from '../domain/format';
import {
  calendarDaysUntil,
  formatDateDot,
  formatKoreanDateTime,
  formatTime,
} from '../domain/letter';
import type {
  DecryptedAttachment,
  LetterPayload,
  LetterRecord,
  OpenCredentials,
} from '../domain/types';
import { h, clearNode } from './dom';
import { svgIcon } from './icons';
import { openCertificateDialog, printLetter } from './certificate';
import { openConfirmDialog } from './dialog';
import { showToast } from './toast';

type ViewMode = 'missing' | 'lock' | 'unlock' | 'read';

const IDLE_LOCK_MS = 120_000;

export function mountLetterView(
  root: HTMLElement,
  storageKey: string,
): () => void {
  let record: LetterRecord | undefined = getRecord(storageKey);
  let payload: LetterPayload | null = null;
  let attachments: DecryptedAttachment[] = [];
  let mode: ViewMode = 'missing';
  let nextTimer: number | null = null;
  let lastLockTitle = '';
  let opening = false;
  let largeText = false;
  let readActive = false;
  let idleTimer: number | null = null;
  let attachmentUrls: string[] = [];

  const content = h('div', { class: 'letter-view-content' });
  const live = h('p', {
    class: 'sr-only',
    role: 'status',
    attrs: { 'aria-live': 'polite' },
  });
  const view = h(
    'section',
    { class: 'view letter-view', id: 'letter-view' },
    content,
    live,
  );

  function announce(text: string): void {
    live.textContent = '';
    window.setTimeout(() => {
      live.textContent = text;
    }, 40);
  }

  function transientBanner(): HTMLElement {
    if (!record || !isTransientRecord(record)) return h('span', { hidden: true });
    return h(
      'div',
      { class: 'notice-banner notice-banner--info' },
      svgIcon('info', 20),
      h(
        'div',
        { class: 'banner-copy' },
        h('strong', { text: '이 세션에만 보관된 편지예요' }),
        h('p', { text: MESSAGES.transientRecord }),
      ),
    );
  }

  function createPasswordToggle(input: HTMLInputElement): HTMLButtonElement {
    const label = h('span', { text: '보기' });
    const button = h(
      'button',
      {
        type: 'button',
        class: 'password-toggle',
        attrs: {
          'aria-pressed': 'false',
          'aria-label': '비밀번호 보기',
        },
        on: {
          click: () => {
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            button.setAttribute('aria-pressed', String(show));
            button.setAttribute(
              'aria-label',
              show ? '비밀번호 숨기기' : '비밀번호 보기',
            );
            label.textContent = show ? '숨기기' : '보기';
            clearNode(button);
            button.append(svgIcon(show ? 'eyeOff' : 'eye', 18), label);
          },
        },
      },
      svgIcon('eye', 18),
      label,
    );
    return button;
  }

  function renderMissing(): void {
    clearNode(content);
    content.append(
      h(
        'div',
        { class: 'view-top' },
        h(
          'a',
          { class: 'back-link', href: '#/mailbox' },
          svgIcon('arrowLeft', 17),
          '우체통',
        ),
      ),
      h(
        'article',
        { class: 'missing-card paper-panel' },
        h('div', { class: 'missing-icon', attrs: { 'aria-hidden': 'true' } }, svgIcon('mail', 34)),
        h('p', { class: 'eyebrow', text: '찾을 수 없어요' }),
        h('h1', { class: 'view-title', text: '편지를 찾을 수 없어요' }),
        h('p', {
          class: 'lede',
          text: '이 기기의 우체통에서 삭제됐거나, 아직 가져오지 않은 편지예요. .fletter 파일이 있다면 다시 가져와 보세요.',
        }),
        h(
          'a',
          { class: 'btn btn-primary', href: '#/mailbox' },
          svgIcon('arrowLeft', 18),
          '우체통으로 돌아가기',
        ),
      ),
    );
  }

  function lockTitleText(openAt: Date, now: Date): string {
    const days = calendarDaysUntil(openAt, now);
    return days > 0 ? `아직 ${days}일 남았어요` : `오늘 ${formatTime(openAt)}에 열 수 있어요`;
  }

  function renderLock(): void {
    if (!record) return;
    mode = 'lock';
    readActive = false;
    clearIdleTimer();
    clearConceal();
    clearAttachmentUrls();
    delete view.dataset.readingTheme;
    const now = new Date();
    const openAt = new Date(record.openAt);
    const title = lockTitleText(openAt, now);
    lastLockTitle = title;

    const titleEl = h('h1', {
      class: 'view-title lock-title',
      id: 'lock-title',
      text: title,
    });
    const certButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-secondary',
        on: { click: () => openCertificateDialog(record!, null, certButton) },
      },
      svgIcon('print', 17),
      '인증서 보기',
    );
    const calendarButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-secondary',
        on: {
          click: () => {
            if (!record) return;
            try {
              downloadCalendarInvite(record);
              showToast(MESSAGES.calendarDownloaded, 'success');
            } catch {
              showToast(MESSAGES.calendarFailed, 'error');
            }
          },
        },
      },
      svgIcon('calendar', 17),
      '캘린더에 추가',
    );

    clearNode(content);
    content.append(
      h(
        'div',
        { class: 'view-top' },
        h(
          'a',
          { class: 'back-link', href: '#/mailbox' },
          svgIcon('arrowLeft', 17),
          '우체통',
        ),
      ),
      transientBanner(),
      h(
        'article',
        { class: 'lock-card paper-panel' },
        h(
          'div',
          { class: 'lock-art', attrs: { 'aria-hidden': 'true' } },
          h(
            'div',
            { class: 'lock-stamp' },
            svgIcon('lock', 30),
            h('span', { text: 'SEALED' }),
          ),
          h('span', { class: 'lock-tape' }),
        ),
        h('p', { class: 'eyebrow', text: '아직 잠겨 있어요' }),
        titleEl,
        h(
          'p',
          { class: 'lock-date' },
          svgIcon('calendar', 18),
          `${formatKoreanDateTime(openAt)}에 열 수 있어요.`,
        ),
        h('p', {
          class: 'lock-lede',
          text: '그날이 되면 여기에서 비밀번호를 입력해 편지를 열 수 있어요. 비밀번호 입력칸은 열람일이 되어야 나타나요.',
        }),
        h(
          'div',
          { class: 'seal-notice' },
          svgIcon('clock', 19),
          h('p', { text: MESSAGES.timeLockNotice }),
        ),
        h(
          'div',
          { class: 'lock-actions' },
          certButton,
          calendarButton,
          h(
            'a',
            { class: 'btn btn-primary', href: '#/mailbox' },
            svgIcon('arrowLeft', 17),
            '우체통으로',
          ),
        ),
      ),
    );
  }

  function renderUnlock(): void {
    if (!record) return;
    mode = 'unlock';
    readActive = false;
    clearIdleTimer();
    clearConceal();
    delete view.dataset.readingTheme;
    const openAt = new Date(record.openAt);
    const hasRecovery =
      record.version === 2 && Boolean(record.keyWraps.recovery);
    const hasGuardian =
      record.version === 2 && Boolean(record.keyWraps.guardian);
    let useRecovery = false;

    const passwordInput = h('input', {
      type: 'password',
      id: 'unlock-password',
      name: 'password',
      class: 'input',
      autocomplete: 'new-password',
      spellcheck: false,
      attrs: {
        autocapitalize: 'off',
        autocorrect: 'off',
        'aria-describedby': 'unlock-error',
      },
    });
    const recoveryInput = hasRecovery
      ? h('input', {
          type: 'text',
          id: 'unlock-recovery',
          name: 'recoveryCode',
          class: 'input code-input',
          autocomplete: 'off',
          spellcheck: false,
          placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX',
          attrs: {
            autocapitalize: 'characters',
            autocorrect: 'off',
            'aria-describedby': 'unlock-error',
          },
        })
      : null;
    const guardianInput = hasGuardian
      ? h('input', {
          type: 'text',
          id: 'unlock-guardian',
          name: 'guardianCode',
          class: 'input code-input',
          autocomplete: 'off',
          spellcheck: false,
          placeholder: '보관자에게 받은 키',
          attrs: {
            autocapitalize: 'characters',
            autocorrect: 'off',
            'aria-describedby': 'unlock-error',
          },
        })
      : null;
    const passwordError = h('p', {
      class: 'field-error',
      id: 'unlock-error',
      role: 'alert',
      hidden: true,
    });
    const submitLabel = h('span', { text: '편지 열기' });
    const submitButton = h(
      'button',
      { type: 'submit', class: 'btn btn-primary btn-large', id: 'unlock-submit' },
      svgIcon('unlock', 18),
      submitLabel,
    );
    const toggle = createPasswordToggle(passwordInput);
    const certButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-secondary',
        on: { click: () => openCertificateDialog(record!, null, certButton) },
      },
      svgIcon('print', 17),
      '인증서 보기',
    );

    const credentialFields = h('div', { class: 'credential-fields' });
    const modeToggleButton = hasRecovery
      ? h(
          'button',
          {
            type: 'button',
            class: 'link-button',
            id: 'unlock-mode-toggle',
            attrs: { 'aria-pressed': 'false' },
            on: {
              click: () => {
                useRecovery = !useRecovery;
                clearError();
                renderCredentialFields();
                (useRecovery ? recoveryInput : passwordInput)?.focus();
              },
            },
          },
          '비밀번호 대신 복구 코드로 열기',
        )
      : null;

    function clearError(): void {
      passwordError.textContent = '';
      passwordError.hidden = true;
      passwordInput.removeAttribute('aria-invalid');
      recoveryInput?.removeAttribute('aria-invalid');
      guardianInput?.removeAttribute('aria-invalid');
    }

    function showError(message: string, focusEl: HTMLElement | null): void {
      passwordError.textContent = message;
      passwordError.hidden = false;
      focusEl?.setAttribute('aria-invalid', 'true');
      focusEl?.focus();
    }

    function renderCredentialFields(): void {
      clearNode(credentialFields);
      if (useRecovery && recoveryInput) {
        credentialFields.append(
          h(
            'div',
            { class: 'field' },
            h(
              'label',
              { class: 'field-label', attrs: { for: 'unlock-recovery' } },
              '복구 코드',
            ),
            recoveryInput,
            h('p', {
              class: 'field-hint',
              text: '봉인할 때 만든 복구 코드를 입력하세요. 대소문자와 하이픈은 자동으로 맞춰져요.',
            }),
          ),
        );
      } else {
        credentialFields.append(
          h(
            'div',
            { class: 'field' },
            h(
              'label',
              { class: 'field-label', attrs: { for: 'unlock-password' } },
              '봉인할 때 정한 비밀번호',
            ),
            h('div', { class: 'password-row' }, passwordInput, toggle),
          ),
        );
      }
      if (guardianInput) {
        credentialFields.append(
          h(
            'div',
            { class: 'field' },
            h(
              'label',
              { class: 'field-label', attrs: { for: 'unlock-guardian' } },
              '보관자 키',
            ),
            guardianInput,
            h('p', {
              class: 'field-hint',
              text: '열람일 전에 보관자에게 받은 키를 함께 입력하세요. 보관자 키가 없으면 열 수 없어요.',
            }),
          ),
        );
      }
      if (modeToggleButton) {
        modeToggleButton.textContent = useRecovery
          ? '비밀번호로 열기'
          : '비밀번호 대신 복구 코드로 열기';
        modeToggleButton.setAttribute('aria-pressed', String(useRecovery));
      }
    }

    for (const input of [passwordInput, recoveryInput, guardianInput]) {
      input?.addEventListener('input', clearError);
    }

    const form = h(
      'form',
      { class: 'unlock-form', novalidate: true },
      credentialFields,
      passwordError,
      ...(modeToggleButton ? [modeToggleButton] : []),
      submitButton,
    );

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (opening || !record) return;
      clearError();

      const credentials: OpenCredentials = {};
      if (useRecovery) {
        const recoveryCode = recoveryInput?.value.trim() ?? '';
        if (!recoveryCode) {
          showError('복구 코드를 입력해 주세요.', recoveryInput);
          return;
        }
        credentials.recoveryCode = recoveryCode;
      } else {
        const password = passwordInput.value;
        if (!password) {
          showError('비밀번호를 입력해 주세요.', passwordInput);
          return;
        }
        credentials.password = password;
      }
      if (guardianInput) {
        const guardianCode = guardianInput.value.trim();
        if (!guardianCode) {
          showError(
            '보관자 키를 함께 입력해 주세요.',
            guardianInput,
          );
          return;
        }
        credentials.guardianCode = guardianCode;
      }

      opening = true;
      passwordInput.disabled = true;
      toggle.disabled = true;
      if (recoveryInput) recoveryInput.disabled = true;
      if (guardianInput) guardianInput.disabled = true;
      if (modeToggleButton) modeToggleButton.disabled = true;
      submitButton.disabled = true;
      submitLabel.textContent = '여는 중…';

      void openRecord(record, credentials)
        .then((result) => {
          opening = false;
          payload = result.payload;
          attachments = result.attachments;
          record = result.record;
          mode = 'read';
          renderRead();
          announce('편지를 열었어요.');
        })
        .catch((error: unknown) => {
          opening = false;
          passwordInput.disabled = false;
          toggle.disabled = false;
          if (recoveryInput) {
            recoveryInput.disabled = false;
            recoveryInput.value = '';
          }
          if (guardianInput) {
            guardianInput.disabled = false;
            guardianInput.value = '';
          }
          if (modeToggleButton) modeToggleButton.disabled = false;
          submitButton.disabled = false;
          submitLabel.textContent = '편지 열기';
          passwordInput.value = '';
          showError(
            error instanceof Error ? error.message : MESSAGES.openFailed,
            useRecovery ? recoveryInput : passwordInput,
          );
        });
    });

    renderCredentialFields();

    const lateDays = Math.floor(
      Math.max(0, Date.now() - openAt.getTime()) / 86_400_000,
    );
    const eyebrow = lateDays >= 1 ? '늦게 도착한 편지' : '열람일이 되었어요';
    const latePrefix =
      lateDays >= 1 ? `${lateDays}일 늦게 도착했어요. ` : '';

    clearNode(content);
    content.append(
      h(
        'div',
        { class: 'view-top' },
        h(
          'a',
          { class: 'back-link', href: '#/mailbox' },
          svgIcon('arrowLeft', 17),
          '우체통',
        ),
      ),
      transientBanner(),
      h(
        'article',
        { class: 'unlock-card paper-panel' },
        h(
          'div',
          { class: 'unlock-art', attrs: { 'aria-hidden': 'true' } },
          h('div', { class: 'unlock-stamp' }, svgIcon(hasGuardian ? 'shield' : 'unlock', 28)),
        ),
        h('p', { class: 'eyebrow', text: eyebrow }),
        h('h1', { class: 'view-title', text: '편지를 열어 볼까요?' }),
        h(
          'p',
          { class: 'lock-date' },
          svgIcon('calendar', 18),
          `${formatKoreanDateTime(openAt)}에 열 수 있어요.`,
        ),
        h('p', {
          class: 'lock-lede',
          text: `${latePrefix}봉인할 때 정한 비밀번호${
            hasRecovery ? ' 또는 복구 코드' : ''
          }${hasGuardian ? '와 보관자 키' : ''}를 입력하면 편지가 열려요. 입력한 값은 이 기기 밖으로 나가지 않아요.`,
        }),
        form,
        h(
          'div',
          { class: 'lock-actions' },
          certButton,
          h(
            'a',
            { class: 'btn btn-secondary', href: '#/mailbox' },
            svgIcon('arrowLeft', 17),
            '우체통으로',
          ),
        ),
      ),
    );
  }

  function renderRead(): void {
    if (!record || !payload) return;
    mode = 'read';
    readActive = true;
    clearConceal();
    clearAttachmentUrls();
    view.dataset.readingTheme = getState().settings.readingTheme;
    const openAt = new Date(record.openAt);
    const openedAt = new Date(record.openedAt ?? Date.now());

    const printButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-primary',
        on: { click: () => printLetter(record!, payload!) },
      },
      svgIcon('print', 17),
      '편지 인쇄',
    );
    const certButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-secondary',
        on: { click: () => openCertificateDialog(record!, payload!, certButton) },
      },
      svgIcon('print', 17),
      '인증서 인쇄',
    );
    const exportButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-secondary',
        on: {
          click: () => {
            void handleExport(exportButton);
          },
        },
      },
      svgIcon('fileText', 17),
      '텍스트로 내보내기',
    );
    const textToggleLabel = h('span', { text: '글자 크게' });
    const textToggle = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-ghost',
        attrs: { 'aria-pressed': 'false' },
        on: {
          click: () => {
            largeText = !largeText;
            letterPaper.classList.toggle('is-large-text', largeText);
            textToggle.setAttribute('aria-pressed', String(largeText));
            textToggleLabel.textContent = largeText ? '기본 글씨' : '글자 크게';
          },
        },
      },
      svgIcon('fileText', 17),
      textToggleLabel,
    );
    const deleteButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-danger',
        on: {
          click: () => {
            void handleDelete(deleteButton);
          },
        },
      },
      svgIcon('trash', 17),
      '삭제',
    );

    async function handleExport(trigger: HTMLElement): Promise<void> {
      const ok = await openConfirmDialog({
        title: '텍스트 파일로 내보낼까요?',
        message:
          '암호화되지 않은 텍스트 파일로 내보내요. 이 파일을 읽으면 누구든 편지 내용을 볼 수 있어요.',
        confirmLabel: '텍스트로 내보내기',
        cancelLabel: '취소',
        trigger,
      });
      if (!ok || !record || !payload) return;
      try {
        exportText(record, payload);
        showToast(MESSAGES.exportedText, 'success');
      } catch {
        showToast('텍스트 파일을 내보내지 못했어요.', 'error');
      }
    }

    async function handleDelete(trigger: HTMLElement): Promise<void> {
      if (!record) return;
      const ok = await openConfirmDialog({
        title: '이 편지를 우체통에서 삭제할까요?',
        message:
          '이 기기의 우체통에서만 삭제돼요. 내려받은 .fletter 파일은 그대로 남아요.',
        confirmLabel: '삭제하기',
        cancelLabel: '취소',
        tone: 'danger',
        trigger,
      });
      if (!ok || !record) return;
      try {
        await deleteRecord(record.storageKey);
        payload = null;
        showToast(MESSAGES.deleted, 'success');
        navigate('#/mailbox');
      } catch (error) {
        showToast(
          error instanceof Error ? error.message : MESSAGES.deleteFailed,
          'error',
        );
      }
    }

    const heading = h('h1', {
      class: 'view-title read-title',
      text: `${payload.recipient}에게`,
    });

    const letterPaper = h(
      'article',
      {
        class: 'letter-paper letter-paper--read is-opening',
        dataset: { theme: payload.theme },
        attrs: { 'aria-label': '편지 본문' },
      },
      h('p', { class: 'letter-date', text: formatDateDot(openAt) }),
      h('h2', {
        class: 'letter-title',
        text: payload.title || '제목 없음',
      }),
      h('div', { class: 'letter-rule', attrs: { 'aria-hidden': 'true' } }),
      h('div', { class: 'letter-body', text: payload.body }),
      h('p', { class: 'letter-sign', text: '미래의 나에게' }),
    );

    const attachmentSection =
      attachments.length > 0
        ? h(
            'section',
            {
              class: 'read-attachments',
              attrs: { 'aria-labelledby': 'read-attachments-title' },
            },
            h('h2', {
              class: 'read-attachments-title',
              id: 'read-attachments-title',
              text: '함께 봉인한 첨부',
            }),
            ...attachments.map((attachment) => {
              const isImage = attachment.meta.kind === 'image';
              const url = URL.createObjectURL(
                new Blob([attachment.data as unknown as BlobPart], {
                  type: attachment.meta.mime,
                }),
              );
              attachmentUrls.push(url);
              const media = isImage
                ? h('img', {
                    class: 'read-attachment-image',
                    src: url,
                    alt: `${attachment.meta.name} 사진`,
                  })
                : h('audio', {
                    class: 'read-attachment-audio',
                    attrs: { controls: '', preload: 'metadata' },
                    src: url,
                  });
              return h(
                'div',
                { class: 'read-attachment' },
                media,
                h(
                  'div',
                  { class: 'read-attachment-meta' },
                  h('strong', { text: attachment.meta.name }),
                  h('span', {
                    text: `${isImage ? '사진' : '음성'} · ${formatFileSize(attachment.meta.size)}`,
                  }),
                  h(
                    'a',
                    {
                      class: 'btn btn-secondary btn-small',
                      href: url,
                      download: attachment.meta.name,
                    },
                    svgIcon('download', 16),
                    isImage ? '사진 저장' : '음성 저장',
                  ),
                ),
              );
            }),
          )
        : h('span', { hidden: true });

    clearNode(content);
    content.append(
      h(
        'div',
        { class: 'view-top' },
        h(
          'a',
          { class: 'back-link', href: '#/mailbox' },
          svgIcon('arrowLeft', 17),
          '우체통',
        ),
      ),
      transientBanner(),
      h(
        'header',
        { class: 'view-heading read-heading' },
        h('p', { class: 'eyebrow', text: '열람 성공' }),
        heading,
        h('p', {
          class: 'lede',
          text: `${formatKoreanDateTime(openedAt)}에 열었어요. 편지 본문은 이 화면을 벗어나면 메모리에서 지워져요.`,
        }),
      ),
      letterPaper,
      attachmentSection,
      h(
        'div',
        { class: 'read-actions', attrs: { role: 'group', 'aria-label': '편지 후처리' } },
        printButton,
        certButton,
        textToggle,
        exportButton,
        deleteButton,
        h(
          'a',
          { class: 'btn btn-ghost', href: '#/mailbox' },
          svgIcon('arrowLeft', 17),
          '우체통으로',
        ),
      ),
    );

    heading.focus({ preventScroll: true });
    armIdleTimer();
  }

  function clearAttachmentUrls(): void {
    for (const url of attachmentUrls) URL.revokeObjectURL(url);
    attachmentUrls = [];
  }

  function clearIdleTimer(): void {
    if (idleTimer !== null) {
      window.clearTimeout(idleTimer);
      idleTimer = null;
    }
  }

  function clearConceal(): void {
    view.classList.remove('is-concealed');
  }

  function armIdleTimer(): void {
    clearIdleTimer();
    if (mode !== 'read' || !getState().settings.sharedDeviceMode) return;
    idleTimer = window.setTimeout(() => {
      if (mode === 'read') {
        lockRead('공용 기기 모드라 자리를 비운 동안 편지가 다시 잠겼어요.');
      }
    }, IDLE_LOCK_MS);
  }

  function onReadActivity(): void {
    if (mode === 'read' && getState().settings.sharedDeviceMode) {
      armIdleTimer();
    }
  }

  function lockRead(message: string): void {
    if (mode !== 'read') return;
    payload = null;
    attachments = [];
    clearAttachmentUrls();
    clearIdleTimer();
    clearConceal();
    readActive = false;
    clearSessionPayload(storageKey);
    const now = Date.now();
    if (record && now >= Date.parse(record.openAt)) renderUnlock();
    else renderLock();
    announce(message);
  }

  function updateLockTitle(now: Date): void {
    if (mode !== 'lock' || !record) return;
    const title = lockTitleText(new Date(record.openAt), now);
    if (title === lastLockTitle) return;
    lastLockTitle = title;
    const titleEl = content.querySelector<HTMLElement>('#lock-title');
    if (titleEl) titleEl.textContent = title;
    announce(title);
  }

  function tick(): void {
    if (!record) return;
    const now = new Date();
    const openTime = Date.parse(record.openAt);

    if (mode === 'lock') {
      if (now.getTime() >= openTime) {
        renderUnlock();
        announce('이제 편지를 열 수 있어요.');
      } else {
        updateLockTitle(now);
      }
    } else if (mode === 'unlock' && now.getTime() < openTime) {
      renderLock();
      announce('기기 시간이 열람일 전으로 돌아가 다시 잠겼어요.');
    } else if (mode === 'read' && payload && now.getTime() < openTime) {
      lockRead('기기 시간이 열람일 전으로 돌아가 편지를 다시 잠갔어요.');
    }

    scheduleNext();
  }

  function scheduleNext(): void {
    if (nextTimer !== null) {
      window.clearTimeout(nextTimer);
      nextTimer = null;
    }
    if (!record) return;
    const now = Date.now();
    const openTime = Date.parse(record.openAt);
    const delay =
      now < openTime ? Math.min(60_000, Math.max(250, openTime - now + 50)) : 60_000;
    nextTimer = window.setTimeout(tick, delay);
  }

  function onFocus(): void {
    if (document.visibilityState === 'hidden') return;
    tick();
  }

  function onVisibilityChange(): void {
    if (document.visibilityState === 'hidden') {
      if (mode === 'read' && readActive) {
        if (getState().settings.sharedDeviceMode) {
          lockRead('탭을 떠난 동안 편지가 다시 잠겼어요.');
        } else {
          view.classList.add('is-concealed');
        }
      }
      return;
    }
    clearConceal();
    tick();
  }

  if (!record) {
    renderMissing();
  } else {
    const existingPayload = getSessionPayload(storageKey);
    if (existingPayload) {
      payload = existingPayload;
      attachments = getSessionAttachments(storageKey);
      renderRead();
    } else if (Date.now() < Date.parse(record.openAt)) {
      renderLock();
    } else {
      renderUnlock();
    }
  }

  const unsubscribe = subscribe(() => {
    if (mode !== 'read') return;
    view.dataset.readingTheme = getState().settings.readingTheme;
    if (getState().settings.sharedDeviceMode) armIdleTimer();
    else clearIdleTimer();
  });

  root.append(view);
  scheduleNext();
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onVisibilityChange);
  document.addEventListener('pointerdown', onReadActivity);
  document.addEventListener('keydown', onReadActivity);

  return () => {
    unsubscribe();
    if (nextTimer !== null) {
      window.clearTimeout(nextTimer);
      nextTimer = null;
    }
    clearIdleTimer();
    clearConceal();
    clearAttachmentUrls();
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    document.removeEventListener('pointerdown', onReadActivity);
    document.removeEventListener('keydown', onReadActivity);
    clearSessionPayload(storageKey);
  };
}
