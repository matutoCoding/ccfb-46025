import type { App } from '../app';
import type { DecorationSpec, PatternKind, PartSpec } from '../../core/types';
import { h, mount, button, sectionTitle, slider, selectField } from '../dom';

const PATTERNS: Array<{ value: PatternKind; text: string }> = [
  { value: 'none', text: '无纹路(光面)' },
  { value: 'geneva', text: '日内瓦波纹' },
  { value: 'perlage', text: '鱼鳞纹(珍珠纹)' },
  { value: 'sunburst', text: '太阳纹(放射纹)' },
];

const FINISH = [
  { value: 'mirror', text: '镜面抛光' },
  { value: 'satin', text: '缎面拉丝' },
];

export function renderDecorationPage(app: App, container: HTMLElement): void {
  const model = app.movement;
  const part = app.selectedPart ?? model.parts.find((p) => p.decoration.pattern.kind !== 'none') ?? model.parts[0];

  const list = h('div', { class: 'list' },
    ...model.parts.map((p) => h('div', {
      class: `list-row${p.id === part?.id ? ' selected' : ''}`,
      onclick: () => { app.selectPart(p.id); renderDecorationPage(app, container); },
    },
      h('span', { class: 'name' }, p.name),
      h('span', { class: 'badge pattern' }, PATTERNS.find((x) => x.value === p.decoration.pattern.kind)?.text ?? '-'),
    )),
  );

  mount(container, h('div', { class: 'view-scroll grid-2' },
    h('div', { class: 'card' }, h('h4', null, '零件列表'), list),
    part ? buildDecorationEditor(app, part) : h('div', { class: 'empty' }, '请选择零件'),
  ));
}

