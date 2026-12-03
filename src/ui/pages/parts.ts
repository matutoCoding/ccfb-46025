import type { App } from '../app';
import type { ContourSpec, HoleSpec, PartSpec } from '../../core/types';
import { h, mount, button, sectionTitle, slider, numberField, selectField, toggle } from '../dom';
import { parseContourFile, readFileAsText } from '../../core/importer';

export function renderPartsPage(app: App, container: HTMLElement): void {
  const model = app.movement;
  const part = app.selectedPart ?? model.parts[0];
  if (part && app.state.selectedPartId !== part.id) app.selectPart(part.id);

  const list = h('div', { class: 'list' },
    ...model.parts.map((p) => h('div', {
      class: `list-row${p.id === part?.id ? ' selected' : ''}`,
      onclick: () => { app.selectPart(p.id); renderPartsPage(app, container); },
    },
      h('span', { class: 'name' }, p.name),
      h('span', { class: 'badge' }, p.category),
    )),
  );

  const editor = part ? buildEditor(app, part, container) : h('div', { class: 'empty' }, '请选择零件');

  mount(container, h('div', { class: 'view-scroll grid-2' },
    h('div', { class: 'card' }, h('h4', null, `零件列表 (${model.parts.length})`), list),
    editor,
  ));
}

function buildEditor(app: App, part: PartSpec, container: HTMLElement): HTMLElement {
  const refresh = () => renderPartsPage(app, container);
  const mutatePart = (fn: (p: PartSpec) => void, rebuild = true) => {
    app.mutate((d) => {
      const target = d.movement.parts.find((x) => x.id === part.id);
      if (target) fn(target);
    }, { rebuild });
  };

  const contour = part.contour;
  const contourEditor =
    contour.kind === 'circle'
      ? h('div', null,
          numberField('圆盘半径 mm', contour.radius, 0.1, (v) =>
            mutatePart((p) => { (p.contour as Extract<ContourSpec, { kind: 'circle' }>).radius = v; })))
      : contour.kind === 'gear'
        ? h('div', { class: 'grid-2' },
            numberField('齿根半径', contour.rootRadius, 0.1, (v) =>
              mutatePart((p) => { (p.contour as Extract<ContourSpec, { kind: 'gear' }>).rootRadius = v; })),
            numberField('齿顶半径', contour.tipRadius, 0.1, (v) =>
              mutatePart((p) => { (p.contour as Extract<ContourSpec, { kind: 'gear' }>).tipRadius = v; })),
            numberField('齿数', contour.teeth, 1, (v) =>
              mutatePart((p) => { (p.contour as Extract<ContourSpec, { kind: 'gear' }>).teeth = Math.max(4, Math.round(v)); })),
          )
        : h('div', null,
            h('p', { style: 'color:var(--fg-dim);font-size:12px' },
              `多边形轮廓: ${contour.points.length} 个顶点(可通过下方导入替换)`),
            h('div', { class: 'toolbar' },
              button('导出轮廓 JSON', () => {
                const blob = JSON.stringify({ points: contour.points, holes: part.holes }, null, 2);
                const a = document.createElement('a');
                const url = URL.createObjectURL(new Blob([blob], { type: 'application/json' }));
                a.href = url; a.download = `${part.name}-contour.json`; a.click();
                URL.revokeObjectURL(url);
              }),
            ),
          );

  return h('div', null,
    h('div', { class: 'card' },
      h('h4', null, part.name),
      h('div', { class: 'grid-2' },
        h('label', { class: 'ctrl ctrl-inline' },
          h('span', { class: 'ctrl-label' }, '零件名称'),
          h('input', { value: part.name, onchange: ((e: Event) =>
            mutatePart((p) => { p.name = (e.target as HTMLInputElement).value; }, false)) as EventListener }),
        ),
        selectField('类别', [
          ['plate', '主夹板'], ['bridge', '夹板'], ['wheel', '轮'], ['gear', '齿轮'],
          ['pinion', '齿轴'], ['screw', '螺丝'], ['spring', '游丝'], ['lever', '杠杆'], ['barrel', '条盒'],
        ].map(([value, t]) => ({ value, text: t })), part.category, (v) =>
          mutatePart((p) => { p.category = v as PartSpec['category']; }, false)),
      ),
      sectionTitle('轮廓参数(mm)'),
      contourEditor,

      sectionTitle('厚度与位置'),
      h('div', { class: 'grid-2' },
        numberField('厚度 mm', part.thickness, 0.02, (v) => mutatePart((p) => { p.thickness = v; })),
        numberField('Z 层级', part.zLayer, 0.1, (v) => mutatePart((p) => { p.zLayer = v; })),
        numberField('原点 X', part.origin[0], 0.1, (v) => mutatePart((p) => { p.origin[0] = v; })),
        numberField('原点 Y', part.origin[1], 0.1, (v) => mutatePart((p) => { p.origin[1] = v; })),
      ),
      slider({ label: '面内旋转', value: part.rotation, min: -180, max: 180, step: 1, unit: '°',
        onInput: (v) => mutatePart((p) => { p.rotation = v; }, false) }),
    ),

    h('div', { class: 'card' },
      h('h4', null, `孔位 (${part.holes.length})`),
      h('div', { class: 'list' },
        ...part.holes.map((holeItem, idx) => h('div', { class: 'list-row' },
          h('span', { class: 'name' }, `孔 ${idx + 1}`),
          h('span', { class: 'meta' },
            `x=${holeItem.x.toFixed(2)} y=${holeItem.y.toFixed(2)} r=${holeItem.radius.toFixed(2)}`),
          toggle('倒角', holeItem.bevel, (v) =>
            mutatePart((p) => { p.holes[idx].bevel = v; })),
          h('span', { class: 'actions' },
            button('删除', () => mutatePart((p) => { p.holes.splice(idx, 1); }), 'danger'),
          ),
        )),
      ),
      h('div', { class: 'toolbar' },
        button('新增孔位', () => {
          const newHole: HoleSpec = {
            id: `h-${Date.now().toString(36)}`,
            x: 0, y: 0, radius: 0.3, bevel: true,
          };
          mutatePart((p) => p.holes.push(newHole));
        }, 'primary'),
      ),
      sectionTitle('选中孔编辑'),
      part.holes.length > 0 ? holeEditor(app, part, part.holes[0], refresh) : h('div', { class: 'empty' }, '暂无孔位'),
    ),

    h('div', { class: 'card' },
      h('h4', null, '轮廓导入 (JSON / SVG)'),
      h('p', { style: 'color:var(--fg-dim);font-size:12px' },
        'JSON 格式: { "points": [[x,y]...], "holes": [{"x":0,"y":0,"radius":0.3}] }；SVG 取首个 path/polygon 作外轮廓、circle 作孔,单位 mm。'),
      h('input', {
        type: 'file',
        accept: '.json,.svg',
        onchange: (async (e: Event) => {
          const input = e.target as HTMLInputElement;
          const file = input.files?.[0];
          if (!file) return;
          try {
            const text = await readFileAsText(file);
            const result = parseContourFile(text, file.name);
            mutatePart((p) => {
              p.contour = result.contour;
              if (result.holes.length) p.holes = result.holes;
            });
            app.toast('轮廓导入成功');
            refresh();
          } catch (err) {
            app.toast(`导入失败: ${String(err)}`);
          }
        }) as EventListener,
      }),
    ),
  );
}

function holeEditor(app: App, part: PartSpec, hole: HoleSpec, refresh: () => void): HTMLElement {
  const idx = part.holes.indexOf(hole);
  const edit = (fn: (h: HoleSpec) => void) =>
    app.mutate((d) => {
      const target = d.movement.parts.find((x) => x.id === part.id);
      if (target && target.holes[idx]) fn(target.holes[idx]);
    }, { rebuild: true });
  return h('div', { class: 'grid-2' },
    numberField('X mm', hole.x, 0.1, (v) => edit((h) => { h.x = v; })),
    numberField('Y mm', hole.y, 0.1, (v) => edit((h) => { h.y = v; })),
    numberField('半径 mm', hole.radius, 0.05, (v) => edit((h) => { h.radius = v; })),
    button('完成编辑后刷新', refresh),
  );
}
