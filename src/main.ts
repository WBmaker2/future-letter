import './styles/main.css';
import { registerSW } from 'virtual:pwa-register';
import {
  clearAllSessionPayloads,
  dismissInstall,
  initApp,
  registerUpdateHandler,
  setInstallPrompt,
  setUpdateAvailable,
  type InstallPromptEvent,
} from './app/letter-service';
import { startRouter, type Route } from './app/router';
import { openAppInfoDialog } from './ui/app-info';
import { mountClassroom } from './ui/classroom-view';
import { mountCompletion } from './ui/completion';
import { h } from './ui/dom';
import { mountLetterView } from './ui/letter-view';
import { mountMailbox } from './ui/mailbox';
import { openSettingsDialog } from './ui/settings-dialog';
import { mountTeacherView } from './ui/teacher-view';
import { showToast } from './ui/toast';
import { mountWriter } from './ui/writer';

function mountRoute(route: Route, root: HTMLElement): (() => void) | void {
  if (route.name === 'mailbox') return mountMailbox(root);
  if (route.name === 'write') return mountWriter(root);
  if (route.name === 'done') return mountCompletion(root);
  if (route.name === 'teacher') return mountTeacherView(root);
  if (route.name === 'classroom') return mountClassroom(root);
  return mountLetterView(root, route.storageKey);
}

function setupInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    setInstallPrompt(event as InstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => {
    void dismissInstall();
  });
}

function setupPwaUpdates(): void {
  if (!import.meta.env.PROD) return;

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      setUpdateAvailable(true);
    },
    onOfflineReady() {
      showToast('오프라인에서도 편지를 쓰고 열어 볼 수 있어요.', 'success');
    },
  });

  registerUpdateHandler(() => {
    void updateSW(true);
  });
}

function setupSkipLink(): void {
  const skipLink = document.getElementById('skip-link');
  const main = document.getElementById('main');
  skipLink?.addEventListener('click', (event) => {
    event.preventDefault();
    main?.focus();
  });
}

function setupFooterInfo(): void {
  const versionEl = document.getElementById('app-version');
  if (versionEl) versionEl.textContent = `v${__APP_VERSION__}`;
  const infoButton = document.getElementById('app-info-button');
  infoButton?.addEventListener('click', () => {
    openAppInfoDialog(infoButton);
  });
  const settingsButton = document.getElementById('settings-button');
  settingsButton?.addEventListener('click', () => {
    openSettingsDialog(settingsButton);
  });
}

function showBootError(): void {
  const main = document.getElementById('main');
  if (!main) return;
  main.replaceChildren(
    h(
      'section',
      { class: 'view boot-error' },
      h('p', { class: 'eyebrow', text: '시작 오류' }),
      h('h1', { class: 'view-title', text: '앱을 시작하지 못했어요.' }),
      h('p', {
        class: 'lede',
        text: '브라우저를 새로고침한 뒤 다시 시도해 주세요. 문제가 계속되면 시크릿 창이 아닌 일반 창에서 열어 보세요.',
      }),
    ),
  );
}

async function boot(): Promise<void> {
  const main = document.getElementById('main');
  if (!main) return;

  setupSkipLink();
  setupFooterInfo();
  setupInstallPrompt();
  setupPwaUpdates();

  try {
    await initApp();
    startRouter({
      root: main,
      mount: mountRoute,
      onRouteChange: () => {
        clearAllSessionPayloads();
      },
    });
  } catch {
    showBootError();
  }
}

void boot();
