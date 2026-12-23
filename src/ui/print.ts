import { clearNode } from './dom';

let cleanupTimer: number | null = null;
let activeCleanup: (() => void) | null = null;
let originalTitle: string | null = null;

export function printNode(node: Node, documentTitle: string): void {
  const root = document.getElementById('print-root');
  if (!root) return;

  // 인쇄가 겹쳐도 처음 화면의 제목으로 정확히 되돌릴 수 있게 보관한다.
  const titleBefore = originalTitle ?? document.title;

  if (activeCleanup) {
    window.removeEventListener('afterprint', activeCleanup);
    activeCleanup();
  }
  originalTitle = titleBefore;

  clearNode(root);
  root.append(node);
  document.title = documentTitle;

  const cleanup = (): void => {
    clearNode(root);
    document.title = titleBefore;
    window.removeEventListener('afterprint', cleanup);
    if (cleanupTimer !== null) {
      window.clearTimeout(cleanupTimer);
      cleanupTimer = null;
    }
    if (activeCleanup === cleanup) {
      activeCleanup = null;
      originalTitle = null;
    }
  };

  activeCleanup = cleanup;
  window.addEventListener('afterprint', cleanup, { once: true });
  window.print();

  // afterprint가 오지 않는 환경에서도 평문 인쇄 영역을 오래 남기지 않는다.
  if (activeCleanup === cleanup) {
    cleanupTimer = window.setTimeout(cleanup, 15_000);
  }
}
