import type { App } from '../app';
import { h, mount, button, sectionTitle, selectField } from '../dom';
import {
  exportProcessDoc,
  exportPartJson,
  exportMovementJson,
  downloadText,
} from '../../core/processDoc';

export function renderDocsPage(app: App, container: HTMLElement): void {
  const scheme = app.state.scheme;
  const model = scheme.movement;

  const fullDoc = exportProcessDoc(scheme);
  const preview = h('div', { class: 'doc-preview' }, fullDoc);

  const partOptions = model.parts.map((p) => ({ value: p.id, text: p.name }));
  let selectedId = model.parts[0]?.id ?? '';

  const exportSingle = () => {
    const part = model.parts.find((p) => p.id === selectedId);
    if (!part) return;
    downloadText(`${part.name}-decoration.json`, exportPartJson(part), 'application/json');
    app.toast(`已导出 ${part.name} 工艺参数`);
  };

  mount(container, h('div', { class: 'view-scroll' },
    h('div', { class: 'card' },
      h('h4', null, '装饰工艺文件导出'),
      h('p', { style: 'color:var(--fg-dim);font-size:12px' },
        '工艺文件记录每个零件的纹路类型与全部参数、倒角宽度/角度、分面抛光方式、各向异性强度及孔位,可直接交付产线或归档。'),
      h('div', { class: 'toolbar' },
        button('导出整机工艺文件 (Markdown)', () => {
          downloadText(`${model.caliber}-decoration-process.md`, exportProcessDoc(app.state.scheme));
          app.toast('整机工艺文件已导出');
        }, 'primary'),
        button('导出整机数据 (JSON)', () => {
          downloadText(`${model.caliber}-movement.json`, exportMovementJson(model), 'application/json');
        }),
      ),
      sectionTitle('单零件参数文件'),
      h('div', { class: 'toolbar' },
        selectField('零件', partOptions, selectedId, (v) => { selectedId = v; }),
        button('导出该零件 JSON', exportSingle),
      ),
    ),
    h('div', { class: 'card' },
      h('h4', null, '工艺文件预览'),
      preview,
    ),
  ));
}
