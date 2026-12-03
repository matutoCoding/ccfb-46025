import type { App } from '../app';
import type { MaterialId, PartSpec } from '../../core/types';
import { MATERIAL_LIST } from '../../core/materials';
import { h, mount, button, sectionTitle, slider } from '../dom';

// sRGB 近似用于色块展示
function swatch(color: [number, number, number], metallic: number): string {
  const c = color.map((v) => Math.round(Math.pow(v, 1 / 2.2) * 255));
  const gloss = metallic > 0.5
    ? `linear-gradient(135deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0.05) 35%, rgba(0,0,0,0.25) 100%),`
    : '';
  return `${gloss} rgb(${c[0]},${c[1]},${c[2]})`;
}

export function renderMaterialPage(app: App, container: HTMLElement): void {
  const model = app.movement;
  const part = app.selectedPart ?? model.parts[0];

  const setMaterial = (id: MaterialId) => {
    app.mutate((scheme) => {
      const t = scheme.movement.parts.find((x) => x.id === part.id);
      if (t) t.materialId = id;
    });
  };

  const materialCard = h('div', { class: 'card' },
    h('h4', null, `材质切换 — ${part?.name ?? ''}`),
    h('div', { class: 'mat-grid' },
      ...MATERIAL_LIST.map((m) => h('div', {
        class: `mat-chip${part?.materialId === m.id ? ' selected' : ''}`,
        onclick: () => { setMaterial(m.id); renderMaterialPage(app, container); },
      },
        h('div', { class: 'mat-swatch', style: `background:${swatch(m.baseColor, m.metallic)}` }),
        h('div', null, m.label),
        h('div', { style: 'color:var(--fg-dim);font-size:10px;margin-top:2px' },
          m.metallic > 0.5 ? '金属' : '介电体', m.iridescence > 0 ? ' · 薄膜干涉' : ''),
      )),
    ),
    sectionTitle('批量材质'),
    h('div', { class: 'toolbar' },
      ...MATERIAL_LIST.slice(0, 4).map((m) => button(`全部螺丝→${m.label}`, () => {
        app.mutate((scheme) => {
          for (const p of scheme.movement.parts) if (p.category === 'screw') p.materialId = m.id;
        });
        app.toast(`螺丝已统一为 ${m.label}`);
        renderMaterialPage(app, container);
      })),
    ),
  );

  // 材质在整机上的分布统计
  const distribution = new Map<MaterialId, PartSpec[]>();
  for (const p of model.parts) {
    const arr = distribution.get(p.materialId) ?? [];
    arr.push(p);
    distribution.set(p.materialId, arr);
  }
  const statsCard = h('div', { class: 'card' },
    h('h4', null, '整机材质分布'),
    h('table', { class: 'table' },
      h('thead', null, h('tr', null, h('th', null, '材质'), h('th', null, '数量'), h('th', null, '零件'))),
      h('tbody', null,
        ...[...distribution.entries()].map(([id, parts]) => h('tr', null,
          h('td', null, MATERIAL_LIST.find((m) => m.id === id)?.label ?? id),
          h('td', null, String(parts.length)),
          h('td', { style: 'color:var(--fg-dim)' }, parts.map((p) => p.name).join('、').slice(0, 60)),
        )),
      ),
    ),
  );

  // 粗糙度微调(写入所选材质的全局定义,影响所有使用该材质的零件)
  const current = MATERIAL_LIST.find((m) => m.id === part?.materialId) ?? MATERIAL_LIST[0];
  const roughnessCard = h('div', { class: 'card' },
    h('h4', null, `材质物理参数 — ${current.label}(全局)`),
    h('p', { style: 'color:var(--fg-dim);font-size:11px' },
      '材质库参数为全局定义,修改后影响所有使用该材质的零件;零件级镜面/缎面区分在装饰工艺页。'),
    slider({ label: '基础粗糙度', value: current.roughness, min: 0.02, max: 0.6, step: 0.01,
      onInput: (v) => { current.roughness = v; app.mutate(() => undefined); } }),
    slider({ label: '薄膜干涉强度', value: current.iridescence, min: 0, max: 1, step: 0.05,
      onInput: (v) => { current.iridescence = v; app.mutate(() => undefined); } }),
  );

  mount(container, h('div', { class: 'view-scroll' },
    h('div', { class: 'grid-2' }, materialCard, statsCard),
    roughnessCard,
  ));
}