function buildDecorationEditor(app: App, part: PartSpec): HTMLElement {
  const d = part.decoration;
  const edit = (fn: (dec: DecorationSpec) => void, rebuild = false) => {
    app.mutate((scheme) => {
      const target = scheme.movement.parts.find((x) => x.id === part.id);
      if (target) fn(target.decoration);
    }, { rebuild });
  };
  const editPattern = (fn: (dec: DecorationSpec) => void) => edit(fn, false);

  const kind = d.pattern.kind;
  const patternParams =
    kind === 'geneva'
      ? h('div', null,
          slider({ label: '条带间距', value: d.pattern.genevaSpacing, min: 0.2, max: 2.5, step: 0.01, unit: 'mm',
            onInput: (v) => editPattern((dec) => { dec.pattern.genevaSpacing = v; }) }),
          slider({ label: '条带宽度', value: d.pattern.genevaBandWidth, min: 0.1, max: 0.98, step: 0.01,
            onInput: (v) => editPattern((dec) => { dec.pattern.genevaBandWidth = v; }) }),
          slider({ label: '条纹角度', value: d.pattern.genevaAngle, min: -90, max: 90, step: 1, unit: '°',
            onInput: (v) => editPattern((dec) => { dec.pattern.genevaAngle = v; }) }),
        )
      : kind === 'perlage'
        ? h('div', null,
            slider({ label: '圆斑直径', value: d.pattern.perlageDiameter, min: 0.2, max: 2, step: 0.01, unit: 'mm',
              onInput: (v) => editPattern((dec) => { dec.pattern.perlageDiameter = v; }) }),
            slider({ label: '圆斑间距', value: d.pattern.perlageSpacing, min: 0.15, max: 1.8, step: 0.01, unit: 'mm',
              onInput: (v) => editPattern((dec) => { dec.pattern.perlageSpacing = v; }) }),
            slider({ label: '排列角度', value: d.pattern.perlageAngle, min: -90, max: 90, step: 1, unit: '°',
              onInput: (v) => editPattern((dec) => { dec.pattern.perlageAngle = v; }) }),
          )
        : kind === 'sunburst'
          ? h('div', null,
              slider({ label: '放射中心 X', value: d.pattern.sunburstCenterX, min: -8, max: 8, step: 0.1, unit: 'mm',
                onInput: (v) => editPattern((dec) => { dec.pattern.sunburstCenterX = v; }) }),
              slider({ label: '放射中心 Y', value: d.pattern.sunburstCenterY, min: -8, max: 8, step: 0.1, unit: 'mm',
                onInput: (v) => editPattern((dec) => { dec.pattern.sunburstCenterY = v; }) }),
              slider({ label: '条纹密度', value: d.pattern.sunburstDensity, min: 6, max: 80, step: 1,
                onInput: (v) => editPattern((dec) => { dec.pattern.sunburstDensity = v; }) }),
            )
          : h('div', { class: 'empty' }, '光面无纹路,可直接调整抛光方式与各向异性');

  return h('div', null,
    h('div', { class: 'card' },
      h('h4', null, `装饰工艺 — ${part.name}`),
      sectionTitle('纹路类型(程序化生成,无限分辨率)'),
      selectField('纹路', PATTERNS, kind, (v) =>
        editPattern((dec) => { dec.pattern.kind = v as PatternKind; })),
      patternParams,
      sectionTitle('微观与各向异性'),
      slider({ label: '各向异性强度', value: d.anisotropy, min: 0, max: 0.97, step: 0.01,
        onInput: (v) => editPattern((dec) => { dec.anisotropy = v; }) }),
      slider({ label: '微观起伏幅度', value: d.microRelief, min: 0, max: 0.05, step: 0.001, unit: 'mm',
        onInput: (v) => editPattern((dec) => { dec.microRelief = v; }) }),
    ),

    h('div', { class: 'card' },
      h('h4', null, '倒角( anglage )与抛光'),
      slider({ label: '倒角宽度', value: d.bevelWidth, min: 0, max: 0.5, step: 0.005, unit: 'mm',
        onInput: (v) => edit((dec) => { dec.bevelWidth = v; }, true) }),
      slider({ label: '倒角角度', value: d.bevelAngle, min: 15, max: 60, step: 1, unit: '°',
        onInput: (v) => edit((dec) => { dec.bevelAngle = v; }, true) }),
      sectionTitle('分面抛光工艺'),
      selectField('顶面', FINISH, d.topFinish, (v) =>
        editPattern((dec) => { dec.topFinish = v as DecorationSpec['topFinish']; })),
      selectField('倒角面', FINISH, d.bevelFinish, (v) =>
        editPattern((dec) => { dec.bevelFinish = v as DecorationSpec['bevelFinish']; })),
      selectField('侧壁', FINISH, d.sideFinish, (v) =>
        editPattern((dec) => { dec.sideFinish = v as DecorationSpec['sideFinish']; })),
      h('p', { style: 'color:var(--fg-dim);font-size:11px;margin-top:6px' },
        '提示: 倒角宽度/角度会重建几何(约 0.1s 防抖);纹路参数仅改 shader uniform,实时无卡顿。'),
    ),

    h('div', { class: 'card' },
      h('h4', null, '批量应用'),
      h('p', { style: 'color:var(--fg-dim);font-size:12px' }, '把当前零件的整套装饰参数复制给同类别零件:'),
      h('div', { class: 'toolbar' },
        button('应用到所有夹板', () => {
          applyToCategory(app, part, ['plate', 'bridge']);
        }, 'primary'),
        button('应用到所有轮/齿', () => {
          applyToCategory(app, part, ['gear', 'wheel', 'pinion']);
        }),
        button('应用到全部零件', () => {
          applyToCategory(app, part, app.movement.parts.map((p) => p.category));
        }),
      ),
    ),
  );
}

function applyToCategory(app: App, source: PartSpec, categories: PartSpec['category'][]): void {
  app.mutate((scheme) => {
    const snapshot = structuredClone(source.decoration);
    for (const p of scheme.movement.parts) {
      if (categories.includes(p.category) && p.id !== source.id) {
        p.decoration = structuredClone(snapshot);
      }
    }
  }, { rebuild: true });
  app.toast('装饰参数已批量应用');
}
