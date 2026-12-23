import { h, clearNode } from './dom';
import { svgIcon } from './icons';
import { showDialog } from './dialog';
import { printNode } from './print';
import { formatFingerprint, getFileFingerprint } from '../crypto/fingerprint';
import { MESSAGES } from '../data/messages';
import {
  formatDateDot,
  formatDateTimeDot,
  getSealCode,
} from '../domain/letter';
import type { LetterPayload, SealedLetter } from '../domain/types';

export interface CertificateOptions {
  showRecipient: boolean;
  showTitle: boolean;
}

export function buildCertificate(
  sealed: SealedLetter,
  payload: LetterPayload | null,
  options: CertificateOptions,
  fingerprint?: string | null,
): HTMLElement {
  const createdAt = new Date(sealed.createdAt);
  const openAt = new Date(sealed.openAt);

  const rows: HTMLElement[] = [];
  if (payload && options.showRecipient) {
    rows.push(
      h(
        'div',
        { class: 'cert-row' },
        h('span', { class: 'cert-label', text: '받는 사람' }),
        h('span', { class: 'cert-value', text: payload.recipient }),
      ),
    );
  }
  if (payload && options.showTitle) {
    rows.push(
      h(
        'div',
        { class: 'cert-row' },
        h('span', { class: 'cert-label', text: '제목' }),
        h('span', { class: 'cert-value', text: payload.title || '제목 없음' }),
      ),
    );
  }
  rows.push(
    h(
      'div',
      { class: 'cert-row' },
      h('span', { class: 'cert-label', text: '봉인 번호' }),
      h('span', {
        class: 'cert-value cert-mono',
        text: `No. ${getSealCode(sealed.id)}`,
      }),
    ),
    h(
      'div',
      { class: 'cert-row' },
      h('span', { class: 'cert-label', text: '봉인일' }),
      h('span', { class: 'cert-value cert-mono', text: formatDateTimeDot(createdAt) }),
    ),
    h(
      'div',
      { class: 'cert-row' },
      h('span', { class: 'cert-label', text: '열람일' }),
      h('span', { class: 'cert-value cert-mono', text: formatDateTimeDot(openAt) }),
    ),
  );

  if (fingerprint) {
    rows.push(
      h(
        'div',
        { class: 'cert-row' },
        h('span', { class: 'cert-label', text: '파일 지문' }),
        h('span', {
          class: 'cert-value cert-mono',
          text: formatFingerprint(fingerprint),
          title: '내려받은 .fletter 파일의 SHA-256 앞 16자리',
        }),
      ),
    );
  }

  rows.push(
    h(
      'div',
      { class: 'cert-row cert-row--id' },
      h('span', { class: 'cert-label', text: 'ID' }),
      h('span', { class: 'cert-value cert-mono cert-id', text: sealed.id }),
    ),
  );

  const certificate = h(
    'article',
    { class: 'certificate', attrs: { 'aria-label': '봉인 인증서' } },
    h(
      'div',
      { class: 'cert-top' },
      h(
        'div',
        null,
        h('p', { class: 'cert-kicker', text: 'TIME CAPSULE' }),
        h('h2', { class: 'cert-title', text: '봉인 인증서' }),
        h('p', { class: 'cert-date', text: formatDateDot(createdAt) }),
      ),
      h(
        'div',
        { class: 'cert-postmark', attrs: { 'aria-hidden': 'true' } },
        h('span', { text: 'TIME' }),
        h('strong', { text: 'CAPSULE' }),
        h('span', { text: 'LOCAL ONLY' }),
      ),
    ),
    h('div', { class: 'cert-rows' }, ...rows),
    h(
      'p',
      { class: 'cert-notice' },
      '이 파일과 비밀번호를 꼭 보관해 주세요. 비밀번호를 잊으면 편지를 열 수 없어요.',
    ),
    payload
      ? null
      : h('p', { class: 'cert-generic-note', text: MESSAGES.certificateGenericNote }),
    h(
      'div',
      { class: 'cert-foot' },
      h('span', { text: '미래의 나에게' }),
      h('span', { text: '서버 없이 이 기기에서 봉인한 편지' }),
    ),
  );

  return certificate;
}

