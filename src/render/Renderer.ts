import type {
  MovementModel,
  PartSpec,
  DecorationSpec,
  MaterialSpec,
  Scheme,
} from '../core/types';
import { MATERIAL_LIST } from '../core/materials';
import { buildPartGeometry, type PartGeometry, VERTEX_STRIDE } from '../core/geometry';
import {
  mat4Identity,
  mat4LookAt,
  mat4Multiply,
  mat4Perspective,
  mat4RotationZ,
  mat4Translation,
  sphericalEye,
  deg2rad,
  type Vec3,
} from '../core/math';
import { colorTempToRGB } from '../core/config';
import { SHARED_WGSL, FRAGMENT_WGSL, GLASS_FRAGMENT_WGSL } from './shaders';

// ---------- 缓冲尺寸常量(与 WGSL 结构对齐) ----------
const CAMERA_SIZE = 80; // mat4(64) + vec3(12) + f32(4)
const LIGHT_SIZE = 96;
const PART_UNIFORM_SIZE = 48;
const MATERIAL_UNIFORM_SIZE = 32;
const INSTANCE_SIZE = 144; // mat4*2 + vec4
const MAX_PARTS = 128;

interface GpuPart {
  spec: PartSpec;
  geometry: PartGeometry;
  vertexBuffer: GPUBuffer;
  indexBuffer: GPUBuffer;
}

export interface FrameStats {
  fps: number;
  drawCalls: number;
  triangles: number;
}

export class Renderer {
  private device!: GPUDevice;
  private context!: GPUCanvasContext;
  private format!: GPUTextureFormat;
  private pipeline!: GPURenderPipeline;
  private glassPipeline!: GPURenderPipeline;
  private cameraBuf!: GPUBuffer;
  private lightBuf!: GPUBuffer;
  private partBuf!: GPUBuffer;
  private materialBuf!: GPUBuffer;
  private instanceBuf!: GPUBuffer;
  private bindGroup!: GPUBindGroup;
  private glassBindGroup!: GPUBindGroup;
  private glassVB!: GPUBuffer;
  private glassIB!: GPUBuffer;
  private glassIndexCount = 0;
  private depthTex: GPUTexture | null = null;
  private depthW = 0;
  private depthH = 0;

  private parts: GpuPart[] = [];
  private movementId = '';
  private materialIndex = new Map<string, number>();
  private time = 0;
  private lastFrame = 0;
  private rafId = 0;
  private disposed = false;
  private fpsAccum = 0;
  private fpsFrames = 0;
  stats: FrameStats = { fps: 0, drawCalls: 0, triangles: 0 };
  onStats?: (s: FrameStats) => void;

  constructor(private canvas: HTMLCanvasElement) {}

  static isSupported(): boolean {
    return typeof navigator !== 'undefined' && !!navigator.gpu;
  }

