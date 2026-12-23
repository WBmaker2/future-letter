import { getState } from '../app/store';
import { updateSettings } from '../app/letter-service';
import { MESSAGES } from '../data/messages';
import { PROMPT_PACKS, getPromptPack } from '../data/prompts';
import { THEME_OPTIONS } from '../data/themes';
import {
  DEFAULT_RECIPIENT,
  DEFAULT_THEME,
  DRAFT_KEY,
  MAX_BODY,
  MAX_RECIPIENT,
  MAX_TITLE,
} from '../domain/constants';
import {
  countChars,
  finalizeSingleLine,
  formatDateDot,
  limitChars,
  normalizeNfc,
  stripLineBreaks,
  validatePayloadForSeal,
} from '../domain/letter';
import type { Draft, LetterPayload, PayloadField, Theme } from '../domain/types';
import { isTheme } from '../domain/types';
import {
  clearDraft,
  createDraftAutosaver,
  loadDraft,
  type DraftSaveStatus,
} from '../storage/draft';
import { h, clearNode } from './dom';
import { openConfirmDialog } from './dialog';
import { svgIcon } from './icons';
import { openSealDialog } from './seal-dialog';

function hadRawDraft(): boolean {
  try {
    return Boolean(globalThis.localStorage?.getItem(DRAFT_KEY));
  } catch {
    return false;
  }
}

