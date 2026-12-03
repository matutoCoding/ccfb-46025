import type { App } from '../app';
import type { PartCategory, PartSpec } from '../../core/types';
import { h, mount, button, sectionTitle, numberField } from '../dom';

const GROUPS: Array<{ title: string; match: (p: PartSpec) => boolean }> = [
  { title: '夹板组件', match: (p) => p.category === 'plate' || p.category === 'bridge' },
  { title: '轮系/齿轮组件', match: (p) => ['gear', 'wheel', 'pinion', 'barrel'].includes(p.category) },
  { title: '摆轮/擒纵组件', match: (p) => ['spring', 'lever'].includes(p.category) || p.name.includes('摆') || p.name.includes('擒纵') },
  { title: '紧固件/其他', match: (p) => ['screw', 'caseback'].includes(p.category) },
];

const categoryLabel: Record<PartCategory, string> = {
  plate: '主夹板', bridge: '夹板', wheel: '轮', gear: '齿轮',
  screw: '螺丝', spring: '游丝', lever: '杠杆', barrel: '条盒',
  caseback: '底盖', pinion: '齿轴',
};

export function renderMovementPage(app: App, container: HTMLElement): void {
  const model = app.movement;
  const selected = app.state.selectedPartId;

  const counts = GROUPS.map((g) => model.parts.filter(g.match).length);
  const totalTri = model.parts.length;

  const infoCard = h('div', { class: 'card' },
    h('h4', null, '机芯型号'),
    h('div', { class: 'grid-2' },
      field('型号名称', model.name, (v) => app.mutate((d) => { d.movement.name = v; })),
      field('机芯编号(caliber)', model.caliber, (v) => app.mutate((d) => { d.movement.caliber = v; })),
      numberField('直径 mm', model.diameter, 0.5, (v) => app.mutate((d) => { d.movement.diameter = v; })),
      numberField('零件总数', model.parts.length, 1, () => undefined),
    ),
    h('p', { style: 'color:var(--fg-dim);margin:8px 0 0;font-size:12px' }, model.description),
  );

  const groupCards = GROUPS.map((g) => {
    const parts = model.parts.filter(g.match);
    return h('div', { class: 'card' },
      h('h4', null, `${g.title} `, h('span', { class: 'badge' }, String(parts.length))),
      h('div', { class: 'list' },
        ...parts.map((p) => h('div', {
          class: `list-row${p.id === selected ? ' selected' : ''}`,
          onclick: () => {
            app.selectPart(p.id);
            app.goto('parts');
          },
        },
          h('span', { class: 'name' }, p.name),
          h('span', { class: 'badge' }, categoryLabel[p.category]),
          h('span', { class: 'meta' }, `t=${p.thickness}mm`),
          h('span', { class: 'actions' },
            button('编辑', () => {
              app.selectPart(p.id);
              app.goto('parts');
            }, 'ghost'),
          ),
        )),
      ),
    );
  });

  const statsCard = h('div', { class: 'card' },
    h('h4', null, '组件统计'),
    h('table', { class: 'table' },
      h('tbody', null,
        ...GROUPS.map((g, i) => h('tr', null,
          h('td', null, g.title),
          h('td', null, String(counts[i])))),
        h('tr', null, h('td', null, '合计'), h('td', null, String(totalTri))),
      ),
    ),
    sectionTitle('方案操作'),
    h('div', { class: 'toolbar' },
      button('保存到 IndexedDB', () => void app.save().then(() => app.toast('方案已保存')), 'primary'),
      button('另存为副本', () => {
        const name = `${app.state.scheme.name} 副本`;
        app.forkScheme(name);
        app.toast('已另存为新方案');
      }),
    ),
  );

  mount(container, h('div', { class: 'view-scroll' },
    infoCard,
    h('div', { class: 'grid-2' }, ...groupCards.slice(0, 2)),
    h('div', { class: 'grid-2' }, ...groupCards.slice(2)),
    statsCard,
  ));
}

function field(label: string, value: string, onChange: (v: string) => void): HTMLElement {
  return h('label', { class: 'ctrl ctrl-inline' },
    h('span', { class: 'ctrl-label' }, label),
    h('input', {
      value,
      onchange: ((e: Event) => onChange((e.target as HTMLInputElement).value)) as EventListener,
    }),
  );
}
