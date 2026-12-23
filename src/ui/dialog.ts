import { h } from './dom';
import { svgIcon } from './icons';
import { MAX_LABEL } from '../domain/constants';
import {
  countChars,
  finalizeSingleLine,
  formatDateTimeDot,
  formatShortStorageKey,
  limitChars,
} from '../domain/letter';

export interface ShowDialogOptions {
  trigger?: HTMLElement | null;
  closeOnBackdrop?: boolean;
  onClose?: () => void;
}

export function showDialog(
  dialog: HTMLDialogElement,
  options: ShowDialogOptions = {},
): void {
  const active = document.activeElement;
  const trigger =
    options.trigger !== undefined
      ? options.trigger
      : active instanceof HTMLElement
        ? active
        : null;

  document.body.append(dialog);

  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      options.onClose?.();
      if (trigger && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    },
    { once: true },
  );

  if (options.closeOnBackdrop !== false) {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  }

  dialog.showModal();
}

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  trigger?: HTMLElement | null;
}

export function openConfirmDialog(options: ConfirmDialogOptions): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: boolean): void => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const titleId = `confirm-title-${Date.now()}`;
    const descId = `confirm-desc-${Date.now()}`;
    const dialog = h('dialog', {
      class: 'app-dialog confirm-dialog',
      attrs: {
        'aria-labelledby': titleId,
        'aria-describedby': descId,
      },
    });
    if (options.tone === 'danger') dialog.setAttribute('role', 'alertdialog');

    const cancelLabel = options.cancelLabel ?? '취소';
    const cancelButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-secondary',
        autofocus: true,
        on: {
          click: () => {
            finish(false);
            dialog.close();
          },
        },
      },
      cancelLabel,
    );

    const confirmButton = h(
      'button',
      {
        type: 'button',
        class:
          options.tone === 'danger' ? 'btn btn-danger' : 'btn btn-primary',
        on: {
          click: () => {
            finish(true);
            dialog.close();
          },
        },
      },
      options.confirmLabel,
    );

    dialog.append(
      h(
        'div',
        { class: 'dialog-card dialog-card--confirm' },
        h(
          'div',
          { class: 'dialog-head' },
          h(
            'div',
            null,
            h('p', { class: 'eyebrow', text: '확인' }),
            h('h2', { class: 'dialog-title', id: titleId, text: options.title }),
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'dialog-close',
              attrs: { 'aria-label': '닫기' },
              on: {
                click: () => {
                  finish(false);
                  dialog.close();
                },
              },
            },
            svgIcon('x', 20),
          ),
        ),
        h(
          'div',
          { class: 'dialog-body' },
          h('p', { class: 'dialog-message', id: descId, text: options.message }),
          h(
            'div',
            { class: 'dialog-actions' },
            cancelButton,
            confirmButton,
          ),
        ),
      ),
    );

    dialog.addEventListener('close', () => finish(false), { once: true });
    showDialog(dialog, { trigger: options.trigger, closeOnBackdrop: true });
  });
}

export interface DuplicateDialogOptions {
  count: number;
  targetAddedAt: number;
  targetKey: string;
  trigger?: HTMLElement | null;
}

export type DuplicateChoice = 'overwrite' | 'copy' | 'cancel';

export function openDuplicateDialog(
  options: DuplicateDialogOptions,
): Promise<DuplicateChoice> {
  return new Promise((resolve) => {
    let result: DuplicateChoice = 'cancel';
    const titleId = `duplicate-title-${Date.now()}`;
    const descId = `duplicate-desc-${Date.now()}`;
    const dialog = h('dialog', {
      class: 'app-dialog confirm-dialog duplicate-dialog',
      attrs: {
        'aria-labelledby': titleId,
        'aria-describedby': descId,
      },
    });

    const cancelButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-secondary',
        autofocus: true,
        on: {
          click: () => {
            result = 'cancel';
            dialog.close();
          },
        },
      },
      '취소',
    );

    const copyButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-secondary',
        on: {
          click: () => {
            result = 'copy';
            dialog.close();
          },
        },
      },
      '다른 이름으로 보관',
    );

    const overwriteButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-primary',
        on: {
          click: () => {
            result = 'overwrite';
            dialog.close();
          },
        },
      },
      '덮어쓰기',
    );

    dialog.append(
      h(
        'div',
        { class: 'dialog-card dialog-card--confirm' },
        h(
          'div',
          { class: 'dialog-head' },
          h(
            'div',
            null,
            h('p', { class: 'eyebrow', text: '가져오기' }),
            h('h2', {
              class: 'dialog-title',
              id: titleId,
              text: '이미 보관 중인 편지예요',
            }),
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'dialog-close',
              attrs: { 'aria-label': '닫기' },
              on: {
                click: () => {
                  result = 'cancel';
                  dialog.close();
                },
              },
            },
            svgIcon('x', 20),
          ),
        ),
        h(
          'div',
          { class: 'dialog-body' },
          h('p', {
            class: 'dialog-message',
            id: descId,
            text: `같은 아이디의 편지가 ${options.count}통 있어요. 어떻게 보관할까요?`,
          }),
          h(
            'div',
            { class: 'duplicate-detail' },
            h(
              'p',
              null,
              '덮어쓸 대상: ',
              h('strong', {
                text: `${formatDateTimeDot(new Date(options.targetAddedAt))}에 보관 · ${formatShortStorageKey(options.targetKey)}`,
              }),
            ),
            h('p', {
              text: '덮어쓰면 그 카드의 열람 기록이 지워져요. 다른 이름으로 보관하면 같은 편지가 한 통 더 생겨요.',
            }),
          ),
          h(
            'div',
            { class: 'dialog-actions dialog-actions--wrap' },
            cancelButton,
            copyButton,
            overwriteButton,
          ),
        ),
      ),
    );

    dialog.addEventListener(
      'close',
      () => resolve(result),
      { once: true },
    );
    showDialog(dialog, { trigger: options.trigger, closeOnBackdrop: true });
  });
}

