// 极简发布订阅状态容器
type Listener<T> = (state: T) => void;

export class Store<T extends object> {
  private state: T;
  private listeners = new Set<Listener<T>>();

  constructor(initial: T) {
    this.state = initial;
  }

  get(): T {
    return this.state;
  }

  /** 不可变更新,返回新状态并通知 */
  set(partial: Partial<T>): T {
    this.state = { ...this.state, ...partial };
    this.emit();
    return this.state;
  }

  /** 深路径更新(immer 风格的轻量替代) */
  update(mutator: (draft: T) => void): T {
    const draft = structuredClone(this.state);
    mutator(draft);
    this.state = draft;
    this.emit();
    return this.state;
  }

  subscribe(fn: Listener<T>): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    for (const fn of this.listeners) fn(this.state);
  }
}
