import { h } from './dom';
import { svgIcon } from './icons';

export type ToastTone = 'info' | 'success' | 'error';

export function showToast(message: string, tone: ToastTone = 'info'): void {
  const region = document.getElementById('toast-region');
  if (!region) return;

  while (region.children.length >= 3) {
    region.firstElementChild?.remove();
  }

  const iconName = tone === 'error' ? 'alert' : tone === 'success' ? 'check' : 'info';
  const toast = h(
    'div',
    { class: `toast toast--${tone}` },
    svgIcon(iconName, 18),
    h('span', { class: 'toast-message', text: message }),
  );

  let removed = false;
  const remove = (): void => {
    if (removed) return;
    removed = true;
    toast.classList.add('is-leaving');
    window.setTimeout(() => toast.remove(), 240);
  };

  toast.addEventListener('click', remove);
  region.append(toast);
  window.setTimeout(remove, 4600);
}
