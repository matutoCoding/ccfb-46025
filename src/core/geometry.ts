import type { PartSpec } from './types';
import { buildOuterRing, buildHoleRing, signedArea } from './contour';
import { triangulate } from './triangulate';
import type { Ring } from './contour';

// 顶点交错布局(40 字节):
// pos f32x3 | localXY f32x2 | normal f32x3 | faceKind u32 | pad u32
export const VERTEX_STRIDE = 40;
export const FACE_TOP = 0;
export const FACE_BEVEL = 1;
export const FACE_SIDE = 2;
export const FACE_BOTTOM = 3;

export interface PartGeometry {
  vertexData: Float32Array;
  indexData: Uint32Array;
  indexCount: number;
  vertexCount: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

type V2 = [number, number];

function sub(a: V2, b: V2): V2 { return [a[0] - b[0], a[1] - b[1]]; }
function scale(a: V2, s: number): V2 { return [a[0] * s, a[1] * s]; }
function norm(a: V2): number { return Math.hypot(a[0], a[1]); }
function normalize(a: V2): V2 {
  const l = norm(a) || 1;
  return [a[0] / l, a[1] / l];
}

function centroid(points: V2[]): V2 {
  let x = 0, y = 0;
  for (const p of points) { x += p[0]; y += p[1]; }
  return [x / points.length, y / points.length];
}

/** 判定是否近似正圆(圆孔与圆盘走缩放分支,质量最高) */
function isCircular(points: V2[]): boolean {
  const c = centroid(points);
  const r0 = norm(sub(points[0], c));
  if (r0 < 1e-6) return false;
  for (const p of points) {
    const r = norm(sub(p, c));
    if (Math.abs(r - r0) / r0 > 1e-3) return false;
  }
  return true;
}

/**
 * 环内缩 d(mm)。
 * 统一规则: 每个顶点沿"远离环自身内部"的外法线反向移动 d。
 * 外轮廓(CCW)内缩、孔(CW)缩孔,行为一致。
 */
export function insetRing(points: V2[], d: number): V2[] {
  if (d <= 1e-6) return points.map((p) => [...p] as V2);
  const n = points.length;

  if (isCircular(points)) {
    const c = centroid(points);
    const r0 = norm(sub(points[0], c));
    const r1 = Math.max(r0 - d, r0 * 0.05);
    const k = r1 / r0;
    return points.map((p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k] as V2);
  }

  const ccw = signedArea(points) > 0;
  const out: V2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const cur = points[i];
    const next = points[(i + 1) % n];
    const e1 = normalize(sub(cur, prev));
    const e2 = normalize(sub(next, cur));
    // 左法线(CCW 时朝外)
    const l1: V2 = [-e1[1], e1[0]];
    const l2: V2 = [-e2[1], e2[0]];
    let nOut = normalize([l1[0] + l2[0], l1[1] + l2[1]]);
    if (!ccw) nOut = scale(nOut, -1);
    // 斜接长度修正,锐角处钳制防止尖刺
    const ref: V2 = ccw ? l1 : scale(l1, -1);
    const miterDot = Math.abs(nOut[0] * ref[0] + nOut[1] * ref[1]);
    const miter = miterDot > 0.25 ? 1 / miterDot : 4;
    const move = Math.min(miter, 4) * d;
    out.push([cur[0] - nOut[0] * move, cur[1] - nOut[1] * move]);
  }
  return out;
}

class GeoBuilder {
  private verts: number[] = [];
  private indices: number[] = [];
  private normals: number[][] = [];
  private vCount = 0;
  bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

  addVertex(x: number, y: number, z: number, face: number): number {
    const idx = this.vCount++;
    // pos(3) localXY(2) normal(3, 占位稍后算) face(1) pad(1)
    this.verts.push(x, y, z, x, y, 0, 0, 1, face, 0);
    this.normals.push([0, 0, 0]);
    if (x < this.bounds.minX) this.bounds.minX = x;
    if (y < this.bounds.minY) this.bounds.minY = y;
    if (x > this.bounds.maxX) this.bounds.maxX = x;
    if (y > this.bounds.maxY) this.bounds.maxY = y;
    return idx;
  }

