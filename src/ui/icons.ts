const SVG_NS = 'http://www.w3.org/2000/svg';

type IconPart = [tag: string, attrs: Record<string, string | number>];

export type IconName =
  | 'mail'
  | 'lock'
  | 'unlock'
  | 'pen'
  | 'download'
  | 'upload'
  | 'print'
  | 'trash'
  | 'arrowLeft'
  | 'arrowRight'
  | 'check'
  | 'clock'
  | 'eye'
  | 'eyeOff'
  | 'x'
  | 'sparkle'
  | 'shield'
  | 'calendar'
  | 'fileText'
  | 'refresh'
  | 'info'
  | 'alert'
  | 'install';

const ICONS: Record<IconName, IconPart[]> = {
  mail: [
    ['rect', { x: 3, y: 5, width: 18, height: 14, rx: 2 }],
    ['path', { d: 'm3 7 9 6 9-6' }],
  ],
  lock: [
    ['rect', { x: 5, y: 11, width: 14, height: 10, rx: 2 }],
    ['path', { d: 'M8 11V7a4 4 0 0 1 8 0v4' }],
  ],
  unlock: [
    ['rect', { x: 5, y: 11, width: 14, height: 10, rx: 2 }],
    ['path', { d: 'M8 11V7a4 4 0 0 1 7.5-2' }],
  ],
  pen: [
    ['path', { d: 'M12 20h9' }],
    ['path', { d: 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z' }],
  ],
  download: [
    ['path', { d: 'M12 3v12' }],
    ['path', { d: 'm7 10 5 5 5-5' }],
    ['path', { d: 'M5 21h14' }],
  ],
  upload: [
    ['path', { d: 'M12 21V9' }],
    ['path', { d: 'm7 14 5-5 5 5' }],
    ['path', { d: 'M5 3h14' }],
  ],
  print: [
    ['path', { d: 'M6 9V3h12v6' }],
    ['rect', { x: 6, y: 14, width: 12, height: 7 }],
    ['path', { d: 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2' }],
  ],
  trash: [
    ['path', { d: 'M3 6h18' }],
    ['path', { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }],
    ['path', { d: 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' }],
    ['path', { d: 'M10 11v6M14 11v6' }],
  ],
  arrowLeft: [
    ['path', { d: 'M19 12H5' }],
    ['path', { d: 'm12 19-7-7 7-7' }],
  ],
  arrowRight: [
    ['path', { d: 'M5 12h14' }],
    ['path', { d: 'm12 5 7 7-7 7' }],
  ],
  check: [['path', { d: 'M20 6 9 17l-5-5' }]],
  clock: [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['path', { d: 'M12 7v5l3 2' }],
  ],
  eye: [
    ['path', { d: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z' }],
    ['circle', { cx: 12, cy: 12, r: 3 }],
  ],
  eyeOff: [
    ['path', { d: 'm3 3 18 18' }],
    ['path', { d: 'M10.6 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17.5 17.5 0 0 1-3.2 4.1' }],
    ['path', { d: 'M6.2 6.7A17.7 17.7 0 0 0 2 12s3.5 7 10 7a10.4 10.4 0 0 0 4.2-.9' }],
    ['path', { d: 'M9.9 9.9a3 3 0 0 0 4.2 4.2' }],
  ],
  x: [
    ['path', { d: 'M18 6 6 18' }],
    ['path', { d: 'm6 6 12 12' }],
  ],
  sparkle: [
    ['path', { d: 'm12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z' }],
    ['path', { d: 'm19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z' }],
  ],
  shield: [
    ['path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z' }],
    ['path', { d: 'm9 12 2 2 4-4' }],
  ],
  calendar: [
    ['rect', { x: 3, y: 4, width: 18, height: 18, rx: 2 }],
    ['path', { d: 'M16 2v4M8 2v4M3 10h18' }],
  ],
  fileText: [
    ['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z' }],
    ['path', { d: 'M14 2v6h6M8 13h8M8 17h8' }],
  ],
  refresh: [
    ['path', { d: 'M21 12a9 9 0 0 1-15.5 6.2L3 16' }],
    ['path', { d: 'M3 12a9 9 0 0 1 15.5-6.2L21 8' }],
    ['path', { d: 'M3 21v-5h5M21 3v5h-5' }],
  ],
  info: [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['path', { d: 'M12 11v6M12 7.5v.5' }],
  ],
  alert: [
    ['path', { d: 'M10.3 3.7 2.2 17.3A2 2 0 0 0 3.9 20h16.2a2 2 0 0 0 1.7-2.7L13.7 3.7a2 2 0 0 0-3.4 0Z' }],
    ['path', { d: 'M12 9v4M12 17v.5' }],
  ],
  install: [
    ['rect', { x: 6, y: 2, width: 12, height: 20, rx: 2 }],
    ['path', { d: 'M12 6v8' }],
    ['path', { d: 'm9 11 3 3 3-3' }],
    ['path', { d: 'M10 18h4' }],
  ],
};

export function svgIcon(
  name: IconName,
  size = 18,
  className = 'icon',
): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  if (className) svg.setAttribute('class', className);

  for (const [tag, attrs] of ICONS[name]) {
    const part = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) {
      part.setAttribute(key, String(value));
    }
    svg.append(part);
  }
  return svg;
}
