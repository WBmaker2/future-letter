import { navigate } from '../app/router';
import { sealCurrent } from '../app/letter-service';
import { makeAttachmentMeta } from '../crypto/letter-crypto-v2';
import { MESSAGES } from '../data/messages';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_AUDIO_SECONDS,
  MAX_OPEN_YEARS,
  MAX_PASSWORD,
  MIN_OPEN_OFFSET_MS,
  MIN_PASSWORD,
} from '../domain/constants';
import { formatFileSize } from '../domain/format';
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
import type { AttachmentInput, LetterPayload } from '../domain/types';
import { h, clearNode } from './dom';
import { showDialog } from './dialog';
import { svgIcon } from './icons';
import {
  isAudioRecordingAvailable,
  pickAudioMime,
  preparePhotoAttachment,
  type AudioMimeChoice,
} from './media';

export interface SealDialogOptions {
  payload: LetterPayload;
  trigger?: HTMLElement | null;
  onSealed: () => void;
}

export function openSealDialog(options: SealDialogOptions): void {
  const openedAt = new Date();
  const initialOpenAt = defaultOpenAt(openedAt);
  let sealing = false;
  let mediaBusy = false;
  let recording = false;

  let photoAttachment: AttachmentInput | null = null;
  let audioAttachment: AttachmentInput | null = null;
  const previewUrls: string[] = [];

  let mediaRecorder: MediaRecorder | null = null;
  let recordingStream: MediaStream | null = null;
  let recordingTimer: number | null = null;
  let recordingLimitTimer: number | null = null;
  let recordingChunks: Blob[] = [];
  let recordingStartedAt = 0;
  let recordingMime: AudioMimeChoice | null = null;

  const audioSupported = isAudioRecordingAvailable();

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
  const recoveryInput = h('input', {
    type: 'checkbox',
    id: 'seal-recovery',
    checked: true,
  });
  const guardianInput = h('input', {
    type: 'checkbox',
    id: 'seal-guardian',
  });

  const photoInput = h('input', {
    type: 'file',
    id: 'seal-photo-input',
    name: 'photo',
    class: 'file-input',
    accept: 'image/*',
    tabIndex: -1,
    attrs: { 'aria-hidden': 'true' },
  });
  const photoPickButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-secondary btn-small',
      on: { click: () => photoInput.click() },
    },
    svgIcon('upload', 16),
    '사진 고르기',
  );
  const audioRecordButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-secondary btn-small',
      on: { click: () => void toggleRecording() },
    },
    svgIcon('sparkle', 16),
    h('span', { text: '음성 녹음' }),
  );
  const audioLabel = audioRecordButton.querySelector('span')!;
  const audioStatus = h('p', {
    class: 'field-hint recording-status',
    attrs: { 'aria-live': 'off' },
    text: audioSupported
      ? `음성은 ${MAX_AUDIO_SECONDS}초까지 녹음할 수 있어요.`
      : '이 브라우저에서는 음성 녹음을 사용할 수 없어요.',
  });
  const attachmentList = h('div', { class: 'attachment-list' });
  const attachmentError = h('p', {
    class: 'field-error',
    id: 'seal-attachment-error',
    role: 'alert',
    hidden: true,
  });

  const attachmentPanel = h(
    'div',
    { class: 'attachment-panel', attrs: { 'aria-label': '편지 첨부' } },
    h(
      'div',
      { class: 'field-label-row' },
      h('span', { class: 'field-label', text: '사진·음성 첨부 (선택)' }),
      h('span', { class: 'field-counter', text: '사진 1장 · 음성 30초' }),
    ),
    h(
      'div',
      { class: 'attachment-actions' },
      photoPickButton,
      audioRecordButton,
    ),
    h('p', {
      class: 'field-hint',
      text: '사진은 1,280px 이하 JPEG로 줄이고 위치·촬영 정보를 지운 뒤 암호화해요. 첨부 파일도 서버로 전송되지 않아요.',
    }),
    audioStatus,
    attachmentList,
    attachmentError,
    photoInput,
  );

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
    attachmentPanel,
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
      h(
        'label',
        { class: 'checkbox-row checkbox-row--option', attrs: { for: 'seal-recovery' } },
        recoveryInput,
        h(
          'span',
          null,
          '복구 코드 만들기 ',
          h('span', {
            class: 'checkbox-hint',
            text: '(권장 · 비밀번호를 잊었을 때 사용, 완료 화면에서 한 번만 보여요)',
          }),
        ),
      ),
      h(
        'label',
        { class: 'checkbox-row checkbox-row--option', attrs: { for: 'seal-guardian' } },
        guardianInput,
        h(
          'span',
          null,
          '보관자 키 함께 쓰기 ',
          h('span', {
            class: 'checkbox-hint',
            text: '(선택 · 교사·부모 등 보관자의 키가 있어야 열 수 있어요)',
          }),
        ),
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
            text: '열람일과 비밀번호를 정하면 편지와 첨부를 암호화해 봉인해요.',
          }),
        ),
        closeButton,
      ),
      h('div', { class: 'dialog-body' }, form),
    ),
  );

  const dateField = dateInput.closest<HTMLElement>('.field')!;
  const passwordField = passwordInput.closest<HTMLElement>('.field')!;
  const confirmField = confirmInput.closest<HTMLElement>('.field')!;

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
    if (!disabled) syncMediaButtons();
  }

  function setAttachmentError(message: string): void {
    attachmentError.textContent = message;
    attachmentError.hidden = !message;
  }

  function clearPreviewUrls(): void {
    for (const url of previewUrls.splice(0)) {
      URL.revokeObjectURL(url);
    }
  }

  function syncMediaButtons(): void {
    photoPickButton.disabled = sealing || mediaBusy || recording;
    audioRecordButton.disabled =
      sealing || !audioSupported || (mediaBusy && !recording);
    audioRecordButton.classList.toggle('is-recording', recording);
    audioRecordButton.classList.toggle('btn-danger', recording);
    audioRecordButton.classList.toggle('btn-secondary', !recording);
  }

  function makePreviewUrl(attachment: AttachmentInput): string {
    const url = URL.createObjectURL(
      new Blob([attachment.data as unknown as BlobPart], {
        type: attachment.mime,
      }),
    );
    previewUrls.push(url);
    return url;
  }

  function renderAttachments(): void {
    clearPreviewUrls();
    clearNode(attachmentList);
    const items: AttachmentInput[] = [];
    if (photoAttachment) items.push(photoAttachment);
    if (audioAttachment) items.push(audioAttachment);

    for (const attachment of items) {
      const isImage = attachment.kind === 'image';
      const removeButton = h(
        'button',
        {
          type: 'button',
          class: 'attachment-remove',
          attrs: {
            'aria-label': `${isImage ? '사진' : '음성'} 첨부 빼기`,
            title: '첨부 빼기',
          },
          on: {
            click: () => {
              if (sealing) return;
              if (isImage) photoAttachment = null;
              else audioAttachment = null;
              setAttachmentError('');
              renderAttachments();
              syncMediaButtons();
            },
          },
        },
        svgIcon('x', 16),
      );
      const preview = isImage
        ? h('img', {
            class: 'attachment-thumb',
            src: makePreviewUrl(attachment),
            alt: `${attachment.name} 미리보기`,
          })
        : h('audio', {
            class: 'attachment-audio',
            attrs: { controls: '', preload: 'metadata' },
            src: makePreviewUrl(attachment),
          });
      attachmentList.append(
        h(
          'div',
          { class: 'attachment-item' },
          preview,
          h(
            'div',
            { class: 'attachment-info' },
            h('strong', { text: attachment.name }),
            h('span', {
              text: `${isImage ? '사진' : '음성'} · ${formatFileSize(attachment.size)} · 암호화해서 함께 봉인해요`,
            }),
          ),
          removeButton,
        ),
      );
    }
  }

  function stopStream(): void {
    if (recordingStream) {
      for (const track of recordingStream.getTracks()) track.stop();
      recordingStream = null;
    }
  }

  function clearRecordingTimers(): void {
    if (recordingTimer !== null) {
      window.clearInterval(recordingTimer);
      recordingTimer = null;
    }
    if (recordingLimitTimer !== null) {
      window.clearTimeout(recordingLimitTimer);
      recordingLimitTimer = null;
    }
  }

  function updateRecordingUi(): void {
    audioRecordButton.classList.toggle('is-recording', recording);
    audioRecordButton.classList.toggle('btn-danger', recording);
    audioRecordButton.classList.toggle('btn-secondary', !recording);
    if (recording) {
      const seconds = Math.min(
        MAX_AUDIO_SECONDS,
        Math.max(0, (Date.now() - recordingStartedAt) / 1000),
      );
      audioLabel.textContent = '녹음 중지';
      audioStatus.textContent = `녹음 중… ${seconds.toFixed(1)}초 / ${MAX_AUDIO_SECONDS}초`;
    } else {
      audioLabel.textContent = audioAttachment ? '다시 녹음' : '음성 녹음';
      audioStatus.textContent = audioSupported
        ? `음성은 ${MAX_AUDIO_SECONDS}초까지 녹음할 수 있어요.`
        : '이 브라우저에서는 음성 녹음을 사용할 수 없어요.';
    }
    syncMediaButtons();
  }

  async function finishRecording(save: boolean): Promise<void> {
    clearRecordingTimers();
    stopStream();
    mediaRecorder = null;
    const chunks = recordingChunks;
    const mimeChoice = recordingMime;
    recordingChunks = [];
    recordingMime = null;
    recordingStartedAt = 0;
    recording = false;

    if (save && mimeChoice && chunks.length > 0) {
      const blob = new Blob(chunks, { type: mimeChoice.storedMime });
      if (blob.size === 0) {
        setAttachmentError('녹음된 소리가 없어요. 다시 시도해 주세요.');
      } else if (blob.size > MAX_ATTACHMENT_BYTES) {
        setAttachmentError('음성이 2MB를 넘어요. 30초 이내로 다시 녹음해 주세요.');
      } else {
        try {
          const data = new Uint8Array(await blob.arrayBuffer());
          audioAttachment = makeAttachmentMeta({
            kind: 'audio',
            mime: mimeChoice.storedMime,
            name: `음성 편지.${mimeChoice.extension}`,
            data,
          });
          setAttachmentError('');
          renderAttachments();
        } catch {
          setAttachmentError('녹음한 음성을 저장하지 못했어요. 다시 시도해 주세요.');
        }
      }
    }

    mediaBusy = false;
    updateRecordingUi();
  }

  function stopRecording(): void {
    if (!recording || !mediaRecorder) return;
    if (mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    }
    recording = false;
    mediaBusy = true;
    updateRecordingUi();
  }

  async function startRecording(): Promise<void> {
    if (recording || mediaBusy || sealing) return;
    const mimeChoice = pickAudioMime();
    if (!mimeChoice) {
      setAttachmentError('이 브라우저에서는 음성 녹음을 사용할 수 없어요.');
      return;
    }
    setAttachmentError('');
    mediaBusy = true;
    syncMediaButtons();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingStream = stream;
      const recorder = new MediaRecorder(stream, {
        mimeType: mimeChoice.recorderMime,
      });
      mediaRecorder = recorder;
      recordingMime = mimeChoice;
      recordingChunks = [];
      recordingStartedAt = Date.now();
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) recordingChunks.push(event.data);
      };
      recorder.onerror = () => {
        setAttachmentError('녹음 중 문제가 생겼어요. 다시 시도해 주세요.');
        void finishRecording(false);
      };
      recorder.onstop = () => {
        void finishRecording(true);
      };
      recorder.start();
      recording = true;
      mediaBusy = false;
      updateRecordingUi();
      recordingTimer = window.setInterval(updateRecordingUi, 200);
      recordingLimitTimer = window.setTimeout(
        () => stopRecording(),
        MAX_AUDIO_SECONDS * 1000,
      );
    } catch {
      mediaBusy = false;
      recording = false;
      stopStream();
      setAttachmentError(
        '마이크 권한을 허용해 주세요. 권한이 없으면 음성 첨부 없이도 봉인할 수 있어요.',
      );
      updateRecordingUi();
    }
  }

  async function toggleRecording(): Promise<void> {
    if (recording) stopRecording();
    else await startRecording();
  }

  photoInput.addEventListener('change', () => {
    const file = photoInput.files?.[0];
    photoInput.value = '';
    if (!file || sealing || recording || mediaBusy) return;
    mediaBusy = true;
    setAttachmentError('');
    syncMediaButtons();
    void preparePhotoAttachment(file)
      .then((attachment) => {
        photoAttachment = attachment;
        renderAttachments();
      })
      .catch((error: unknown) => {
        setAttachmentError(
          error instanceof Error
            ? error.message
            : '사진을 준비하지 못했어요. 다른 사진을 골라 주세요.',
        );
      })
      .finally(() => {
        mediaBusy = false;
        syncMediaButtons();
      });
  });

  function cleanupMedia(): void {
    clearRecordingTimers();
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.onstop = null;
      try {
        mediaRecorder.stop();
      } catch {
        // 이미 멈춘 녹음기
      }
    }
    mediaRecorder = null;
    recording = false;
    mediaBusy = false;
    stopStream();
    clearPreviewUrls();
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
  dialog.addEventListener('close', cleanupMedia, { once: true });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (sealing) return;
    if (recording) {
      showErrors(['녹음을 먼저 멈춰 주세요.']);
      return;
    }
    if (mediaBusy) {
      showErrors(['첨부를 준비하는 중이에요. 잠시 후 다시 시도해 주세요.']);
      return;
    }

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
    busyText.textContent =
      attachmentsForSeal().length > 0
        ? '편지와 첨부를 암호화하고 있어요. 잠시만 기다려 주세요.'
        : '편지를 암호화하고 있어요. 잠시만 기다려 주세요.';
    busyText.hidden = false;

    void sealCurrent(
      options.payload,
      passwordValue,
      openAt,
      keepLocalInput.checked,
      now,
      {
        recovery: recoveryInput.checked,
        guardian: guardianInput.checked,
        attachments: attachmentsForSeal(),
      },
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

  function attachmentsForSeal(): AttachmentInput[] {
    const attachments: AttachmentInput[] = [];
    if (photoAttachment) attachments.push(photoAttachment);
    if (audioAttachment) attachments.push(audioAttachment);
    return attachments;
  }

  updateDdayHint();
  updateStrength();
  syncSubmit();
  syncMediaButtons();
  renderAttachments();

  showDialog(dialog, {
    trigger: options.trigger ?? null,
    closeOnBackdrop: false,
  });
  dateInput.focus({ preventScroll: true });
}