export function mountWriter(root: HTMLElement): () => void {
  const settings = getState().settings;
  let draft: Draft | null = loadDraft();
  const corruptDraft = hadRawDraft() && draft === null;
  if (corruptDraft) clearDraft();
  const draftExpired = Boolean(
    draft &&
      settings.sharedDeviceMode &&
      Date.now() - draft.updatedAt > 24 * 60 * 60 * 1000,
  );
  if (draftExpired) {
    clearDraft();
    draft = null;
  }

  const initialRecipient = draft
    ? draft.recipient
    : settings.lastRecipient || DEFAULT_RECIPIENT;
  const initialTitle = draft ? draft.title : '';
  const initialBody = draft ? draft.body : '';
  let theme: Theme = draft ? draft.theme : settings.theme || DEFAULT_THEME;

  let composing = false;
  let sealed = false;

  const errorSummary = h('div', {
    class: 'error-summary',
    id: 'writer-error-summary',
    role: 'alert',
    tabIndex: -1,
    hidden: true,
  });
  const limitNote = h('p', {
    class: 'sr-only',
    role: 'status',
    attrs: { 'aria-live': 'polite' },
  });

  const recipientInput = h('input', {
    type: 'text',
    id: 'recipient',
    name: 'recipient',
    class: 'input',
    value: initialRecipient,
    placeholder: '예: 1년 뒤의 나',
    autocomplete: 'off',
    spellcheck: false,
    attrs: {
      'aria-describedby': 'recipient-hint recipient-count recipient-error',
      'aria-required': 'true',
    },
  });
  const recipientCount = h('span', {
    class: 'field-counter',
    id: 'recipient-count',
  });
  const recipientError = h('p', {
    class: 'field-error',
    id: 'recipient-error',
    hidden: true,
  });
  const recipientHint = h('p', {
    class: 'field-hint',
    id: 'recipient-hint',
    text: '한 줄로 적어 주세요. 비우면 안 돼요.',
  });
  const recipientField = h(
    'div',
    { class: 'field', dataset: { field: 'recipient' } },
    h(
      'div',
      { class: 'field-label-row' },
      h('label', { class: 'field-label', attrs: { for: 'recipient' } }, '받는 사람'),
      recipientCount,
    ),
    recipientInput,
    recipientHint,
    recipientError,
  );

  const titleInput = h('input', {
    type: 'text',
    id: 'title',
    name: 'title',
    class: 'input',
    value: initialTitle,
    placeholder: '예: 졸업하는 나에게',
    autocomplete: 'off',
    spellcheck: false,
    attrs: {
      'aria-describedby': 'title-hint title-count title-error',
    },
  });
  const titleCount = h('span', { class: 'field-counter', id: 'title-count' });
  const titleError = h('p', {
    class: 'field-error',
    id: 'title-error',
    hidden: true,
  });
  const titleHint = h('p', {
    class: 'field-hint',
    id: 'title-hint',
    text: '비워도 괜찮아요. 한 줄로 적어 주세요.',
  });
  const titleField = h(
    'div',
    { class: 'field', dataset: { field: 'title' } },
    h(
      'div',
      { class: 'field-label-row' },
      h('label', { class: 'field-label', attrs: { for: 'title' } }, '제목'),
      titleCount,
    ),
    titleInput,
    titleHint,
    titleError,
  );

  const bodyInput = h('textarea', {
    id: 'body',
    name: 'body',
    class: 'textarea',
    value: initialBody,
    rows: 13,
    placeholder: '편지 내용을 적어 주세요…',
    spellcheck: true,
    attrs: {
      'aria-describedby': 'body-hint body-count body-error',
      'aria-required': 'true',
    },
  });
  const bodyCount = h('span', { class: 'field-counter', id: 'body-count' });
  const bodyError = h('p', {
    class: 'field-error',
    id: 'body-error',
    hidden: true,
  });
  const bodyHint = h('p', {
    class: 'field-hint',
    id: 'body-hint',
    text: '줄바꿈은 그대로 남아요. 질문 칩을 누르면 커서 자리에 질문이 들어가요.',
  });
  const bodyField = h(
    'div',
    { class: 'field', dataset: { field: 'body' } },
    h(
      'div',
      { class: 'field-label-row' },
      h('label', { class: 'field-label', attrs: { for: 'body' } }, '편지 내용'),
      bodyCount,
    ),
    bodyInput,
    bodyHint,
    bodyError,
  );

  const fieldMap: Record<
    'recipient' | 'title' | 'body' | 'theme',
    { field: HTMLElement; input: HTMLInputElement | HTMLTextAreaElement; error: HTMLElement }
  > = {
    recipient: { field: recipientField, input: recipientInput, error: recipientError },
    title: { field: titleField, input: titleInput, error: titleError },
    body: { field: bodyField, input: bodyInput, error: bodyError },
    theme: { field: h('div'), input: recipientInput, error: h('p') },
  };

  const promptChipsContainer = h('div', {
    class: 'prompt-chips',
    id: 'prompt-chips',
  });

  function promptChip(prompt: { id: string; text: string }): HTMLElement {
    return h(
      'button',
      {
        type: 'button',
        class: 'chip',
        attrs: { 'aria-label': `본문에 "${prompt.text}" 질문 넣기` },
        on: { click: () => insertPrompt(prompt.text) },
      },
      svgIcon('sparkle', 15),
      prompt.text,
    );
  }

  function renderPromptChips(packId: string): void {
    const pack = getPromptPack(packId);
    clearNode(promptChipsContainer);
    for (const prompt of pack.prompts) {
      promptChipsContainer.append(promptChip(prompt));
    }
  }

  const promptPackSelect = h(
    'select',
    {
      id: 'prompt-pack',
      class: 'prompt-pack-select',
      on: {
        change: (event) => {
          renderPromptChips((event.target as HTMLSelectElement).value);
        },
      },
    },
    ...PROMPT_PACKS.map((pack) =>
      h('option', { value: pack.id, text: pack.name }),
    ),
  );

  const themeInputs = new Map<Theme, HTMLInputElement>();
  const themeOptions = THEME_OPTIONS.map((option) => {
    const input = h('input', {
      type: 'radio',
      name: 'letter-theme',
      value: option.value,
      checked: option.value === theme,
      on: {
        change: (event) => {
          const target = event.target as HTMLInputElement;
          if (target.checked && isTheme(target.value)) {
            setTheme(target.value);
          }
        },
      },
    });
    themeInputs.set(option.value, input);
    return h(
      'label',
      { class: 'theme-option', dataset: { theme: option.value } },
      input,
      h('span', {
        class: `theme-swatch theme-swatch--${option.value}`,
        attrs: { 'aria-hidden': 'true' },
      }),
      h(
        'span',
        { class: 'theme-option-copy' },
        h('strong', { text: option.name }),
        h('span', { text: option.description }),
      ),
    );
  });

  const previewRecipient = h('p', { class: 'letter-recipient' });
  const previewTitle = h('h2', { class: 'letter-title' });
  const previewDate = h('p', { class: 'letter-date', text: formatDateDot(new Date()) });
  const previewBody = h('div', { class: 'letter-body' });
  const previewPaper = h(
    'article',
    { class: 'letter-paper preview-paper', dataset: { theme } },
    previewRecipient,
    previewTitle,
    previewDate,
    h('div', { class: 'letter-rule', attrs: { 'aria-hidden': 'true' } }),
    previewBody,
    h('p', { class: 'letter-sign', text: '미래의 나에게' }),
  );

  const draftStatus = h('p', {
    class: 'draft-status',
    id: 'draft-status',
    role: 'status',
    attrs: { 'aria-live': 'polite' },
  });

  function setDraftStatus(text: string, tone: 'idle' | 'saved' | 'error' = 'idle'): void {
    clearNode(draftStatus);
    draftStatus.dataset.tone = tone;
    if (tone === 'saved') draftStatus.append(svgIcon('check', 15));
    if (tone === 'error') draftStatus.append(svgIcon('alert', 15));
    draftStatus.append(document.createTextNode(text));
  }

  const saver = createDraftAutosaver((status: DraftSaveStatus) => {
    if (status === 'saved') {
      setDraftStatus(MESSAGES.draftSaved, 'saved');
    } else {
      setDraftStatus(MESSAGES.draftError, 'error');
    }
  });

  const clearDraftButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-ghost btn-small',
      id: 'clear-draft',
    },
    svgIcon('trash', 16),
    '초안 지우기',
  );

  const submitButton = h(
    'button',
    { type: 'submit', class: 'btn btn-primary btn-large', id: 'seal-open' },
    '봉인하러 가기',
    svgIcon('arrowRight', 18),
  );

  const previewToggleLabel = h('span', { text: '미리보기' });
  const previewToggle = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-ghost btn-small preview-toggle',
      id: 'preview-toggle',
      attrs: {
        'aria-expanded': 'false',
        'aria-controls': 'writer-preview',
      },
    },
    svgIcon('mail', 16),
    previewToggleLabel,
  );

  const form = h(
    'form',
    { class: 'writer-form paper-panel', novalidate: true, attrs: { 'aria-label': '편지 쓰기' } },
    errorSummary,
    recipientField,
    titleField,
    h(
      'fieldset',
      { class: 'prompt-set' },
      h('legend', { class: 'prompt-legend', text: '무슨 이야기를 할까요?' }),
      h(
        'div',
        { class: 'prompt-pack-row' },
        h(
          'label',
          { class: 'prompt-pack-label', attrs: { for: 'prompt-pack' } },
          '질문 묶음',
        ),
        promptPackSelect,
      ),
      promptChipsContainer,
    ),
    bodyField,
    h(
      'fieldset',
      { class: 'theme-picker' },
      h('legend', { class: 'prompt-legend', text: '편지지 테마' }),
      h('div', { class: 'theme-options' }, ...themeOptions),
    ),
    h(
      'div',
      { class: 'draft-bar' },
      draftStatus,
      clearDraftButton,
    ),
    h(
      'p',
      { class: 'privacy-note' },
      svgIcon('shield', 17),
      MESSAGES.publicDeviceNotice,
    ),
    h('div', { class: 'form-actions' }, submitButton),
    limitNote,
  );

  const view = h(
    'section',
    { class: 'view writer-view', id: 'writer-view' },
    h(
      'div',
      { class: 'view-top' },
      h(
        'a',
        { class: 'back-link', href: '#/mailbox' },
        svgIcon('arrowLeft', 17),
        '우체통',
      ),
      previewToggle,
    ),
    h(
      'header',
      { class: 'view-heading' },
      h('p', { class: 'eyebrow', text: '편지 쓰기' }),
      h('h1', { class: 'view-title', text: '미래의 나에게 쓰는 편지' }),
      h('p', {
        class: 'lede',
        text: '질문을 골라도 좋고, 그냥 지금의 마음을 적어도 좋아요. 다 쓰면 열람일과 비밀번호를 정해 봉인해요.',
      }),
    ),
    h(
      'div',
      { class: 'writer-grid' },
      form,
      h(
        'aside',
        {
          class: 'writer-side',
          id: 'writer-preview',
          attrs: { 'aria-label': '편지 미리보기' },
        },
        h('div', { class: 'preview-stage' }, previewPaper),
        h('p', {
          class: 'side-note',
          text: '인쇄할 때는 테마와 상관없이 밝은 편지지로 인쇄돼요.',
        }),
      ),
    ),
  );

  function setFieldError(
    field: 'recipient' | 'title' | 'body',
    message: string,
  ): void {
    const entry = fieldMap[field];
    entry.field.classList.add('has-error');
    entry.input.setAttribute('aria-invalid', 'true');
    entry.error.textContent = message;
    entry.error.hidden = false;
  }

  function clearFieldError(field: 'recipient' | 'title' | 'body'): void {
    const entry = fieldMap[field];
    entry.field.classList.remove('has-error');
    entry.input.removeAttribute('aria-invalid');
    entry.error.textContent = '';
    entry.error.hidden = true;
  }

  function clearAllErrors(): void {
    clearFieldError('recipient');
    clearFieldError('title');
    clearFieldError('body');
    errorSummary.hidden = true;
    clearNode(errorSummary);
  }

  function showErrors(errors: Partial<Record<PayloadField, string>>): void {
    clearAllErrors();
    const messages: string[] = [];

    for (const field of ['recipient', 'title', 'body'] as const) {
      const message = errors[field];
      if (message) {
        setFieldError(field, message);
        messages.push(message);
      }
    }
    if (errors.theme) messages.push(errors.theme);

    if (messages.length === 0) return;

    const list = h('ul');
    for (const message of messages) {
      list.append(h('li', { text: message }));
    }
    errorSummary.append(h('strong', { text: '봉인하기 전에 확인해 주세요.' }), list);
    errorSummary.hidden = false;
    errorSummary.focus({ preventScroll: false });
  }

  function updateCounters(): void {
    recipientCount.textContent = `${countChars(recipientInput.value).toLocaleString('ko-KR')} / ${MAX_RECIPIENT}`;
    titleCount.textContent = `${countChars(titleInput.value).toLocaleString('ko-KR')} / ${MAX_TITLE}`;
    bodyCount.textContent = `${countChars(bodyInput.value).toLocaleString('ko-KR')} / ${MAX_BODY.toLocaleString('ko-KR')}`;
  }

  function updatePreview(): void {
    const recipientValue = finalizeSingleLine(recipientInput.value);
    const titleValue = finalizeSingleLine(titleInput.value);
    const bodyValue = normalizeNfc(bodyInput.value);

    previewPaper.dataset.theme = theme;
    previewRecipient.textContent = `${recipientValue || '받는 사람'}에게`;
    previewTitle.textContent = titleValue || '제목 없음';
    previewBody.textContent = bodyValue || '편지 내용이 여기에 보여요.';
    previewBody.classList.toggle('is-placeholder', bodyValue.trim().length === 0);
    previewTitle.classList.toggle('is-placeholder', titleValue.length === 0);
  }

  function scheduleDraft(): void {
    saver.schedule({
      recipient: recipientInput.value,
      title: titleInput.value,
      body: bodyInput.value,
      theme,
      updatedAt: Date.now(),
    });
  }

  function clampInput(
    input: HTMLInputElement | HTMLTextAreaElement,
    max: number,
    singleLine: boolean,
  ): void {
    let raw = input.value;
    if (singleLine) raw = stripLineBreaks(raw);
    const limited = limitChars(raw, max);
    if (limited.value !== input.value) input.value = limited.value;
    if (limited.truncated) {
      limitNote.textContent = `최대 ${max.toLocaleString('ko-KR')}자까지 입력할 수 있어요.`;
    } else {
      limitNote.textContent = '';
    }
  }

  function handleInputChange(
    field: 'recipient' | 'title' | 'body',
    input: HTMLInputElement | HTMLTextAreaElement,
    max: number,
    singleLine: boolean,
  ): void {
    if (!composing) clampInput(input, max, singleLine);
    clearFieldError(field);
    updateCounters();
    updatePreview();
    scheduleDraft();
  }

  recipientInput.addEventListener('input', () =>
    handleInputChange('recipient', recipientInput, MAX_RECIPIENT, true),
  );
  titleInput.addEventListener('input', () =>
    handleInputChange('title', titleInput, MAX_TITLE, true),
  );
  bodyInput.addEventListener('input', () =>
    handleInputChange('body', bodyInput, MAX_BODY, false),
  );

  for (const input of [recipientInput, titleInput, bodyInput]) {
    input.addEventListener('compositionstart', () => {
      composing = true;
    });
    input.addEventListener('compositionend', () => {
      composing = false;
      clampInput(recipientInput, MAX_RECIPIENT, true);
      clampInput(titleInput, MAX_TITLE, true);
      clampInput(bodyInput, MAX_BODY, false);
      updateCounters();
      updatePreview();
      scheduleDraft();
    });
    input.addEventListener('paste', () => {
      window.setTimeout(() => {
        clampInput(recipientInput, MAX_RECIPIENT, true);
        clampInput(titleInput, MAX_TITLE, true);
        clampInput(bodyInput, MAX_BODY, false);
        updateCounters();
        updatePreview();
        scheduleDraft();
      }, 0);
    });
  }

  function setTheme(next: Theme): void {
    theme = next;
    for (const [value, input] of themeInputs) {
      input.checked = value === next;
    }
    updatePreview();
    scheduleDraft();
    void updateSettings({ theme: next });
  }

  function insertPrompt(promptText: string): void {
    const snippet = `Q. ${promptText}\n\n`;
    const focused = document.activeElement === bodyInput;
    const start = focused ? (bodyInput.selectionStart ?? bodyInput.value.length) : bodyInput.value.length;
    const end = focused ? (bodyInput.selectionEnd ?? start) : start;
    const total = countChars(bodyInput.value);
    const available = MAX_BODY - total;

    if (available <= 0) {
      limitNote.textContent = `최대 ${MAX_BODY.toLocaleString('ko-KR')}자까지 입력할 수 있어요.`;
      bodyInput.focus();
      return;
    }

    const limitedSnippet = limitChars(snippet, available);
    const insertText = limitedSnippet.value;
    const before = bodyInput.value.slice(0, start);
    const after = bodyInput.value.slice(end);
    bodyInput.value = limitChars(before + insertText + after, MAX_BODY).value;
    const cursor = start + insertText.length;
    bodyInput.focus();
    bodyInput.setSelectionRange(cursor, cursor);
    limitNote.textContent = limitedSnippet.truncated
      ? `최대 ${MAX_BODY.toLocaleString('ko-KR')}자까지만 넣을 수 있어요.`
      : '';
    clearFieldError('body');
    updateCounters();
    updatePreview();
    scheduleDraft();
  }

  async function handleClearDraft(): Promise<void> {
    const ok = await openConfirmDialog({
      title: '초안을 지울까요?',
      message: '지금 쓰고 있는 내용이 사라지고, 저장된 초안도 삭제돼요.',
      confirmLabel: '초안 지우기',
      cancelLabel: '취소',
      tone: 'danger',
      trigger: clearDraftButton,
    });
    if (!ok) return;

    saver.cancel();
    clearDraft();
    const latestSettings = getState().settings;
    const resetRecipient =
      latestSettings.lastRecipient || DEFAULT_RECIPIENT;
    const resetTheme = latestSettings.theme || DEFAULT_THEME;
    recipientInput.value = resetRecipient;
    titleInput.value = '';
    bodyInput.value = '';
    setTheme(resetTheme);
    // setTheme이 초안을 다시 예약하지 않도록 방금 지운 상태를 유지한다.
    saver.cancel();
    clearDraft();
    clearAllErrors();
    updateCounters();
    updatePreview();
    setDraftStatus(MESSAGES.draftCleared, 'idle');
    recipientInput.focus();
  }

  function handleSubmit(event: SubmitEvent): void {
    event.preventDefault();
    const payload: LetterPayload = {
      recipient: finalizeSingleLine(recipientInput.value),
      title: finalizeSingleLine(titleInput.value),
      body: normalizeNfc(bodyInput.value),
      theme,
    };
    const errors = validatePayloadForSeal(payload);
    if (Object.keys(errors).length > 0) {
      showErrors(errors);
      return;
    }

    clearAllErrors();
    recipientInput.value = payload.recipient;
    titleInput.value = payload.title;
    bodyInput.value = payload.body;
    updateCounters();
    updatePreview();
    saver.flush();

    openSealDialog({
      payload,
      trigger: submitButton,
      onSealed: () => {
        sealed = true;
        saver.cancel();
      },
    });
  }

  form.addEventListener('submit', handleSubmit);
  clearDraftButton.addEventListener('click', () => {
    void handleClearDraft();
  });
  previewToggle.addEventListener('click', () => {
    const open = view.classList.toggle('is-preview-open');
    previewToggle.setAttribute('aria-expanded', String(open));
    previewToggleLabel.textContent = open ? '미리보기 닫기' : '미리보기';
  });

  const onBeforeUnload = (): void => {
    if (!sealed) saver.flush();
  };
  window.addEventListener('beforeunload', onBeforeUnload);

  renderPromptChips(PROMPT_PACKS[0]!.id);
  for (const [value, input] of themeInputs) {
    input.checked = value === theme;
  }
  updateCounters();
  updatePreview();
  if (draft) {
    setDraftStatus(MESSAGES.draftRestored, 'idle');
  } else if (draftExpired) {
    setDraftStatus('공용 기기 모드라 하루 지난 초안은 지웠어요.', 'idle');
  } else if (corruptDraft) {
    setDraftStatus('저장된 초안을 불러오지 못했어요.', 'error');
  } else {
    setDraftStatus('초안은 자동으로 저장돼요', 'idle');
  }

  root.append(view);

  return () => {
    window.removeEventListener('beforeunload', onBeforeUnload);
    if (!sealed) saver.flush();
  };
}
