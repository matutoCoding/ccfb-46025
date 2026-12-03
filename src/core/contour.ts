import type { ContourSpec } from './types';
import { deg2rad } from './math';

export interface Ring {
  /** 环上点,逆时针为外轮廓,顺时针为孔(earcut 约定) */
  points: Array<[number, number]>;
  isHole: boolean;
}

/** 圆弧采样数(保证微距平滑,周长自适应) */
function arcSegments(radius: number, targetEdge = 0.12): number {
  return Math.max(24, Math.ceil((2 * Math.PI * radius) / targetEdge));
}

/** 圆盘轮廓 */
function circleOutline(radius: number): Array<[number, number]> {
  const n = arcSegments(radius);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([Math.cos(a) * radius, Math.sin(a) * radius]);
  }
  return pts;
}

/**
 * 齿形轮廓 —— 梯形齿近似(钟表轮片的齿形风格化)。
 * 每个齿: 齿根 -> 齿侧 -> 齿顶平段 -> 齿侧 -> 齿根弧。
 */
function gearOutline(spec: Extract<ContourSpec, { kind: 'gear' }>): Array<[number, number]> {
  const teeth = spec.teeth;
  const ratio = spec.toothRatio ?? 0.42;
  const pts: Array<[number, number]> = [];
  const pitch = (Math.PI * 2) / teeth;
  // 每个齿采 6 个点,齿根弧再补点保证圆顺
  const rootArc = 4;
  for (let t = 0; t < teeth; t++) {
    const base = t * pitch;
    const toothHalf = (pitch * ratio) / 2;
    const tipHalf = toothHalf * 0.55;
    const tooth: Array<[number, number]> = [
      [base - toothHalf, spec.rootRadius],
      [base - tipHalf, spec.tipRadius],
      [base + tipHalf, spec.tipRadius],
      [base + toothHalf, spec.rootRadius],
    ];
    for (const [a, r] of tooth) pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    // 齿根圆弧过渡
    for (let k = 1; k <= rootArc; k++) {
      const a = base + toothHalf + (pitch - 2 * toothHalf) * (k / rootArc);
      pts.push([Math.cos(a) * spec.rootRadius, Math.sin(a) * spec.rootRadius]);
    }
  }
  return pts;
}

/** 对多边形直边做弧长加密(倒角环需要密集顶点才能圆滑) */
function densify(points: Array<[number, number]>, maxEdge = 0.15): Array<[number, number]> {
  if (points.length <= 1) return points.map((p) => [...p]);
  const out: Array<[number, number]> = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    const n = Math.max(1, Math.ceil(len / maxEdge));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push([a[0] + dx * t, a[1] + dy * t]);
    }
  }
  return out;
}

/** 有向面积: 正=逆时针, 负=顺时针 */
export function signedArea(points: Array<[number, number]>): number {
  let s = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

function forceWinding(points: Array<[number, number]>, ccw: boolean): Array<[number, number]> {
  const isCCW = signedArea(points) > 0;
  if (isCCW === ccw) return points;
  return [...points].reverse();
}

/** 生成外轮廓(统一逆时针、加密) */
export function buildOuterRing(contour: ContourSpec): Array<[number, number]> {
  let raw: Array<[number, number]>;
  switch (contour.kind) {
    case 'circle':
      raw = circleOutline(contour.radius);
      break;
    case 'gear':
      raw = gearOutline(contour);
      break;
    case 'polygon':
      raw = densify(contour.points);
      break;
  }
  return forceWinding(raw, true);
}

/** 孔轮廓(顺时针),按周长加密 */
export function buildHoleRing(cx: number, cy: number, radius: number): Array<[number, number]> {
  const ring = circleOutline(radius).map(([x, y]) => [x + cx, y + cy] as [number, number]);
  return forceWinding(ring, false);
}

/** 旋转 + 平移轮廓到机芯坐标系 */
export function transformRing(
  ring: Array<[number, number]>,
  rotationDeg: number,
  ox: number,
  oy: number,
): Array<[number, number]> {
  const r = deg2rad(rotationDeg);
  const c = Math.cos(r);
  const s = Math.sin(r);
  return ring.map(([x, y]) => [x * c - y * s + ox, x * s + y * c + oy]);
}
