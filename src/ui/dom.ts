export type Child = Node | string | number | null | undefined | false;

export interface ElementProps {
  class?: string;
  text?: string;
  dataset?: Record<string, string>;
  attrs?: Record<string, string | number | boolean | null | undefined>;
  on?: Record<string, (event: Event) => void>;
  [key: string]: unknown;
}

const BOOLEAN_PROPS = new Set([
  'disabled',
  'hidden',
  'required',
  'checked',
  'readOnly',
  'multiple',
  'open',
]);

const PROPERTY_KEYS = new Set([
  'value',
  'id',
  'type',
  'name',
  'placeholder',
  'href',
  'target',
  'rel',
  'download',
  'accept',
  'autocomplete',
  'spellcheck',
  'autocapitalize',
  'autocorrect',
  'min',
  'max',
  'step',
  'rows',
  'cols',
  'tabIndex',
  'title',
  'lang',
  'dir',
  'alt',
]);

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: ElementProps | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);

  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null) continue;

      if (key === 'class') {
        if (value) element.className = String(value);
        continue;
      }
      if (key === 'text') {
        element.textContent = value === null ? '' : String(value);
        continue;
      }
      if (key === 'dataset') {
        for (const [dataKey, dataValue] of Object.entries(
          value as Record<string, string>,
        )) {
          element.dataset[dataKey] = dataValue;
        }
        continue;
      }
      if (key === 'on') {
        for (const [eventName, handler] of Object.entries(
          value as Record<string, (event: Event) => void>,
        )) {
          element.addEventListener(eventName, handler);
        }
        continue;
      }
      if (key === 'attrs') {
        for (const [attrName, attrValue] of Object.entries(
          value as Record<string, string | number | boolean | null | undefined>,
        )) {
          if (attrValue === null || attrValue === undefined || attrValue === false) {
            continue;
          }
          element.setAttribute(
            attrName,
            attrValue === true ? '' : String(attrValue),
          );
        }
        continue;
      }

      if (BOOLEAN_PROPS.has(key)) {
        (element as unknown as Record<string, unknown>)[key] = Boolean(value);
        continue;
      }
      if (PROPERTY_KEYS.has(key)) {
        (element as unknown as Record<string, unknown>)[key] = value;
        continue;
      }
      if (value === false) continue;
      element.setAttribute(key, value === true ? '' : String(value));
    }
  }

  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (child instanceof Node) {
      element.append(child);
    } else {
      element.append(document.createTextNode(String(child)));
    }
  }

  return element;
}

export function clearNode(node: Element): void {
  node.replaceChildren();
}

export function setText(node: Element, text: string): void {
  node.textContent = text;
}

export function isHTMLElement(value: unknown): value is HTMLElement {
  return value instanceof HTMLElement;
}
