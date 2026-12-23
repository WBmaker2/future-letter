import { navigate } from '../app/router';
import { sealCurrent } from '../app/letter-service';
import { MESSAGES } from '../data/messages';
import {
  MAX_OPEN_YEARS,
  MAX_PASSWORD,
  MIN_OPEN_OFFSET_MS,
  MIN_PASSWORD,
} from '../domain/constants';
import {
  addYearsClamped,
  defaultOpenAt,
  formatDday,
  fromDatetimeLocalValue,
  getSealDatePresets,
  toDatetimeLocalValue,
  validateOpenAt,
} from '../domain/letter';
import {
  getPasswordStrength,
  validatePasswordPair,
  validatePasswordValue,
} from '../domain/password';
import type { LetterPayload } from '../domain/types';
import { h, clearNode } from './dom';
import { showDialog } from './dialog';
import { svgIcon } from './icons';

export interface SealDialogOptions {
  payload: LetterPayload;
  trigger?: HTMLElement | null;
  onSealed: () => void;
}

export function openSealDialog(options: SealDialogOptions): void {
  const openedAt = new Date();
  const initialOpenAt = defaultOpenAt(openedAt);
  let sealing = false;

  const errorSummary = h('div', {
    class: 'error-summary',
    id: 'seal-error-summary',
    role: 'alert',
    tabIndex: -1,
    hidden: true,
  });

  const dateInput = h('input', {
    type: 'datetime-local',
    id: 'seal-open-at',
    name: 'openAt',
    class: 'input',
    value: toDatetimeLocalValue(initialOpenAt),
    min: toDatetimeLocalValue(
      new Date(openedAt.getTime() + MIN_OPEN_OFFSET_MS),
    ),
    max: toDatetimeLocalValue(addYearsClamped(openedAt, MAX_OPEN_YEARS)),
    step: 60,
    attrs: {
      'aria-describedby': 'seal-open-at-hint seal-open-at-error',
    },
  });
  const dateError = h('p', {
    class: 'field-error',
    id: 'seal-open-at-error',
    hidden: true,
  });
  const ddayHint = h('p', {
    class: 'field-hint seal-dday',
    id: 'seal-open-at-hint',
  });

  const passwordInput = h('input', {
    type: 'password',
    id: 'seal-password',
    name: 'password',
    class: 'input',
    autocomplete: 'new-password',
    spellcheck: false,
    attrs: {
      autocapitalize: 'off',
      autocorrect: 'off',
      'aria-describedby': 'seal-password-hint seal-password-error',
    },
  });
  const confirmInput = h('input', {
    type: 'password',
    id: 'seal-password-confirm',
    name: 'passwordConfirm',
    class: 'input',
    autocomplete: 'new-password',
    spellcheck: false,
    attrs: {
      autocapitalize: 'off',
      autocorrect: 'off',
      'aria-describedby': 'seal-password-confirm-error',
    },
  });

  const passwordError = h('p', {
    class: 'field-error',
    id: 'seal-password-error',
    hidden: true,
  });
  const confirmError = h('p', {
    class: 'field-error',
    id: 'seal-password-confirm-error',
    hidden: true,
  });

  const strengthFill = h('span', { class: 'strength-fill strength-fill--weak' });
  const strengthBar = h(
    'div',
    {
      class: 'strength-bar',
      dataset: { level: 'weak' },
      attrs: { 'aria-hidden': 'true' },
    },
    strengthFill,
  );
  const strengthText = h('p', {
    class: 'strength-text',
    attrs: { 'aria-live': 'polite' },
  });

  const toggleLabel = h('span', { text: '보기' });
  const toggleButton = h(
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
          const show = passwordInput.type === 'password';
          passwordInput.type = show ? 'text' : 'password';
          confirmInput.type = show ? 'text' : 'password';
          toggleButton.setAttribute('aria-pressed', String(show));
          toggleButton.setAttribute('aria-label', show ? '비밀번호 숨기기' : '비밀번호 보기');
          toggleLabel.textContent = show ? '숨기기' : '보기';
          clearNode(toggleButton);
          toggleButton.append(
            svgIcon(show ? 'eyeOff' : 'eye', 18),
            toggleLabel,
          );
        },
      },
    },
    svgIcon('eye', 18),
    toggleLabel,
  );

  const ackInput = h('input', {
    type: 'checkbox',
    id: 'seal-ack',
    on: { change: () => syncSubmit() },
  });
  const keepLocalInput = h('input', {
    type: 'checkbox',
    id: 'seal-keep-local',
    checked: true,
  });

  const submitLabel = h('span', { text: '봉인하기' });
  const submitButton = h(
    'button',
    {
      type: 'submit',
      class: 'btn btn-primary btn-large',
      id: 'seal-submit',
      disabled: true,
    },
    svgIcon('lock', 18),
    submitLabel,
  );

  const busyText = h('p', {
    class: 'seal-busy',
    role: 'status',
    attrs: { 'aria-live': 'polite' },
    hidden: true,
  });

  const presets = getSealDatePresets(openedAt);
  const presetButtons = presets.map((preset) =>
    h(
      'button',
      {
        type: 'button',
        class: 'preset-chip',
        on: {
          click: () => {
            dateInput.value = toDatetimeLocalValue(preset.date);
            updateDdayHint();
            clearFieldError(dateError, dateField, dateInput);
          },
        },
      },
      preset.label,
    ),
  );

  const cancelButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-secondary',
      on: { click: () => dialog.close() },
    },
    '취소',
  );

  const form = h(
    'form',
    { class: 'seal-form', novalidate: true },
    errorSummary,
    h(
      'div',
      { class: 'field', dataset: { field: 'openAt' } },
      h(
        'div',
        { class: 'field-label-row' },
        h(
          'label',
          { class: 'field-label', attrs: { for: 'seal-open-at' } },
          '언제 열어 볼까요?',
        ),
        h('span', { class: 'field-counter', text: '기본: 내년 같은 날 09:00' }),
      ),
      dateInput,
      h(
        'div',
        { class: 'preset-row', attrs: { role: 'group', 'aria-label': '열람일 빠른 선택' } },
        h('span', { class: 'preset-label', text: '빠른 선택' }),
        ...presetButtons,
      ),
      ddayHint,
      h('p', {
        class: 'field-hint',
        text: '지금부터 1분 뒤 이후, 50년 안으로 정할 수 있어요.',
      }),
      dateError,
    ),
    h(
      'div',
      { class: 'field', dataset: { field: 'password' } },
      h(
        'div',
        { class: 'field-label-row' },
        h(
          'label',
          { class: 'field-label', attrs: { for: 'seal-password' } },
          '비밀번호',
        ),
        h('span', {
          class: 'field-counter',
          text: `${MIN_PASSWORD}~${MAX_PASSWORD}자`,
        }),
      ),
      h('div', { class: 'password-row' }, passwordInput, toggleButton),
      h('p', {
        class: 'field-hint',
        id: 'seal-password-hint',
        text: '앞뒤 공백도 비밀번호에 포함돼요. 꼭 기억할 수 있는 비밀번호로 정해 주세요.',
      }),
      passwordError,
    ),
    h(
      'div',
      { class: 'field', dataset: { field: 'passwordConfirm' } },
      h(
        'div',
        { class: 'field-label-row' },
        h(
          'label',
          { class: 'field-label', attrs: { for: 'seal-password-confirm' } },
          '비밀번호 한 번 더',
        ),
      ),
      confirmInput,
      confirmError,
    ),
    h(
      'div',
      { class: 'strength' },
      strengthBar,
      strengthText,
    ),
    h(
      'div',
      { class: 'seal-notice' },
      svgIcon('clock', 19),
      h(
        'div',
        null,
        h('p', { text: MESSAGES.timeLockNotice }),
        h('p', { text: '봉인 후에는 취소하거나 내용을 고칠 수 없어요.' }),
      ),
    ),
    h(
      'div',
      { class: 'checkbox-stack' },
      h(
        'label',
        { class: 'checkbox-row', attrs: { for: 'seal-ack' } },
        ackInput,
        h('span', {
          text: '비밀번호를 잊으면 편지를 열 수 없다는 것을 이해했어요.',
        }),
      ),
      h(
        'label',
        { class: 'checkbox-row', attrs: { for: 'seal-keep-local' } },
        keepLocalInput,
        h('span', { text: '이 기기 우체통에도 보관하기' }),
      ),
    ),
    busyText,
    h(
      'div',
      { class: 'dialog-actions' },
      cancelButton,
      submitButton,
    ),
  );

  const titleId = 'seal-title';
  const descId = 'seal-desc';
  const closeButton = h(
    'button',
    {
      type: 'button',
      class: 'dialog-close',
      attrs: { 'aria-label': '봉인 설정 닫기' },
      on: { click: () => dialog.close() },
    },
    svgIcon('x', 20),
  );

  const dialog = h('dialog', {
    class: 'app-dialog seal-dialog',
    attrs: {
      'aria-labelledby': titleId,
      'aria-describedby': descId,
    },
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
          h('p', { class: 'eyebrow', text: '봉인 설정' }),
          h('h2', { class: 'dialog-title', id: titleId, text: '편지 봉인하기' }),
          h('p', {
            class: 'dialog-subtitle',
            id: descId,
            text: '열람일과 비밀번호를 정하면 편지를 암호화해 봉인해요.',
          }),
        ),
        closeButton,
      ),
      h('div', { class: 'dialog-body' }, form),
    ),
  );

  function updateDdayHint(): void {
    const date = fromDatetimeLocalValue(dateInput.value);
    if (!date || Number.isNaN(date.getTime())) {
      ddayHint.textContent = '열람 날짜를 골라 주세요.';
      return;
    }
    const dday = formatDday(date, new Date());
    ddayHint.textContent = dday.startsWith('D-')
      ? `잠금 해제까지 ${dday}`
      : dday;
  }

  function updateStrength(): void {
    const strength = getPasswordStrength(passwordInput.value);
    strengthFill.className = `strength-fill strength-fill--${strength.level}`;
    strengthBar.dataset.level = strength.level;
    strengthText.textContent = `강도: ${strength.label} · ${strength.hint}`;
  }

  function syncSubmit(): void {
    submitButton.disabled = sealing || !ackInput.checked;
  }

  function setFieldError(
    errorEl: HTMLElement,
    fieldEl: HTMLElement,
    input: HTMLInputElement,
    message: string,
  ): void {
    fieldEl.classList.add('has-error');
    input.setAttribute('aria-invalid', 'true');
    errorEl.textContent = message;
    errorEl.hidden = false;
  }

  function clearFieldError(
    errorEl: HTMLElement,
    fieldEl: HTMLElement,
    input: HTMLInputElement,
  ): void {
    fieldEl.classList.remove('has-error');
    input.removeAttribute('aria-invalid');
    errorEl.textContent = '';
    errorEl.hidden = true;
  }

  const dateField = dateInput.closest<HTMLElement>('.field')!;
  const passwordField = passwordInput.closest<HTMLElement>('.field')!;
  const confirmField = confirmInput.closest<HTMLElement>('.field')!;

  function clearErrors(): void {
    clearFieldError(dateError, dateField, dateInput);
    clearFieldError(passwordError, passwordField, passwordInput);
    clearFieldError(confirmError, confirmField, confirmInput);
    errorSummary.hidden = true;
    clearNode(errorSummary);
  }

  function showErrors(messages: string[]): void {
    if (messages.length === 0) return;
    clearNode(errorSummary);
    const list = h('ul');
    for (const message of messages) {
      list.append(h('li', { text: message }));
    }
    errorSummary.append(
      h('strong', { text: '봉인하기 전에 확인해 주세요.' }),
      list,
    );
    errorSummary.hidden = false;
    errorSummary.focus({ preventScroll: false });
  }

  function setFormDisabled(disabled: boolean): void {
    const controls = form.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
      'input, button',
    );
    for (const control of controls) {
      control.disabled = disabled;
    }
    closeButton.disabled = disabled;
  }

  dateInput.addEventListener('input', () => {
    updateDdayHint();
    clearFieldError(dateError, dateField, dateInput);
  });
  dateInput.addEventListener('change', () => {
    updateDdayHint();
    clearFieldError(dateError, dateField, dateInput);
  });
  passwordInput.addEventListener('input', () => {
    updateStrength();
    clearFieldError(passwordError, passwordField, passwordInput);
    clearFieldError(confirmError, confirmField, confirmInput);
  });
  confirmInput.addEventListener('input', () => {
    clearFieldError(confirmError, confirmField, confirmInput);
  });
  dialog.addEventListener('cancel', (event) => {
    if (sealing) event.preventDefault();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (sealing) return;

    clearErrors();
    const messages: string[] = [];
    const now = new Date();
    const openAt = fromDatetimeLocalValue(dateInput.value);
    let openAtError: string | null = null;

    if (!openAt) {
      openAtError = '열람 날짜와 시각을 다시 골라 주세요.';
    } else {
      openAtError = validateOpenAt(openAt, now);
    }
    if (openAtError) {
      setFieldError(dateError, dateField, dateInput, openAtError);
      messages.push(openAtError);
    }

    const passwordValue = passwordInput.value;
    const confirmValue = confirmInput.value;
    const passwordValueError = validatePasswordValue(passwordValue);
    if (passwordValueError) {
      setFieldError(passwordError, passwordField, passwordInput, passwordValueError);
      messages.push(passwordValueError);
    } else {
      const pairError = validatePasswordPair(passwordValue, confirmValue);
      if (pairError) {
        setFieldError(confirmError, confirmField, confirmInput, pairError);
        messages.push(pairError);
      }
    }

    if (!ackInput.checked) {
      messages.push('비밀번호를 잊으면 편지를 열 수 없다는 것을 확인해 주세요.');
    }

    if (messages.length > 0 || !openAt) {
      showErrors(messages);
      return;
    }

    sealing = true;
    dialog.classList.add('is-sealing');
    dialog.setAttribute('aria-busy', 'true');
    setFormDisabled(true);
    submitLabel.textContent = '봉인하는 중…';
    busyText.textContent = '편지를 암호화하고 있어요. 잠시만 기다려 주세요.';
    busyText.hidden = false;

    void sealCurrent(
      options.payload,
      passwordValue,
      openAt,
      keepLocalInput.checked,
      now,
    )
      .then(() => {
        dialog.close();
        options.onSealed();
        navigate('#/done');
      })
      .catch((error: unknown) => {
        sealing = false;
        dialog.classList.remove('is-sealing');
        dialog.removeAttribute('aria-busy');
        setFormDisabled(false);
        syncSubmit();
        submitLabel.textContent = '봉인하기';
        busyText.hidden = true;
        const message = error instanceof Error ? error.message : MESSAGES.sealFailed;
        showErrors([message || MESSAGES.sealFailed]);
      });
  });

  updateDdayHint();
  updateStrength();
  syncSubmit();
  showDialog(dialog, {
    trigger: options.trigger ?? null,
    closeOnBackdrop: false,
  });
  dateInput.focus({ preventScroll: true });
}
