import { clearNode } from '../ui/dom';

export type Route =
  | { name: 'mailbox' }
  | { name: 'write' }
  | { name: 'done' }
  | { name: 'letter'; storageKey: string }
  | { name: 'teacher' }
  | { name: 'classroom' };

export type Cleanup = () => void;

export interface RouterOptions {
  root: HTMLElement;
  mount: (route: Route, root: HTMLElement) => Cleanup | void;
  onRouteChange?: (route: Route) => void;
}

export function parseRoute(hash: string): Route {
  const clean = hash
    .replace(/^#/, '')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '');

  if (clean === '' || clean === 'mailbox') return { name: 'mailbox' };
  if (clean === 'write') return { name: 'write' };
  if (clean === 'done') return { name: 'done' };
  if (clean === 'teacher') return { name: 'teacher' };
  if (clean === 'classroom') return { name: 'classroom' };

  const match = /^letter\/([^/]+)$/.exec(clean);
  if (match && match[1]) {
    try {
      return { name: 'letter', storageKey: decodeURIComponent(match[1]) };
    } catch {
      return { name: 'mailbox' };
    }
  }
  return { name: 'mailbox' };
}

export function routeToHash(route: Route): string {
  if (route.name === 'mailbox') return '#/mailbox';
  if (route.name === 'write') return '#/write';
  if (route.name === 'done') return '#/done';
  if (route.name === 'teacher') return '#/teacher';
  if (route.name === 'classroom') return '#/classroom';
  return `#/letter/${encodeURIComponent(route.storageKey)}`;
}

function routeKey(route: Route): string {
  return route.name === 'letter' ? `letter:${route.storageKey}` : route.name;
}

let options: RouterOptions | null = null;
let currentCleanup: Cleanup | null = null;
let currentKey = '';
let started = false;

function handleRoute(force = false): void {
  if (!options) return;
  const { root, mount, onRouteChange } = options;

  const route = parseRoute(window.location.hash);
  const canonical = routeToHash(route);
  if (window.location.hash !== canonical) {
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}${canonical}`,
    );
  }

  const key = routeKey(route);
  if (!force && key === currentKey) return;

  document
    .querySelectorAll<HTMLDialogElement>('dialog[open]')
    .forEach((dialog) => dialog.close());

  if (currentCleanup) {
    currentCleanup();
    currentCleanup = null;
  }

  onRouteChange?.(route);
  clearNode(root);
  currentKey = key;
  window.scrollTo(0, 0);
  const cleanup = mount(route, root);
  currentCleanup = typeof cleanup === 'function' ? cleanup : null;

  const heading = root.querySelector('h1');
  if (heading instanceof HTMLElement) {
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  } else {
    root.focus({ preventScroll: true });
  }
}

export function startRouter(routerOptions: RouterOptions): void {
  options = routerOptions;
  if (!started) {
    started = true;
    window.addEventListener('hashchange', () => handleRoute(false));
  }
  handleRoute(true);
}

export function navigate(
  path: string,
  navigateOptions: { replace?: boolean; force?: boolean } = {},
): void {
  const normalized = path.startsWith('#')
    ? path
    : `#${path.startsWith('/') ? path : `/${path}`}`;

  if (navigateOptions.replace) {
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}${normalized}`,
    );
    handleRoute(true);
    return;
  }

  if (window.location.hash === normalized) {
    if (navigateOptions.force !== false) handleRoute(true);
    return;
  }

  window.location.hash = normalized;
}

export function rerenderCurrentRoute(): void {
  handleRoute(true);
}