  async init(): Promise<void> {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('未找到 WebGPU 适配器');
    this.device = await adapter.requestDevice();
    this.device.lost.then((info) => {
      if (!this.disposed) console.error('GPU device lost:', info.message);
    });

    this.context = this.canvas.getContext('webgpu')!;
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({ device: this.device, format: this.format, alphaMode: 'opaque' });

    this.cameraBuf = this.device.createBuffer({ size: CAMERA_SIZE, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.lightBuf = this.device.createBuffer({ size: LIGHT_SIZE, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.partBuf = this.device.createBuffer({
      size: PART_UNIFORM_SIZE * MAX_PARTS,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.materialBuf = this.device.createBuffer({
      size: MATERIAL_UNIFORM_SIZE * MATERIAL_LIST.length,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.instanceBuf = this.device.createBuffer({
      size: INSTANCE_SIZE * MAX_PARTS,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.uploadMaterials();

    const shader = this.device.createShaderModule({ code: SHARED_WGSL + FRAGMENT_WGSL });
    const glassShader = this.device.createShaderModule({
      code: SHARED_WGSL + FRAGMENT_WGSL + GLASS_FRAGMENT_WGSL,
    });

    const vertexLayout: GPUVertexBufferLayout = {
      arrayStride: VERTEX_STRIDE,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x2' },
        { shaderLocation: 2, offset: 20, format: 'float32x3' },
        { shaderLocation: 3, offset: 32, format: 'float32' },
      ],
    };

    const bindLayout = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
        { binding: 4, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
      ],
    });
    const pipelineLayout = this.device.createPipelineLayout({ bindGroupLayouts: [bindLayout] });

    this.pipeline = await this.device.createRenderPipelineAsync({
      layout: pipelineLayout,
      vertex: { module: shader, entryPoint: 'vs_main', buffers: [vertexLayout] },
      fragment: { module: shader, entryPoint: 'fs_main', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: {
        depthWriteEnabled: true,
        depthCompare: 'less',
        format: 'depth24plus',
      },
    });

    this.glassPipeline = await this.device.createRenderPipelineAsync({
      layout: pipelineLayout,
      vertex: { module: glassShader, entryPoint: 'vs_main', buffers: [vertexLayout] },
      fragment: {
        module: glassShader,
        entryPoint: 'glass_fs',
        targets: [{ format: this.format, blend: {
          color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
        } }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { depthWriteEnabled: false, depthCompare: 'less', format: 'depth24plus' },
    });

    this.bindGroup = this.device.createBindGroup({
      layout: bindLayout,
      entries: [
        { binding: 0, resource: { buffer: this.cameraBuf } },
        { binding: 1, resource: { buffer: this.lightBuf } },
        { binding: 2, resource: { buffer: this.partBuf } },
        { binding: 3, resource: { buffer: this.materialBuf } },
        { binding: 4, resource: { buffer: this.instanceBuf } },
      ],
    });
    this.glassBindGroup = this.bindGroup;
    this.buildGlassGeometry();
  }

  // ---------- 数据上传 ----------

  private uploadMaterials() {
    const data = new Float32Array(MATERIAL_LIST.length * 8);
    MATERIAL_LIST.forEach((m: MaterialSpec, i) => {
      const o = i * 8;
      data[o] = m.baseColor[0]; data[o + 1] = m.baseColor[1]; data[o + 2] = m.baseColor[2];
      data[o + 3] = m.metallic;
      data[o + 4] = m.roughness;
      data[o + 5] = m.iridescence;
    });
    this.device.queue.writeBuffer(this.materialBuf, 0, data);
    this.materialIndex = new Map(MATERIAL_LIST.map((m, i) => [m.id, i]));
  }

  /** 12 个 f32 = 48 字节,与 WGSL PartUniform 严格对齐 */
  private decorationArray(d: DecorationSpec): number[] {
    const p = d.pattern;
    const kind = p.kind === 'none' ? 0 : p.kind === 'geneva' ? 1 : p.kind === 'perlage' ? 2 : 3;
    return [
      0, // materialIndex 在 uploadPartUniforms 回填
      kind,
      d.topFinish === 'mirror' ? 0 : 1,
      d.bevelFinish === 'mirror' ? 0 : 1,
      d.sideFinish === 'mirror' ? 0 : 1,
      d.anisotropy,
      d.microRelief,
      d.bevelWidth,
      // p0..p3,按纹路取用
      kind === 1 ? p.genevaSpacing : kind === 2 ? p.perlageDiameter : p.sunburstDensity,
      kind === 1 ? p.genevaBandWidth : p.perlageSpacing,
      kind === 1 ? deg2rad(p.genevaAngle) : kind === 2 ? deg2rad(p.perlageAngle) : p.sunburstCenterX,
      kind === 3 ? p.sunburstCenterY : 0,
    ];
  }

  /** 重建/增量更新机芯几何(按 part id 缓存,参数微调只重建受影响零件) */
  async buildMovement(model: MovementModel): Promise<void> {
    if (this.movementId === model.id && this.parts.length === model.parts.length) {
      // 增量: 仅替换几何/参数变化的零件
      let changed = false;
      const next: GpuPart[] = [];
      for (const spec of model.parts) {
        const old = this.parts.find((x) => x.spec.id === spec.id);
        if (old && geometryKey(old.spec) === geometryKey(spec)) {
          next.push({ ...old, spec });
        } else {
          changed = true;
          if (old) {
            old.vertexBuffer.destroy();
            old.indexBuffer.destroy();
          }
          next.push(this.createGpuPart(spec));
        }
      }
      if (changed || this.parts.some((x, i) => x.spec !== next[i].spec)) {
        this.parts.forEach((p) => {
          if (!next.includes(p)) {
            p.vertexBuffer.destroy();
            p.indexBuffer.destroy();
          }
        });
      }
      this.parts = next;
    } else {
      this.parts.forEach((p) => {
        p.vertexBuffer.destroy();
        p.indexBuffer.destroy();
      });
      this.parts = model.parts.map((spec) => this.createGpuPart(spec));
      this.movementId = model.id;
    }
    this.uploadPartUniforms(model);
  }

  private createGpuPart(spec: PartSpec): GpuPart {
    const geometry = buildPartGeometry(spec);
    const vertexBuffer = this.device.createBuffer({
      size: geometry.vertexData.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(vertexBuffer, 0, geometry.vertexData);
    const indexBuffer = this.device.createBuffer({
      size: geometry.indexData.byteLength,
      usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(indexBuffer, 0, geometry.indexData);
    return { spec, geometry, vertexBuffer, indexBuffer };
  }

  private uploadPartUniforms(model: MovementModel) {
    const data = new Float32Array(MAX_PARTS * 12);
    model.parts.forEach((part, i) => {
      const arr = this.decorationArray(part.decoration);
      arr[0] = this.materialIndex.get(part.materialId) ?? 0;
      const o = i * 12;
      for (let k = 0; k < 12; k++) data[o + k] = arr[k] ?? 0;
    });
    this.device.queue.writeBuffer(this.partBuf, 0, data);
  }

  // ---------- 玻璃底盖 ----------
  private buildGlassGeometry() {
    // 薄圆盘 r=15.6, 厚度 0.15, 位于机芯上方 z=4.2
    const r = 15.6;
    const seg = 96;
    const z0 = 4.2;
    const verts: number[] = [];
    const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
      verts.push(x, y, z, x, y, nx, ny, nz, 0, 0);
    };
    const top: number[] = [];
    const bot: number[] = [];
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      top.push(verts.length / 10);
      push(x, y, z0 + 0.15, 0, 0, 1);
      bot.push(verts.length / 10);
      push(x, y, z0, 0, 0, -1);
    }
    const topCenter = verts.length / 10;
    push(0, 0, z0 + 0.15, 0, 0, 1);
    const botCenter = verts.length / 10;
    push(0, 0, z0, 0, 0, -1);
    const idx: number[] = [];
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      idx.push(topCenter, top[i], top[j]);
      idx.push(botCenter, bot[j], bot[i]);
    }
    this.glassIndexCount = idx.length;
    this.glassVB = this.device.createBuffer({ size: Float32Array.from(verts).byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(this.glassVB, 0, Float32Array.from(verts));
    this.glassIB = this.device.createBuffer({ size: Uint32Array.from(idx).byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(this.glassIB, 0, Uint32Array.from(idx));
  }

  // ---------- 每帧 ----------

  render(scheme: Scheme, dt: number) {
    if (!this.device || this.parts.length === 0) return;
    this.time += dt;
    const { light, preview } = scheme;

    // 相机(微距: 收窄视场并拉近到 ~18mm,聚焦机芯中心区域)
    const aspect = this.canvas.width / Math.max(this.canvas.height, 1);
    const dist = preview.macro ? 18 : preview.cameraDistance;
    const eye = sphericalEye(preview.cameraAzimuth, preview.cameraElevation, dist);
    const target: Vec3 = preview.macro ? [0, 0, 1.8] : [0, 0, 1.6];
    const view = mat4LookAt(eye, target, [0, 0, 1]);
    const proj = mat4Perspective(deg2rad(preview.macro ? 22 : 42), aspect, 0.1, 200);
    const viewProj = mat4Multiply(proj, view);
    const camData = new Float32Array(20);
    camData.set(viewProj, 0);
    camData.set(eye, 16);
    this.device.queue.writeBuffer(this.cameraBuf, 0, camData);

    // 灯光(自动巡灯)
    let az = light.keyAzimuth;
    if (light.autoOrbit) az += this.time * light.orbitSpeed;
    const keyDir = dirFromAngles(az, light.keyElevation);
    const fillDir = dirFromAngles(az + 130, 25);
    const rimDir = dirFromAngles(az - 120, 60);
    const keyColor = colorTempToRGB(light.colorTemperature);
    const lightData = new Float32Array(24);
    lightData.set(keyDir, 0); lightData[3] = light.keyIntensity;
    lightData.set(fillDir, 4); lightData[7] = light.fillIntensity;
    lightData.set(rimDir, 8); lightData[11] = light.rimIntensity;
    lightData.set(keyColor, 12); lightData[15] = light.ambient;
    lightData[16] = this.time;
    lightData[17] = preview.macro ? 1 : 0;
    this.device.queue.writeBuffer(this.lightBuf, 0, lightData);

    // 实例矩阵(含运动学)
    const instData = new Float32Array(MAX_PARTS * 36);
    this.parts.forEach((gp, i) => {
      const spec = gp.spec;
      const model = this.instanceMatrix(spec, preview.animate);
      const normalMat = normalFromModel(model);
      const o = i * 36;
      instData.set(model, o);
      instData.set(normalMat, o + 16);
      instData[o + 32] = i;
    });
    this.device.queue.writeBuffer(this.instanceBuf, 0, instData);

    const encoder = this.device.createCommandEncoder();
    if (!this.depthTex || this.depthW !== this.canvas.width || this.depthH !== this.canvas.height) {
      this.depthTex?.destroy();
      this.depthW = this.canvas.width;
      this.depthH = this.canvas.height;
      this.depthTex = this.device.createTexture({
        size: [this.canvas.width, this.canvas.height],
        format: 'depth24plus',
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      });
    }
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: this.context.getCurrentTexture().createView(),
        clearValue: { r: 0.045, g: 0.05, b: 0.06, a: 1 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
      depthStencilAttachment: {
        view: this.depthTex.createView(),
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    let drawCalls = 0;
    let triangles = 0;
    this.parts.forEach((gp, i) => {
      pass.setVertexBuffer(0, gp.vertexBuffer);
      pass.setIndexBuffer(gp.indexBuffer, 'uint32');
      pass.drawIndexed(gp.geometry.indexCount, 1, 0, 0, i);
      drawCalls++;
      triangles += gp.geometry.indexCount / 3;
    });
    if (preview.showCaseback) {
      pass.setPipeline(this.glassPipeline);
      pass.setBindGroup(0, this.glassBindGroup);
      pass.setVertexBuffer(0, this.glassVB);
      pass.setIndexBuffer(this.glassIB, 'uint32');
      pass.drawIndexed(this.glassIndexCount, 1, 0, 0, 0);
      drawCalls++;
      triangles += this.glassIndexCount / 3;
    }
    pass.end();
    this.device.queue.submit([encoder.finish()]);

    this.stats.drawCalls = drawCalls;
    this.stats.triangles = Math.round(triangles);
  }

  private instanceMatrix(part: PartSpec, animate: boolean): Float32Array {
    let rot = deg2rad(part.rotation);
    if (animate && part.motion) {
      const m = part.motion;
      if (m.type === 'spin') rot += deg2rad(m.amplitude * this.time);
      else if (m.type === 'oscillate' && m.frequency) {
        rot += deg2rad(m.amplitude * Math.sin(2 * Math.PI * m.frequency * this.time));
      }
    }
    const translate = mat4Translation(part.origin[0], part.origin[1], part.zLayer);
    const rotate = mat4RotationZ(rot);
    return mat4Multiply(translate, rotate);
  }

  start(schemeProvider: () => Scheme) {
    const loop = (now: number) => {
      if (this.disposed) return;
      const dt = this.lastFrame ? Math.min((now - this.lastFrame) / 1000, 0.05) : 0.016;
      this.lastFrame = now;
      this.render(schemeProvider(), dt);
      this.fpsAccum += dt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.5) {
        this.stats.fps = Math.round(this.fpsFrames / this.fpsAccum);
        this.onStats?.(this.stats);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.rafId);
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.parts.forEach((p) => {
      p.vertexBuffer.destroy();
      p.indexBuffer.destroy();
    });
    this.cameraBuf?.destroy();
    this.lightBuf?.destroy();
    this.partBuf?.destroy();
    this.materialBuf?.destroy();
    this.instanceBuf?.destroy();
    this.glassVB?.destroy();
    this.glassIB?.destroy();
    this.depthTex?.destroy();
    this.device?.destroy();
  }
}

function geometryKey(p: PartSpec): string {
  return JSON.stringify({
    c: p.contour,
    h: p.holes,
    t: p.thickness,
    bw: p.decoration.bevelWidth,
    ba: p.decoration.bevelAngle,
  });
}

function dirFromAngles(azimuthDeg: number, elevationDeg: number): [number, number, number] {
  const az = deg2rad(azimuthDeg);
  const el = deg2rad(elevationDeg);
  const ce = Math.cos(el);
  return [ce * Math.sin(az), ce * Math.cos(az), Math.sin(el)];
}

/** 模型为平移+绕Z旋转,法向矩阵取 3x3 部分即可(无缩放) */
function normalFromModel(model: Float32Array): Float32Array {
  const n = mat4Identity();
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) n[c * 4 + r] = model[c * 4 + r];
  }
  return n;
}
