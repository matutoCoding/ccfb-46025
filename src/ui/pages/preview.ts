import type { App } from '../app';
import { h, mount, slider, toggle, button, sectionTitle, selectField } from '../dom';
import { OrbitControls } from '../OrbitControls';
import { Renderer } from '../../render/Renderer';

export function renderPreviewPage(app: App, container: HTMLElement): void {
  const canvas = h('canvas', { id: 'gpu-canvas' }) as HTMLCanvasElement;
  const fpsPill = h('span', { class: 'pill' }, 'FPS --');
  const drawPill = h('span', { class: 'pill' }, 'draw --');
  const triPill = h('span', { class: 'pill' }, 'tri --');

  const side = h('div', { class: 'side-panel' });

  const layout = h('div', { class: 'preview-layout' },
    h('div', { class: 'viewport-wrap' },
      canvas,
      h('div', { class: 'hud' }, fpsPill, drawPill, triPill),
    ),
    side,
  );
  mount(container, layout);

  const buildSide = () => {
    const { light, preview } = app.state.scheme;
    mount(side, h('div', null,
      sectionTitle('预览控制'),
      toggle('透过底盖玻璃', preview.showCaseback, (v) => app.updatePreview({ showCaseback: v })),
      toggle('运动仿真(摆轮/轮系)', preview.animate, (v) => app.updatePreview({ animate: v })),
      toggle('微距模式', preview.macro, (v) => app.updatePreview({ macro: v })),
      slider({ label: '相机方位', value: preview.cameraAzimuth, min: -180, max: 180, step: 1, unit: '°',
        onInput: (v) => app.updatePreview({ cameraAzimuth: v }) }),
      slider({ label: '相机仰角', value: preview.cameraElevation, min: 5, max: 88, step: 1, unit: '°',
        onInput: (v) => app.updatePreview({ cameraElevation: v }) }),
      slider({ label: '观察距离', value: preview.cameraDistance, min: 14, max: 110, step: 0.5, unit: 'mm',
        onInput: (v) => app.updatePreview({ cameraDistance: v }) }),

      sectionTitle('灯光(转灯看流光)'),
      toggle('自动巡灯', light.autoOrbit, (v) => app.updateLight({ autoOrbit: v })),
      slider({ label: '巡灯速度', value: light.orbitSpeed, min: 2, max: 90, step: 1, unit: '°/s',
        onInput: (v) => app.updateLight({ orbitSpeed: v }) }),
      slider({ label: '主光方位', value: light.keyAzimuth, min: -180, max: 180, step: 1, unit: '°',
        onInput: (v) => app.updateLight({ keyAzimuth: v }) }),
      slider({ label: '主光仰角', value: light.keyElevation, min: 5, max: 89, step: 1, unit: '°',
        onInput: (v) => app.updateLight({ keyElevation: v }) }),
      slider({ label: '主光强度', value: light.keyIntensity, min: 0, max: 8, step: 0.1,
        onInput: (v) => app.updateLight({ keyIntensity: v }) }),
      slider({ label: '补光强度', value: light.fillIntensity, min: 0, max: 3, step: 0.05,
        onInput: (v) => app.updateLight({ fillIntensity: v }) }),
      slider({ label: '轮廓光', value: light.rimIntensity, min: 0, max: 4, step: 0.05,
        onInput: (v) => app.updateLight({ rimIntensity: v }) }),
      slider({ label: '环境光', value: light.ambient, min: 0, max: 1, step: 0.01,
        onInput: (v) => app.updateLight({ ambient: v }) }),
      selectField('色温', [
        { value: '3200', text: '暖光 3200K' },
        { value: '4500', text: '中性 4500K' },
        { value: '5500', text: '日光 5500K' },
        { value: '6500', text: '冷白 6500K' },
      ], String(light.colorTemperature), (v) => app.updateLight({ colorTemperature: Number(v) })),

      sectionTitle('视角预设'),
      h('div', { class: 'toolbar' },
        button('正面俯视', () => app.updatePreview({ cameraAzimuth: 0, cameraElevation: 88 })),
        button('45° 工坊视角', () => app.updatePreview({ cameraAzimuth: 25, cameraElevation: 38 })),
        button('低角度掠射', () => app.updatePreview({ cameraAzimuth: 40, cameraElevation: 12 })),
      ),
    ));
  };
  buildSide();
  const unsub = app.store.subscribe((s) => {
    if (s.page === 'preview') buildSide();
  });

  // 轨道控制
  const controls = new OrbitControls(
    canvas,
    () => app.state.scheme.preview,
    (patch) => app.updatePreview(patch),
  );

  // 画布分辨率自适应(devicePixelRatio 上限 2,保证 1080p 60 帧)
  const resize = () => {
    const rect = canvas.parentElement!.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(2, Math.round(rect.width * dpr));
    canvas.height = Math.max(2, Math.round(rect.height * dpr));
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas.parentElement!);

  if (!Renderer.isSupported()) {
    mount(canvas.parentElement!, h('div', { class: 'no-gpu' },
      '当前浏览器不支持 WebGPU。\n请使用 Chrome/Edge 113+ 并在支持的 GPU 上打开 chrome://gpu 确认已启用。'));
    return;
  }

  const renderer = new Renderer(canvas);
  app.renderer = renderer;
  renderer.onStats = (stats) => {
    fpsPill.textContent = `FPS ${stats.fps}`;
    drawPill.textContent = `draw ${stats.drawCalls}`;
    triPill.textContent = `tri ${stats.triangles}`;
  };

  renderer.init()
    .then(() => renderer.buildMovement(app.state.scheme.movement))
    .then(() => renderer.start(() => app.state.scheme))
    .catch((err) => {
      mount(canvas.parentElement!, h('div', { class: 'no-gpu' }, `WebGPU 初始化失败: ${String(err)}`));
    });

  // 页面切换时销毁本页资源
  const stop = app.store.subscribe((s) => {
    if (s.page !== 'preview') {
      unsub();
      stop();
      controls.dispose();
      ro.disconnect();
      renderer.dispose();
      app.renderer = null;
    }
  });
}
