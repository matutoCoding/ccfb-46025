import type { Scheme, MovementModel, LightConfig, PreviewState } from '../core/types';
import { createTestMovement } from '../core/testMovement';
import { DEFAULT_LIGHT, DEFAULT_PREVIEW } from '../core/config';
import { storage, newSchemeId } from '../core/storage';
import { Store } from './store';
import { Renderer } from '../render/Renderer';

export type PageId = 'movement' | 'parts' | 'decoration' | 'material' | 'preview' | 'docs';

export interface AppState {
  scheme: Scheme;
  page: PageId;
  selectedPartId: string | null;
  dirty: boolean;
}

export function createInitialScheme(): Scheme {
  const movement = createTestMovement();
  const now = Date.now();
  return {
    id: newSchemeId(),
    name: 'TM-300 装饰方案',
    note: '初始测试方案',
    movement,
    light: { ...DEFAULT_LIGHT },
    preview: { ...DEFAULT_PREVIEW },
    createdAt: now,
    updatedAt: now,
  };
}

export class App {
  store: Store<AppState>;
  renderer: Renderer | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private rebuildTimer: ReturnType<typeof setTimeout> | null = null;
  onToast?: (msg: string) => void;

  constructor() {
    this.store = new Store<AppState>({
      scheme: createInitialScheme(),
      page: 'preview',
      selectedPartId: null,
      dirty: false,
    });
  }

  get state(): AppState {
    return this.store.get();
  }

  get movement(): MovementModel {
    return this.state.scheme.movement;
  }

  get selectedPart() {
    const { scheme, selectedPartId } = this.state;
    return scheme.movement.parts.find((p) => p.id === selectedPartId) ?? null;
  }

  goto(page: PageId) {
    this.store.set({ page });
  }

  selectPart(id: string | null) {
    this.store.set({ selectedPartId: id });
  }

  /** 通用方案变更入口: 标记 dirty、防抖保存、防抖重建几何 */
  mutate(fn: (draft: Scheme) => void, opts: { rebuild?: boolean; immediateSave?: boolean } = {}) {
    const next = this.store.update((s) => {
      s.scheme.updatedAt = Date.now();
      fn(s.scheme);
      s.dirty = true;
    });
    if (opts.rebuild) this.scheduleRebuild();
    if (opts.immediateSave) this.save();
    else this.scheduleSave();
    return next.scheme;
  }

  updateLight(patch: Partial<LightConfig>) {
    this.mutate((d) => Object.assign(d.light, patch));
  }

  updatePreview(patch: Partial<PreviewState>) {
    this.mutate((d) => Object.assign(d.preview, patch));
  }

  private scheduleSave() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 800);
  }

  private scheduleRebuild() {
    if (this.rebuildTimer) clearTimeout(this.rebuildTimer);
    this.rebuildTimer = setTimeout(() => {
      void this.renderer?.buildMovement(this.state.scheme.movement);
    }, 120);
  }

  /** 几何参数变更后立即重建(用于需要即时反馈的滑杆结束场景) */
  rebuildNow() {
    void this.renderer?.buildMovement(this.state.scheme.movement);
  }

  async save(): Promise<void> {
    const scheme = this.state.scheme;
    await storage.save(scheme);
    await storage.setLastId(scheme.id);
    this.store.set({ dirty: false });
  }

  async listSchemes() {
    return storage.list();
  }

  async loadScheme(id: string): Promise<boolean> {
    const scheme = await storage.load(id);
    if (!scheme) return false;
    this.store.set({
      scheme,
      selectedPartId: scheme.movement.parts[0]?.id ?? null,
      dirty: false,
    });
    await storage.setLastId(id);
    await this.renderer?.buildMovement(scheme.movement);
    return true;
  }

  async deleteScheme(id: string): Promise<void> {
    await storage.remove(id);
  }

  async restoreLast(): Promise<boolean> {
    const id = await storage.getLastId();
    if (!id) return false;
    return this.loadScheme(id);
  }

  newScheme(): Scheme {
    const scheme = createInitialScheme();
    this.store.set({ scheme, selectedPartId: scheme.movement.parts[0]?.id ?? null, dirty: true });
    void this.renderer?.buildMovement(scheme.movement);
    this.scheduleSave();
    return scheme;
  }

  toast(msg: string) {
    this.onToast?.(msg);
  }

  /** 深拷贝当前方案用于"另存为" */
  forkScheme(name: string): Scheme {
    const src = this.state.scheme;
    const scheme: Scheme = structuredClone(src);
    scheme.id = newSchemeId();
    scheme.name = name;
    scheme.createdAt = Date.now();
    scheme.updatedAt = scheme.createdAt;
    this.store.set({ scheme, dirty: true });
    void this.renderer?.buildMovement(scheme.movement);
    this.save();
    return scheme;
  }
}
