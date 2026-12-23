import { getState } from '../app/store';
import { MESSAGES } from '../data/messages';
import { formatFileSize } from '../domain/format';
import { h } from './dom';
import { showDialog } from './dialog';
import { svgIcon } from './icons';
import { isServiceWorkerControlled, isStandalonePwa } from './platform';

function persistenceLabel(value: boolean | null): string {
  if (value === true) return '영구 보관 허용됨';
  if (value === false) return '영구 보관 허용되지 않음';
  return '알 수 없음 · 브라우저 미지원 가능';
}

export function openAppInfoDialog(trigger?: HTMLElement | null): void {
  const state = getState();
  const titleId = `app-info-title-${Date.now()}`;

  const rows: Array<[string, string]> = [
    ['버전', `v${__APP_VERSION__}`],
    ['우체통 저장소', state.storageAvailable ? '사용 가능' : '사용할 수 없음'],
    ['영구 보관', persistenceLabel(state.storagePersisted)],
    [
      '앱 사용량',
      state.storageUsage === null ? '알 수 없음' : formatFileSize(state.storageUsage),
    ],
    [
      '오프라인 준비',
      isServiceWorkerControlled() ? '준비됨' : '첫 방문 후 준비돼요',
    ],
    ['실행 방식', isStandalonePwa() ? '설치된 앱처럼 실행 중' : '브라우저 탭에서 실행 중'],
    ['공용 기기 모드', state.settings.sharedDeviceMode ? '켜짐' : '꺼짐'],
    [
      '읽기 테마',
      state.settings.readingTheme === 'dark'
        ? '어두운 읽기'
        : state.settings.readingTheme === 'contrast'
          ? '고대비'
          : '편지지 그대로',
    ],
    ['보관한 편지', `${state.records.length}통`],
  ];

  const dialog = h('dialog', {
    class: 'app-dialog app-info-dialog',
    attrs: { 'aria-labelledby': titleId },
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
          h('p', { class: 'eyebrow', text: '이 기기에서만' }),
          h('h2', { class: 'dialog-title', id: titleId, text: '앱 정보' }),
          h('p', {
            class: 'dialog-subtitle',
            text: '서버나 계정 없이 이 브라우저 안에서만 동작해요.',
          }),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'dialog-close',
            attrs: { 'aria-label': '앱 정보 닫기' },
            on: { click: () => dialog.close() },
          },
          svgIcon('x', 20),
        ),
      ),
      h(
        'div',
        { class: 'dialog-body' },
        h(
          'dl',
          { class: 'info-list' },
          ...rows.flatMap(([label, value]) => [
            h('dt', { text: label }),
            h('dd', { text: value }),
          ]),
        ),
        h(
          'div',
          { class: 'seal-notice' },
          svgIcon('clock', 18),
          h(
            'div',
            null,
            h('p', { text: MESSAGES.timeLockNotice }),
            h('p', {
              text: '편지 본문과 비밀번호는 어디에도 전송되거나 저장되지 않아요. 다만 이 기기의 우체통은 브라우저가 정리할 수 있으니 .fletter 파일을 꼭 보관해 주세요.',
            }),
          ),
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