  addTri(a: number, b: number, c: number) {
    const base = a * 10;
    const pa: [number, number, number] = [this.verts[base], this.verts[base + 1], this.verts[base + 2]];
    const pb: [number, number, number] = [this.verts[b * 10], this.verts[b * 10 + 1], this.verts[b * 10 + 2]];
    const pc: [number, number, number] = [this.verts[c * 10], this.verts[c * 10 + 1], this.verts[c * 10 + 2]];
    const ux = pb[0] - pa[0], uy = pb[1] - pa[1], uz = pb[2] - pa[2];
    const vx = pc[0] - pa[0], vy = pc[1] - pa[1], vz = pc[2] - pa[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const vi of [a, b, c]) {
      const nrm = this.normals[vi];
      nrm[0] += nx; nrm[1] += ny; nrm[2] += nz;
    }
    this.indices.push(a, b, c);
  }

  /** 环带 quad: 环 A(zA) -> 环 B(zB),顶点逐环对应 */
  addBand(ringA: V2[], zA: number, faceA: number, ringB: V2[], zB: number, faceB: number, faceOverride?: number) {
    const n = ringA.length;
    const idsA: number[] = [];
    const idsB: number[] = [];
    for (let i = 0; i < n; i++) {
      idsA.push(this.addVertex(ringA[i][0], ringA[i][1], zA, faceOverride ?? faceA));
      idsB.push(this.addVertex(ringB[i][0], ringB[i][1], zB, faceOverride ?? faceB));
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.addTri(idsA[i], idsB[i], idsB[j]);
      this.addTri(idsA[i], idsB[j], idsA[j]);
    }
  }

  /** 平面盖(三角化网格),flip 时翻转缠绕用于底盖 */
  addCap(rings: Ring[], z: number, face: number, flip: boolean) {
    const mesh = triangulate(rings);
    const ids = mesh.positions.map(([x, y]) => this.addVertex(x, y, z, face));
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const [a, b, c] = mesh.indices.slice(t, t + 3);
      if (flip) this.addTri(ids[a], ids[c], ids[b]);
      else this.addTri(ids[a], ids[b], ids[c]);
    }
  }

  build(): PartGeometry {
    // 写回平滑法线
    for (let i = 0; i < this.vCount; i++) {
      const n = this.normals[i];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      const base = i * 10;
      this.verts[base + 5] = n[0] / l;
      this.verts[base + 6] = n[1] / l;
      this.verts[base + 7] = n[2] / l;
    }
    return {
      vertexData: Float32Array.from(this.verts),
      indexData: Uint32Array.from(this.indices),
      indexCount: this.indices.length,
      vertexCount: this.vCount,
      bounds: this.bounds,
    };
  }
}

/**
 * 零件几何: 轮廓拉伸 + 顶底双面斜切倒角。
 * 截面(外轮廓): z=0 内缩(底盖) -> hb 全尺寸(墙) -> T-hb 全尺寸 -> T 内缩(顶盖)
 * 孔位镜像处理。
 */
export function buildPartGeometry(part: PartSpec): PartGeometry {
  const T = Math.max(part.thickness, 0.02);
  const w = Math.min(part.decoration.bevelWidth, T * 0.45);
  const angleRad = (part.decoration.bevelAngle * Math.PI) / 180;
  const hb = w > 0 ? Math.min(w * Math.tan(angleRad), T * 0.45) : 0;

  const outerFull = buildOuterRing(part.contour);
  const holesFull = part.holes.map((h) => buildHoleRing(h.x, h.y, h.radius));
  const outerInset = insetRing(outerFull, w);
  const holesInset = holesFull.map((r) => insetRing(r, w));

  const capRings: Ring[] = [
    { points: outerInset, isHole: false },
    ...holesInset.map((points) => ({ points, isHole: true })),
  ];
  const allFull = [outerFull, ...holesFull];
  const allInset = [outerInset, ...holesInset];

  const b = new GeoBuilder();

  // 底盖(z=0,内缩)与顶盖(z=T,内缩)
  b.addCap(capRings, 0, FACE_BOTTOM, true);
  b.addCap(capRings, T, FACE_TOP, false);

  for (let k = 0; k < allFull.length; k++) {
    const full = allFull[k];
    const inset = allInset[k];
    if (w > 1e-5 && hb > 1e-5) {
      // 底倒角: 内缩 z=0 -> 全尺寸 z=hb
      b.addBand(inset, 0, FACE_BOTTOM, full, hb, FACE_BEVEL, FACE_BEVEL);
      // 直墙: z=hb -> z=T-hb
      b.addBand(full, hb, FACE_SIDE, full, T - hb, FACE_SIDE);
      // 顶角倒角: 全尺寸 z=T-hb -> 内缩 z=T
      b.addBand(full, T - hb, FACE_BEVEL, inset, T, FACE_TOP, FACE_BEVEL);
    } else {
      b.addBand(full, 0, FACE_SIDE, full, T, FACE_SIDE);
    }
  }

  return b.build();
}
