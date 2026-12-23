import { navigate } from '../app/router';
import {
  downloadCalendarInvite,
  downloadKeySheet,
  downloadSealed,
} from '../app/letter-service';
import { getState } from '../app/store';
import { MESSAGES } from '../data/messages';
import { formatDday, formatKoreanDateTime } from '../domain/letter';
import {
  buildCertificate,
  printCertificate,
  type CertificateOptions,
} from './certificate';
import { h, clearNode } from './dom';
import { svgIcon } from './icons';
import { showToast } from './toast';

export function mountCompletion(root: HTMLElement): () => void {
  const last = getState().lastSealed;
  if (!last) {
    queueMicrotask(() => {
      showToast('봉인 완료 정보를 찾을 수 없어요. 우체통에서 확인해 주세요.', 'info');
      navigate('#/mailbox', { replace: true });
    });
    return () => {};
  }

  const openAt = new Date(last.sealed.openAt);
  const options: CertificateOptions = {
    showRecipient: true,
    showTitle: true,
  };

  const certPreview = h('div', { class: 'cert-preview' });
  const renderPreview = (): void => {
    clearNode(certPreview);
    certPreview.append(
      buildCertificate(last.sealed, last.payload, options, last.fingerprint),
    );
  };
  renderPreview();

  const recipientToggle = h('input', {
    type: 'checkbox',
    id: 'completion-show-recipient',
    checked: options.showRecipient,
    on: {
      change: (event) => {
        options.showRecipient = (event.target as HTMLInputElement).checked;
        renderPreview();
      },
    },
  });
  const titleToggle = h('input', {
    type: 'checkbox',
    id: 'completion-show-title',
    checked: options.showTitle,
    on: {
      change: (event) => {
        options.showTitle = (event.target as HTMLInputElement).checked;
        renderPreview();
      },
    },
  });

  const downloadButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-primary btn-large',
      on: {
        click: () => {
          downloadSealed(last.sealed);
          showToast(MESSAGES.downloadAgain, 'success');
        },
      },
    },
    svgIcon('download', 19),
    '.fletter 다시 내려받기',
  );

  const calendarButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-secondary btn-large',
      on: {
        click: () => {
          try {
            downloadCalendarInvite(last.sealed);
            showToast(MESSAGES.calendarDownloaded, 'success');
          } catch {
            showToast(MESSAGES.calendarFailed, 'error');
          }
        },
      },
    },
    svgIcon('calendar', 18),
    '열람일 캘린더에 추가',
  );

  const printButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-secondary btn-large',
      on: {
        click: () => {
          printCertificate(last.sealed, last.payload, options, last.fingerprint);
        },
      },
    },
    svgIcon('print', 18),
    '인증서 인쇄',
  );

  const checklist = h(
    'fieldset',
    { class: 'backup-checklist' },
    h('legend', { text: '보관 체크리스트' }),
    h(
      'label',
      { class: 'checkbox-row' },
      h('input', { type: 'checkbox' }),
      h('span', { text: '.fletter 파일을 내려받았어요' }),
    ),
    h(
      'label',
      { class: 'checkbox-row' },
      h('input', { type: 'checkbox' }),
      h('span', { text: '비밀번호를 안전한 곳에 적어 두었어요' }),
    ),
    h(
      'label',
      { class: 'checkbox-row' },
      h('input', { type: 'checkbox' }),
      h('span', { text: '열람일을 캘린더에 추가했어요' }),
    ),
  );

  const banners: HTMLElement[] = [];
  if (last.storageWarning) {
    banners.push(
      h(
        'div',
        { class: 'notice-banner notice-banner--warning', attrs: { role: 'status' } },
        svgIcon('alert', 20),
        h(
          'div',
          { class: 'banner-copy' },
          h('strong', { text: '파일을 꼭 보관해 주세요' }),
          h('p', { text: last.storageWarning }),
        ),
      ),
    );
  } else if (!last.keepLocal) {
    banners.push(
      h(
        'div',
        { class: 'notice-banner notice-banner--info' },
        svgIcon('info', 20),
        h(
          'div',
          { class: 'banner-copy' },
          h('strong', { text: '파일로만 보관했어요' }),
          h('p', { text: MESSAGES.keepLocalOff }),
        ),
      ),
    );
  } else if (last.stored) {
    banners.push(
      h(
        'div',
        { class: 'notice-banner notice-banner--success' },
        svgIcon('check', 20),
        h(
          'div',
          { class: 'banner-copy' },
          h('strong', { text: '이 기기 우체통에 보관했어요' }),
          h('p', { text: '파일도 함께 보관하면 브라우저 저장소가 지워져도 편지를 다시 열 수 있어요.' }),
        ),
      ),
    );
  }

  const keySection =
    last.recoveryCode || last.guardianCode
      ? h(
          'section',
          {
            class: 'key-panel paper-panel',
            attrs: { 'aria-labelledby': 'key-panel-title' },
          },
          h(
            'div',
            { class: 'key-panel-head' },
            h('div', null,
              h('p', { class: 'eyebrow', text: '잠금 해제 준비' }),
              h('h2', {
                class: 'import-title',
                id: 'key-panel-title',
                text: '복구·보관자 키를 안전한 곳에 옮겨 적으세요',
              }),
              h('p', {
                class: 'storage-line',
                text: '이 화면을 벗어나면 다시 보여 주지 않아요. .fletter 파일과 따로 보관하고, 보관자 키는 믿을 수 있는 사람에게만 전달하세요.',
              }),
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn-secondary',
                on: {
                  click: () => {
                    try {
                      downloadKeySheet(
                        last.sealed,
                        last.recoveryCode,
                        last.guardianCode,
                      );
                      showToast('복구·보관자 키 메모를 내려받았어요.', 'success');
                    } catch {
                      showToast('키 메모를 저장하지 못했어요.', 'error');
                    }
                  },
                },
              },
              svgIcon('download', 17),
              '키 메모 저장(.txt)',
            ),
          ),
          h(
            'div',
            { class: 'key-grid' },
            last.recoveryCode
              ? h(
                  'div',
                  { class: 'key-card' },
                  h('span', { class: 'key-label', text: '복구 코드' }),
                  h('code', { class: 'key-code', text: last.recoveryCode }),
                  h('p', {
                    class: 'field-hint',
                    text: '비밀번호를 잊었을 때 비밀번호 대신 사용해요.',
                  }),
                )
              : null,
            last.guardianCode
              ? h(
                  'div',
                  { class: 'key-card' },
                  h('span', { class: 'key-label', text: '보관자 키' }),
                  h('code', { class: 'key-code', text: last.guardianCode }),
                  h('p', {
                    class: 'field-hint',
                    text: '열람일에 보관자와 함께 사용해요. 열람일 전에는 건네지 않는 약속이 필요해요.',
                  }),
                )
              : null,
          ),
        )
      : null;

  const view = h(
    'section',
    { class: 'view completion-view' },
    h(
      'div',
      { class: 'completion-hero' },
      h(
        'div',
        { class: 'completion-seal', attrs: { 'aria-hidden': 'true' } },
        svgIcon('lock', 30),
        h('span', { text: 'SEALED' }),
      ),
      h('p', { class: 'eyebrow', text: '봉인 완료' }),
      h('h1', { class: 'view-title', text: '편지가 봉인되었어요.' }),
      h(
        'p',
        { class: 'completion-date' },
        svgIcon('calendar', 18),
        `${formatKoreanDateTime(openAt)}에 열 수 있어요.`,
      ),
      h('p', {
        class: 'completion-dday',
        text: `잠금 해제까지 ${formatDday(openAt, new Date())}`,
      }),
    ),
    ...banners,
    keySection,
    h(
      'div',
      { class: 'completion-layout' },
      h(
        'section',
        { class: 'completion-cert', attrs: { 'aria-labelledby': 'cert-section-title' } },
        h(
          'div',
          { class: 'section-head' },
          h(
            'div',
            null,
            h('p', { class: 'eyebrow', text: '봉인 인증서' }),
            h('h2', {
              class: 'section-title',
              id: 'cert-section-title',
              text: '책상 앞에 붙여 둘 카드',
            }),
          ),
        ),
        h(
          'div',
          { class: 'cert-options' },
          h(
            'label',
            { class: 'checkbox-row', attrs: { for: 'completion-show-recipient' } },
            recipientToggle,
            h('span', { text: '받는 사람 표시' }),
          ),
          h(
            'label',
            { class: 'checkbox-row', attrs: { for: 'completion-show-title' } },
            titleToggle,
            h('span', { text: '제목 표시' }),
          ),
        ),
        certPreview,
        h(
          'p',
          { class: 'side-note' },
          '인증서에는 편지 본문이 들어가지 않아요. 파일 지문은 내려받은 .fletter 파일의 SHA-256 앞 16자리예요.',
        ),
      ),
      h(
        'aside',
        { class: 'completion-actions', attrs: { 'aria-label': '다음 할 일' } },
        h('h2', { class: 'completion-actions-title', text: '이제 파일을 보관하세요' }),
        h(
          'div',
          { class: 'seal-notice' },
          svgIcon('shield', 19),
          h(
            'div',
            null,
            h('p', { text: MESSAGES.recoveryNotice }),
            h('p', {
              text: '자동 다운로드가 안 됐다면 아래 버튼으로 다시 내려받아 주세요.',
            }),
          ),
        ),
        checklist,
        h(
          'div',
          { class: 'completion-button-stack' },
          downloadButton,
          calendarButton,
          printButton,
        ),
        h(
          'a',
          { class: 'btn btn-secondary btn-large', href: '#/mailbox' },
          svgIcon('mail', 18),
          '우체통으로',
        ),
      ),
    ),
  );

  root.append(view);

  return () => {
    clearNode(certPreview);
  };
}