export function printCertificate(
  sealed: SealedLetter,
  payload: LetterPayload | null,
  options: CertificateOptions,
  fingerprint?: string | null,
): void {
  printNode(
    buildCertificate(sealed, payload, options, fingerprint),
    '미래의 나에게 — 봉인 인증서',
  );
}

export function printLetter(sealed: SealedLetter, payload: LetterPayload): void {
  const openAt = new Date(sealed.openAt);
  const node = h(
    'article',
    { class: 'letter-paper print-letter', dataset: { theme: 'classic' } },
    h('p', { class: 'letter-recipient', text: `${payload.recipient}에게` }),
    h('h1', { class: 'letter-title', text: payload.title || '제목 없음' }),
    h('p', { class: 'letter-date', text: `열람일 ${formatDateDot(openAt)}` }),
    h('div', { class: 'letter-rule', attrs: { 'aria-hidden': 'true' } }),
    h('div', { class: 'letter-body', text: payload.body }),
    h('p', { class: 'letter-sign', text: '미래의 나에게' }),
  );
  printNode(node, `미래의 나에게 — ${payload.title || '편지'}`);
}

export function openCertificateDialog(
  sealed: SealedLetter,
  payload: LetterPayload | null,
  trigger: HTMLElement | null,
): void {
  void (async () => {
    let fingerprint: string | null = null;
    try {
      fingerprint = await getFileFingerprint(sealed);
    } catch {
      fingerprint = null;
    }

    const titleId = `cert-dialog-title-${Date.now()}`;
    const dialog = h('dialog', {
      class: 'app-dialog cert-dialog',
      attrs: { 'aria-labelledby': titleId },
    });

    const options: CertificateOptions = {
      showRecipient: Boolean(payload),
      showTitle: Boolean(payload),
    };
    const preview = h('div', { class: 'cert-preview' });

    const renderPreview = (): void => {
      clearNode(preview);
      preview.append(
        buildCertificate(sealed, payload, options, fingerprint),
      );
    };
    renderPreview();

    const optionRows: HTMLElement[] = [];
    if (payload) {
      const recipientToggle = h('input', {
        type: 'checkbox',
        id: 'cert-dialog-recipient',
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
        id: 'cert-dialog-title-option',
        checked: options.showTitle,
        on: {
          change: (event) => {
            options.showTitle = (event.target as HTMLInputElement).checked;
            renderPreview();
          },
        },
      });
      optionRows.push(
        h(
          'div',
          { class: 'cert-options' },
          h(
            'label',
            { class: 'checkbox-row', attrs: { for: 'cert-dialog-recipient' } },
            recipientToggle,
            h('span', { text: '받는 사람 표시' }),
          ),
          h(
            'label',
            { class: 'checkbox-row', attrs: { for: 'cert-dialog-title-option' } },
            titleToggle,
            h('span', { text: '제목 표시' }),
          ),
        ),
      );
    }

    const closeButton = h(
      'button',
      {
        type: 'button',
        class: 'dialog-close',
        attrs: { 'aria-label': '닫기' },
        on: { click: () => dialog.close() },
      },
      svgIcon('x', 20),
    );

    dialog.append(
      h(
        'div',
        { class: 'dialog-card' },
        h(
          'div',
          { class: 'dialog-head' },
          h(
            'div',
            null,
            h('p', { class: 'eyebrow', text: '인증서' }),
            h('h2', { class: 'dialog-title', id: titleId, text: '봉인 인증서' }),
          ),
          closeButton,
        ),
        h(
          'div',
          { class: 'dialog-body' },
          ...optionRows,
          preview,
          h(
            'div',
            { class: 'dialog-actions' },
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn-secondary',
                on: { click: () => dialog.close() },
              },
              '닫기',
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn-primary',
                on: {
                  click: () => {
                    printCertificate(sealed, payload, options, fingerprint);
                  },
                },
              },
              svgIcon('print', 18),
              '인쇄하기',
            ),
          ),
        ),
      ),
    );

    showDialog(dialog, { trigger: trigger?.isConnected ? trigger : null });
  })();
}
