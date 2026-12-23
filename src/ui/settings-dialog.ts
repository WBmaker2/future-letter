import { navigate } from '../app/router';
import { getState } from '../app/store';
import { updateSettings, wipeAllData } from '../app/letter-service';
import { MAX_AUDIO_SECONDS } from '../domain/constants';
import type { ReadingTheme } from '../domain/types';
import { clearDraft } from '../storage/draft';
import { h } from './dom';
import { openConfirmDialog, showDialog } from './dialog';
import { svgIcon } from './icons';
import { showToast } from './toast';

const READING_THEME_OPTIONS: Array<{
  value: ReadingTheme;
  label: string;
  description: string;
}> = [
  { value: 'paper', label: '편지지 그대로', description: '편지지 테마의 색을 그대로 보여 줘요.' },
  { value: 'dark', label: '어두운 읽기', description: '어두운 배경에 밝은 글씨로 읽어요.' },
  { value: 'contrast', label: '고대비', description: '검정 배경·흰 글씨·노란 강조로 또렷하게 읽어요.' },
];

export function openSettingsDialog(trigger?: HTMLElement | null): void {
  const settings = getState().settings;
  const titleId = `settings-title-${Date.now()}`;
  let selectedTheme: ReadingTheme = settings.readingTheme;

  const dialog = h('dialog', {
    class: 'app-dialog settings-dialog',
    attrs: { 'aria-labelledby': titleId },
  });

  const themeRadios = READING_THEME_OPTIONS.map((option) => {
    const input = h('input', {
      type: 'radio',
      name: 'reading-theme',
      value: option.value,
      checked: option.value === selectedTheme,
      on: {
        change: (event) => {
          if (!(event.target as HTMLInputElement).checked) return;
          selectedTheme = option.value;
          void updateSettings({ readingTheme: option.value });
        },
      },
    });
    return h(
      'label',
      { class: 'settings-radio-row' },
      input,
      h(
        'span',
        null,
        h('strong', { text: option.label }),
        h('span', { text: option.description }),
      ),
    );
  });

  const sharedToggle = h('input', {
    type: 'checkbox',
    id: 'settings-shared-device',
    checked: settings.sharedDeviceMode,
    on: {
      change: (event) => {
        const enabled = (event.target as HTMLInputElement).checked;
        void updateSettings({ sharedDeviceMode: enabled });
        showToast(
          enabled
            ? '공용 기기 모드를 켰어요. 읽기 화면이 2분 뒤 자동으로 잠기고, 탭을 떠나도 잠겨요.'
            : '공용 기기 모드를 껐어요.',
          'info',
        );
      },
    },
  });

  const wipeButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-danger',
      id: 'settings-wipe',
      on: {
        click: () => {
          dialog.close();
          void handleWipe();
        },
      },
    },
    svgIcon('trash', 17),
    '이 기기의 데이터 모두 지우기',
  );

  async function handleWipe(): Promise<void> {
    const ok = await openConfirmDialog({
      title: '이 기기의 우체통을 모두 지울까요?',
      message:
        '우체통의 편지·별명·설정·초안이 이 브라우저에서 모두 사라져요. 내려받은 .fletter 파일은 그대로 남아 있어요. 이 작업은 되돌릴 수 없어요.',
      confirmLabel: '모두 지우기',
      cancelLabel: '취소',
      tone: 'danger',
      trigger,
    });
    if (!ok) return;
    try {
      await wipeAllData();
      navigate('#/mailbox', { force: true });
      // 쓰기 화면의 대기 중 초안이 라우트 정리에서 다시 저장될 수 있으므로 한 번 더 지운다.
      clearDraft();
      showToast('이 기기의 데이터를 모두 지웠어요.', 'success');
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : '데이터를 지우지 못했어요.',
        'error',
      );
    }
  }

  const closeButton = h(
    'button',
    {
      type: 'button',
      class: 'dialog-close',
      attrs: { 'aria-label': '설정 닫기' },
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
          h('p', { class: 'eyebrow', text: '이 기기 설정' }),
          h('h2', { class: 'dialog-title', id: titleId, text: '설정' }),
          h('p', {
            class: 'dialog-subtitle',
            text: '설정은 이 브라우저에만 저장돼요. 서버로 보내지 않아요.',
          }),
        ),
        closeButton,
      ),
      h(
        'div',
        { class: 'dialog-body' },
        h(
          'fieldset',
          { class: 'settings-section' },
          h('legend', { class: 'prompt-legend', text: '읽기 테마' }),
          ...themeRadios,
        ),
        h(
          'fieldset',
          { class: 'settings-section' },
          h('legend', { class: 'prompt-legend', text: '공용 기기 모드' }),
          h(
            'label',
            { class: 'checkbox-row checkbox-row--option', attrs: { for: 'settings-shared-device' } },
            sharedToggle,
            h(
              'span',
              null,
              '공용 기기로 사용하기 ',
              h('span', {
                class: 'checkbox-hint',
                text: `(읽기 화면 2분 자동 잠금 · 탭을 떠나면 즉시 잠금 · 24시간 지난 초안 삭제)`,
              }),
            ),
          ),
          h('p', {
            class: 'field-hint',
            text: '교실 태블릿처럼 여러 사람이 함께 쓰는 기기에서 켜 두면 좋아요. 자동 잠금 뒤에는 비밀번호(또는 복구 코드)를 다시 입력해야 편지를 볼 수 있어요.',
          }),
        ),
        h(
          'div',
          { class: 'seal-notice' },
          svgIcon('shield', 18),
          h('p', {
            text: `편지 본문과 첨부는 이 기기 밖으로 나가지 않아요. 음성 첨부는 최대 ${MAX_AUDIO_SECONDS}초, 사진은 1장까지예요.`,
          }),
        ),
        h(
          'div',
          { class: 'settings-danger' },
          h('div', null,
            h('strong', { text: '이 기기의 우체통 비우기' }),
            h('p', {
              class: 'field-hint',
              text: '공용 기기를 반납하기 전에 우체통·별명·설정·초안을 모두 지울 수 있어요. .fletter 파일은 남아요.',
            }),
          ),
          wipeButton,
        ),
        h(
          'div',
          { class: 'dialog-actions' },
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-primary',
              on: { click: () => dialog.close() },
            },
            '닫기',
          ),
        ),
      ),
    ),
  );

  showDialog(dialog, { trigger: trigger ?? null });
}
