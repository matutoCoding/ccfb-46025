// 极简 hyperscript,避免引入框架
export type Child = Node | string | number | false | null | undefined;

type AttrValue = string | number | boolean | EventListener | null | undefined | Record<string, string>;
type Attrs = Record<string, AttrValue>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Attrs | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') {
        el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      } else if (k === 'class') {
        el.className = String(v);
      } else if (k === 'dataset') {
        Object.assign(el.dataset, v);
      } else {
        el.setAttribute(k, String(v));
      }
    }
  }
  for (const c of children) {
    if (c === false || c == null) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el: HTMLElement): void {
  el.replaceChildren();
}

export function mount(el: HTMLElement, node: Node): void {
  el.replaceChildren(node);
}

/** 数字滑杆 + 数值显示,支持步进 */
export function slider(opts: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onInput: (v: number) => void;
}): HTMLElement {
  const valueText = h('span', { class: 'ctrl-value' }, `${trim(opts.value)}${opts.unit ?? ''}`);
  const input = h('input', {
    type: 'range',
    min: opts.min,
    max: opts.max,
    step: opts.step ?? 0.01,
    value: opts.value,
    oninput: ((e: Event) => {
      const v = Number((e.target as HTMLInputElement).value);
      valueText.textContent = `${trim(v)}${opts.unit ?? ''}`;
      opts.onInput(v);
    }) as EventListener,
  }) as HTMLInputElement;
  return h('label', { class: 'ctrl' },
    h('span', { class: 'ctrl-label' }, opts.label),
    valueText,
    input,
  );
}

function trim(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

export function numberField(label: string, value: number, step: number, onInput: (v: number) => void): HTMLElement {
  return h('label', { class: 'ctrl ctrl-inline' },
    h('span', { class: 'ctrl-label' }, label),
    h('input', {
      type: 'number',
      value,
      step,
      oninput: ((e: Event) => onInput(Number((e.target as HTMLInputElement).value))) as EventListener,
    }),
  );
}

export function selectField(
  label: string,
  options: Array<{ value: string; text: string }>,
  value: string,
  onChange: (v: string) => void,
): HTMLElement {
  return h('label', { class: 'ctrl ctrl-inline' },
    h('span', { class: 'ctrl-label' }, label),
    h(
      'select',
      { onchange: ((e: Event) => onChange((e.target as HTMLSelectElement).value)) as EventListener },
      ...options.map((o) =>
        h('option', { value: o.value, selected: o.value === value ? true : null }, o.text),
      ),
    ),
  );
}

export function toggle(label: string, checked: boolean, onChange: (v: boolean) => void): HTMLElement {
  return h('label', { class: 'ctrl ctrl-toggle' },
    h('span', { class: 'ctrl-label' }, label),
    h('input', {
      type: 'checkbox',
      checked: checked || null,
      onchange: ((e: Event) => onChange((e.target as HTMLInputElement).checked)) as EventListener,
    }),
  );
}

export function button(label: string, onClick: () => void, kind: 'primary' | 'ghost' | 'danger' = 'ghost'): HTMLElement {
  return h('button', { class: `btn btn-${kind}`, onclick: onClick as EventListener }, label);
}

export function sectionTitle(text: string): HTMLElement {
  return h('h3', { class: 'section-title' }, text);
}
