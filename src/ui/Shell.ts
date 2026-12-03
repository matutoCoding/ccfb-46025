import type { App, PageId } from './app';
import { h, clear, button } from './dom';
import { renderPreviewPage } from './pages/preview';
import { renderMovementPage } from './pages/movement';
import { renderPartsPage } from './pages/parts';
import { renderDecorationPage } from './pages/decoration';
import { renderMaterialPage } from './pages/material';
import { renderDocsPage } from './pages/docs';

const NAV: Array<{ id: PageId; label: string; icon: string }> = [
  { id: 'movement', label: '机芯型号', icon: '◉' },
  { id: 'parts', label: '零件', icon: '▣' },
  { id: 'decoration', label: '装饰工艺', icon: '≋' },
  { id: 'material', label: '材质灯光', icon: '◈' },
  { id: 'preview', label: '三维预览', icon: '◐' },
  { id: 'docs', label: '工艺文件', icon: '▤' },
];

export class Shell {
  private viewEl!: HTMLElement;
  private toastEl: HTMLElement | null = null;

  constructor(private app: App) {
    app.onToast = (msg) => this.showToast(msg);
  }

  render(): HTMLElement {
    this.viewEl = h('div', { class: 'view' });
    const nav = h('nav', { class: 'nav' },
      ...NAV.map((item) => h('div', {
        class: `nav-item${this.app.state.page === item.id ? ' active' : ''}`,
        'data-page': item.id,
        onclick: () => this.app.goto(item.id),
      },
        h('span', { class: 'icon' }, item.icon),
        h('span', null, item.label),
      )),
    );

    const header = h('header', { class: 'app-header' },
      h('div', { class: 'brand' }, '机芯装饰打磨预览系统'),
      h('div', { class: 'scheme-name' }, this.headerText()),
      h('div', { class: 'header-actions' },
        button('方案库', () => void this.openSchemeLibrary()),
        button('新建方案', () => {
          this.app.newScheme();
          this.showToast('已创建新方案');
        }),
        button('保存', () => void this.app.save().then(() => this.showToast('已保存到 IndexedDB')), 'primary'),
      ),
    );

    const shell = h('div', { class: 'app-shell' },
      header,
      h('div', { class: 'app-body' }, nav, this.viewEl),
    );

    this.app.store.subscribe((s) => {
      // 导航高亮
      nav.querySelectorAll<HTMLElement>('.nav-item').forEach((el) => {
        el.classList.toggle('active', el.dataset.page === s.page);
      });
      (header.querySelector('.scheme-name') as HTMLElement).textContent = this.headerText();
      this.renderPage();
    });

    this.renderPage();
    return shell;
  }

  private headerText(): string {
    const s = this.app.state.scheme;
    return `${s.name} · ${s.movement.caliber} · ${s.movement.parts.length} 零件${this.app.state.dirty ? ' · 未保存' : ''}`;
  }

  private renderPage() {
    clear(this.viewEl);
    const page = this.app.state.page;
    switch (page) {
      case 'movement': renderMovementPage(this.app, this.viewEl); break;
      case 'parts': renderPartsPage(this.app, this.viewEl); break;
      case 'decoration': renderDecorationPage(this.app, this.viewEl); break;
      case 'material': renderMaterialPage(this.app, this.viewEl); break;
      case 'docs': renderDocsPage(this.app, this.viewEl); break;
      case 'preview': renderPreviewPage(this.app, this.viewEl); break;
    }
  }

  private async openSchemeLibrary(): Promise<void> {
    const list = await this.app.listSchemes();
    const rows = list.length === 0
      ? [h('div', { class: 'empty' }, '暂无已保存方案')]
      : list.map((meta) => h('div', { class: 'list-row' },
          h('span', { class: 'name' }, meta.name),
          h('span', { class: 'meta' }, new Date(meta.updatedAt).toLocaleString('zh-CN')),
          h('span', { class: 'actions' },
            button('打开', () => {
              void this.app.loadScheme(meta.id).then((ok) => {
                this.showToast(ok ? '方案已载入' : '载入失败');
                modal.remove();
              });
            }, 'primary'),
            button('删除', () => {
              void this.app.deleteScheme(meta.id).then(() => {
                this.showToast('方案已删除');
                modal.remove();
              });
            }, 'danger'),
          ),
        ));
    const modal = h('div', {
      style: 'position:fixed;inset:0;background:rgba(0,0,0,0.55);display:flex;align-items:center;justify-content:center;z-index:200',
      onclick: (e => { if (e.target === modal) modal.remove(); }) as EventListener,
    },
      h('div', {
        class: 'card',
        style: 'width:min(560px,92vw);max-height:80vh;overflow:auto;margin:0',
      },
        h('h4', null, '方案库 (IndexedDB)'),
        h('div', { class: 'list' }, ...rows),
        h('div', { class: 'toolbar', style: 'margin-top:14px' }, button('关闭', () => modal.remove())),
      ),
    );
    document.body.append(modal);
  }

  private showToast(msg: string) {
    this.toastEl?.remove();
    this.toastEl = h('div', { class: 'toast' }, msg);
    document.body.append(this.toastEl);
    setTimeout(() => {
      this.toastEl?.remove();
      this.toastEl = null;
    }, 2200);
  }
}
