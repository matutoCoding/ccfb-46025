import type { PreviewState } from '../core/types';

/**
 * 轨道相机控制: 左键旋转 / 滚轮缩放 / 右键平移(平移改距离基准点暂不需要,
 * 机芯预览只开放旋转与缩放)。直接改写 preview 状态。
 */
export class OrbitControls {
  private dragging = false;
  private lastX = 0;
  private lastY = 0;

  constructor(
    private el: HTMLCanvasElement,
    private getPreview: () => PreviewState,
    private onChange: (patch: Partial<PreviewState>) => void,
  ) {
    el.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private onDown = (e: PointerEvent) => {
    this.dragging = true;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.el.setPointerCapture?.(e.pointerId);
  };

  private onMove = (e: PointerEvent) => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    const p = this.getPreview();
    const azimuth = p.cameraAzimuth + dx * 0.35;
    const elevation = Math.max(5, Math.min(88, p.cameraElevation + dy * 0.3));
    this.onChange({ cameraAzimuth: azimuth, cameraElevation: elevation });
  };

  private onUp = () => {
    this.dragging = false;
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = this.getPreview();
    const factor = Math.exp(e.deltaY * 0.0012);
    const distance = Math.max(12, Math.min(120, p.cameraDistance * factor));
    this.onChange({ cameraDistance: distance });
  };

  dispose() {
    this.el.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    this.el.removeEventListener('wheel', this.onWheel);
  }
}
