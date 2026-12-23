import { h, clearNode } from './dom';
import { svgIcon } from './icons';

const TOTAL_SECONDS = 40 * 60;
const PHASES = [
  { title: '질문 나누기', detail: '오늘의 질문을 함께 읽고, 떠오르는 생각을 말해요.', until: 5 * 60 },
  { title: '편지 쓰기', detail: '질문 칩을 골라도 좋고, 지금의 마음을 자유롭게 적어요.', until: 20 * 60 },
  { title: '봉인하기', detail: '열람일과 비밀번호를 정하고, 확인란을 읽은 뒤 봉인해요.', until: 25 * 60 },
  { title: '인증서·파일 보관', detail: '.fletter 파일과 인증서를 안전한 곳에 보관하고, 캘린더에 열람일을 추가해요.', until: 35 * 60 },
  { title: '마무리', detail: '보관 체크리스트를 확인하고, 공용 기기에서는 초안을 지워요.', until: 40 * 60 },
];

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function phaseIndexAt(elapsedSeconds: number): number {
  return PHASES.findIndex((phase) => elapsedSeconds < phase.until);
}

export function mountClassroom(root: HTMLElement): () => void {
  let running = false;
  let elapsedMs = 0;
  let startedAt = 0;
  let interval: number | null = null;
  let lastPhase = -1;

  const timerDisplay = h('p', {
    class: 'timer-display',
    role: 'timer',
    text: formatClock(TOTAL_SECONDS),
  });
  const timerState = h('p', {
    class: 'timer-state',
    attrs: { 'aria-live': 'polite' },
    text: '시작 버튼을 누르면 40분 타이머가 시작돼요.',
  });
  const phaseList = h('ol', { class: 'phase-list' });
  const phaseLive = h('p', {
    class: 'sr-only',
    role: 'status',
    attrs: { 'aria-live': 'polite' },
  });

  const startButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-primary btn-large',
      id: 'timer-start',
      on: { click: () => (running ? pause() : startTimer()) },
    },
    svgIcon('clock', 18),
    '수업 시작',
  );
  const resetButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-secondary',
      id: 'timer-reset',
      on: { click: () => resetTimer() },
    },
    svgIcon('refresh', 17),
    '처음으로',
  );

  function currentElapsedMs(): number {
    return elapsedMs + (running ? Date.now() - startedAt : 0);
  }

  function totalRemainingSeconds(): number {
    return Math.max(0, TOTAL_SECONDS - Math.floor(currentElapsedMs() / 1000));
  }

  function renderPhases(): void {
    const remaining = totalRemainingSeconds();
    const elapsed = TOTAL_SECONDS - remaining;
    const activeIndex = remaining <= 0 ? -1 : phaseIndexAt(elapsed);
    clearNode(phaseList);
    PHASES.forEach((phase, index) => {
      const isCurrent = index === activeIndex;
      const isDone = remaining <= 0 || index < activeIndex;
      phaseList.append(
        h(
          'li',
          {
            class: `phase-item${isCurrent ? ' is-current' : ''}${isDone ? ' is-done' : ''}`,
            attrs: isCurrent ? { 'aria-current': 'step' } : {},
          },
          h(
            'div',
            { class: 'phase-time' },
            formatClock(index === 0 ? 0 : PHASES[index - 1]!.until),
            '–',
            formatClock(phase.until),
          ),
          h(
            'div',
            null,
            h('strong', { text: phase.title }),
            h('p', { text: phase.detail }),
          ),
        ),
      );
    });
    if (activeIndex !== lastPhase) {
      lastPhase = activeIndex;
      phaseLive.textContent =
        activeIndex >= 0
          ? `지금 단계: ${PHASES[activeIndex]!.title}`
          : '수업 시간이 끝났어요.';
    }
  }

  function renderTimer(): void {
    const remaining = totalRemainingSeconds();
    timerDisplay.textContent = formatClock(remaining);
    if (remaining <= 0) {
      timerState.textContent = '40분이 지났어요. 마무리하고 파일을 꼭 보관해 주세요.';
      if (running) {
        running = false;
        elapsedMs = TOTAL_SECONDS * 1000;
        stopInterval();
        startButton.replaceChildren(svgIcon('clock', 18), '수업 시작');
      }
    } else if (running) {
      timerState.textContent = '수업 진행 중이에요. 탭을 벗어나도 타이머는 계속 흘러가요.';
    } else if (elapsedMs > 0) {
      timerState.textContent = '일시정지했어요. 다시 시작을 누르면 이어서 진행돼요.';
    }
    renderPhases();
  }

  function stopInterval(): void {
    if (interval !== null) {
      window.clearInterval(interval);
      interval = null;
    }
  }

  function startTimer(): void {
    if (running) return;
    if (elapsedMs >= TOTAL_SECONDS * 1000) elapsedMs = 0;
    running = true;
    startedAt = Date.now();
    startButton.replaceChildren(svgIcon('clock', 18), '일시정지');
    renderTimer();
    stopInterval();
    interval = window.setInterval(renderTimer, 250);
  }

  function pause(): void {
    if (!running) return;
    elapsedMs += Date.now() - startedAt;
    running = false;
    stopInterval();
    startButton.replaceChildren(svgIcon('clock', 18), '계속하기');
    renderTimer();
  }

  function resetTimer(): void {
    running = false;
    elapsedMs = 0;
    lastPhase = -1;
    stopInterval();
    startButton.replaceChildren(svgIcon('clock', 18), '수업 시작');
    timerState.textContent = '시작 버튼을 누르면 40분 타이머가 시작돼요.';
    renderTimer();
  }

  const view = h(
    'section',
    { class: 'view classroom-view' },
    h(
      'div',
      { class: 'view-top' },
      h(
        'a',
        { class: 'back-link', href: '#/mailbox' },
        svgIcon('arrowLeft', 17),
        '우체통',
      ),
      h(
        'a',
        { class: 'btn btn-ghost btn-small', href: '#/teacher' },
        svgIcon('fileText', 16),
        '교사용 파일 점검기',
      ),
    ),
    h(
      'header',
      { class: 'view-heading' },
      h('p', { class: 'eyebrow', text: '교실 봉인식' }),
      h('h1', { class: 'view-title', text: '40분, 미래의 나에게 쓰는 시간' }),
      h('p', {
        class: 'lede',
        text: '프로젝터에 띄워 두고 수업 흐름을 함께 봐요. 타이머는 이 화면에서만 돌아가고, 서버나 다른 기기로 보내지 않아요.',
      }),
    ),
    h(
      'div',
      { class: 'classroom-layout' },
      h(
        'section',
        { class: 'timer-card paper-panel', attrs: { 'aria-labelledby': 'timer-title' } },
        h('h2', { class: 'section-title', id: 'timer-title', text: '남은 시간' }),
        timerDisplay,
        timerState,
        h('div', { class: 'timer-actions' }, startButton, resetButton),
        phaseLive,
      ),
      h(
        'section',
        { class: 'phase-card paper-panel', attrs: { 'aria-labelledby': 'phase-title' } },
        h('h2', { class: 'section-title', id: 'phase-title', text: '수업 흐름' }),
        phaseList,
        h(
          'div',
          { class: 'classroom-actions' },
          h(
            'a',
            { class: 'btn btn-primary', href: '#/write' },
            svgIcon('pen', 18),
            '편지 쓰기 시작',
          ),
          h(
            'a',
            { class: 'btn btn-secondary', href: '#/teacher' },
            svgIcon('shield', 17),
            '제출 파일 점검·번호 라벨',
          ),
        ),
      ),
    ),
  );

  root.append(view);
  renderTimer();

  return () => {
    stopInterval();
  };
}
