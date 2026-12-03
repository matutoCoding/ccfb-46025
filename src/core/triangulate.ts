import earcut from 'earcut';
import type { Ring } from './contour';

export interface TriMesh {
  /** x,y 平面坐标(零件局部系) */
  positions: Array<[number, number]>;
  /** 三角形索引(指向 positions) */
  indices: number[];
}

/**
 * 带孔多边形三角化(earcut)。
 * 输入: 外轮廓(逆时针) + 0..n 个孔(顺时针)。
 */
export function triangulate(rings: Ring[]): TriMesh {
  const outer = rings.find((r) => !r.isHole);
  if (!outer) throw new Error('triangulate: 缺少外轮廓');
  const holes = rings.filter((r) => r.isHole);

  const flat: number[] = [];
  const holeIndices: number[] = [];
  const pushRing = (pts: Array<[number, number]>) => {
    for (const [x, y] of pts) flat.push(x, y);
  };
  pushRing(outer.points);
  for (const h of holes) {
    holeIndices.push(flat.length / 2);
    pushRing(h.points);
  }
  const tris = earcut(flat, holeIndices, 2);
  const positions: Array<[number, number]> = [];
  for (let i = 0; i < flat.length; i += 2) positions.push([flat[i], flat[i + 1]]);
  return { positions, indices: Array.from(tris) };
}