export interface LabelDialogOptions {
  storageKey: string;
  currentLabel?: string;
  trigger?: HTMLElement | null;
}

export type LabelDialogResult =
  | { action: 'save'; label: string }
  | { action: 'delete' }
  | { action: 'cancel' };

export function openLabelDialog(
  options: LabelDialogOptions,
): Promise<LabelDialogResult> {
  return new Promise((resolve) => {
    let result: LabelDialogResult = { action: 'cancel' };
    const titleId = `label-title-${Date.now()}`;
    const descId = `label-desc-${Date.now()}`;
    const errorId = `label-error-${Date.now()}`;
    const currentLabel = options.currentLabel ?? '';

    const dialog = h('dialog', {
      class: 'app-dialog label-dialog',
      attrs: {
        'aria-labelledby': titleId,
        'aria-describedby': descId,
      },
    });

    const input = h('input', {
      type: 'text',
      id: 'card-label-input',
      name: 'cardLabel',
      class: 'input',
      value: currentLabel,
      placeholder: '예: 2027 졸업 편지',
      autocomplete: 'off',
      spellcheck: false,
      attrs: {
        'aria-describedby': `${errorId} label-counter label-hint`,
      },
    });
    const counter = h('span', {
      class: 'field-counter',
      id: 'label-counter',
    });
    const error = h('p', {
      class: 'field-error',
      id: errorId,
      role: 'alert',
      hidden: true,
    });
    const updateCounter = (): void => {
      counter.textContent = `${countChars(input.value).toLocaleString('ko-KR')} / ${MAX_LABEL}`;
    };
    const setError = (message: string): void => {
      error.textContent = message;
      error.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    };
    const clearError = (): void => {
      error.textContent = '';
      error.hidden = true;
      input.removeAttribute('aria-invalid');
    };

    input.addEventListener('input', () => {
      const limited = limitChars(input.value, MAX_LABEL);
      if (limited.value !== input.value) input.value = limited.value;
      clearError();
      updateCounter();
    });

    const cancelButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-secondary',
        on: {
          click: () => {
            result = { action: 'cancel' };
            dialog.close();
          },
        },
      },
      '취소',
    );

    const deleteButton = currentLabel
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn btn-ghost btn-danger-ghost',
            on: {
              click: () => {
                result = { action: 'delete' };
                dialog.close();
              },
            },
          },
          '별명 지우기',
        )
      : null;

    const saveButton = h(
      'button',
      { type: 'submit', class: 'btn btn-primary' },
      svgIcon('check', 17),
      '별명 저장',
    );

    const form = h(
      'form',
      { class: 'label-form', novalidate: true },
      h(
        'div',
        { class: 'field' },
        h(
          'div',
          { class: 'field-label-row' },
          h(
            'label',
            { class: 'field-label', attrs: { for: 'card-label-input' } },
            '카드 별명',
          ),
          counter,
        ),
        input,
        error,
      ),
      h(
        'p',
        { class: 'seal-notice' },
        svgIcon('shield', 18),
        h(
          'p',
          {
            id: 'label-hint',
            text: '별명은 이 기기에서만 보이고, 기기 키로 암호화해 저장해요. .fletter 파일과 인쇄물에는 들어가지 않아요.',
          },
        ),
      ),
      h(
        'div',
        { class: 'dialog-actions dialog-actions--wrap' },
        cancelButton,
        deleteButton,
        saveButton,
      ),
    );

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const label = finalizeSingleLine(input.value);
      if (!label) {
        setError('별명을 입력하거나 별명 지우기를 눌러 주세요.');
        return;
      }
      if (countChars(label) > MAX_LABEL) {
        setError(`별명은 ${MAX_LABEL}자 이하로 적어 주세요.`);
        return;
      }
      result = { action: 'save', label };
      dialog.close();
    });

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
            h('p', { class: 'eyebrow', text: '카드 꾸미기' }),
            h('h2', {
              class: 'dialog-title',
              id: titleId,
              text: '이 카드에 별명을 붙일까요?',
            }),
            h('p', {
              class: 'dialog-subtitle',
              id: descId,
              text: '봉인한 편지를 구분하기 위한 짧은 이름이에요. 받는 사람·제목을 몰라도 찾을 수 있어요.',
            }),
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'dialog-close',
              attrs: { 'aria-label': '별명 편집 닫기' },
              on: {
                click: () => {
                  result = { action: 'cancel' };
                  dialog.close();
                },
              },
            },
            svgIcon('x', 20),
          ),
        ),
        h('div', { class: 'dialog-body' }, form),
      ),
    );

    dialog.addEventListener(
      'close',
      () => resolve(result),
      { once: true },
    );

    updateCounter();
    showDialog(dialog, { trigger: options.trigger, closeOnBackdrop: true });
    input.focus({ preventScroll: true });
    input.select();
  });
}
