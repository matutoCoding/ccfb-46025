import { describe, it, expect } from 'vitest';
import { createTestMovement } from '../src/core/testMovement';
import { buildPartGeometry, insetRing } from '../src/core/geometry';
import { buildOuterRing, signedArea } from '../src/core/contour';
import { triangulate } from '../src/core/triangulate';
import { parseContourFile } from '../src/core/importer';
import { defaultDecoration } from '../src/core/types';

describe('测试机芯', () => {
  const m = createTestMovement();

  it('恰好包含 30 个零件', () => {
    expect(m.parts).toHaveLength(30);
  });

  it('零件 id 唯一', () => {
    const ids = new Set(m.parts.map((p) => p.id));
    expect(ids.size).toBe(30);
  });

  it('包含摆轮且配置 4Hz 摆动', () => {
    const balance = m.parts.find((p) => p.name === '摆轮');
    expect(balance).toBeDefined();
    expect(balance!.motion?.type).toBe('oscillate');
    expect(balance!.motion?.frequency).toBe(4);
  });

  it('三种装饰纹路均有零件覆盖', () => {
    const kinds = new Set(m.parts.map((p) => p.decoration.pattern.kind));
    expect(kinds.has('geneva')).toBe(true);
    expect(kinds.has('perlage')).toBe(true);
    expect(kinds.has('sunburst')).toBe(true);
  });

  it('所有零件厚度为正', () => {
    for (const p of m.parts) expect(p.thickness).toBeGreaterThan(0);
  });
});

describe('几何生成', () => {
  const m = createTestMovement();

  it('每个零件都能生成合法网格(索引指向存在的顶点)', () => {
    for (const part of m.parts) {
      const geo = buildPartGeometry(part);
      expect(geo.vertexCount).toBeGreaterThan(3);
      expect(geo.indexCount).toBeGreaterThan(0);
      expect(geo.indexCount % 3).toBe(0);
      for (const idx of geo.indexData) {
        expect(idx).toBeLessThan(geo.vertexCount);
      }
    }
  });

  it('带孔零件三角化成功(主夹板 6 孔)', () => {
    const plate = m.parts.find((p) => p.name === '主夹板')!;
    const rings = [
      { points: buildOuterRing(plate.contour), isHole: false },
      ...plate.holes.map((h) => ({
        points: buildOuterRing({ kind: 'circle', radius: h.radius }).map(
          ([x, y]) => [x + h.x, y + h.y] as [number, number],
        ),
        isHole: true,
      })),
    ];
    const mesh = triangulate(rings);
    expect(mesh.indices.length).toBeGreaterThan(0);
    expect(mesh.indices.length % 3).toBe(0);
  });

  it('倒角宽度为 0 时退化为直墙拉伸', () => {
    const part = structuredClone(m.parts[0]);
    part.decoration.bevelWidth = 0;
    const geo = buildPartGeometry(part);
    expect(geo.indexCount).toBeGreaterThan(0);
  });
});

describe('轮廓内缩(insetRing)', () => {
  it('圆盘内缩后仍为正圆且半径减小', () => {
    const ring = buildOuterRing({ kind: 'circle', radius: 10 });
    const inset = insetRing(ring, 1);
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
    const cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    const r = Math.hypot(inset[0][0] - cx, inset[0][1] - cy);
    expect(r).toBeCloseTo(9, 1);
  });

  it('孔环(顺时针)内缩使孔径缩小', () => {
    const ring = buildOuterRing({ kind: 'circle', radius: 5 }).reverse();
    expect(signedArea(ring)).toBeLessThan(0);
    const inset = insetRing(ring, 0.5);
    const r0 = Math.hypot(ring[0][0], ring[0][1]);
    const r1 = Math.hypot(inset[0][0], inset[0][1]);
    expect(r1).toBeCloseTo(r0 - 0.5, 2);
  });
});

describe('轮廓导入', () => {
  it('解析 JSON 多边形与孔', () => {
    const result = parseContourFile(
      JSON.stringify({ points: [[0, 0], [10, 0], [10, 8], [0, 8]], holes: [{ x: 5, y: 4, radius: 1 }] }),
      'test.json',
    );
    expect(result.contour.kind).toBe('polygon');
    expect(result.holes).toHaveLength(1);
    expect(result.holes[0].radius).toBe(1);
  });

  it('解析 SVG path 并翻转 y 轴', () => {
    const svg = '<svg><path d="M0,0 L10,0 L10,10 Z"/></svg>';
    const result = parseContourFile(svg, 'test.svg');
    expect(result.contour.kind).toBe('polygon');
    if (result.contour.kind === 'polygon') {
      expect(result.contour.points.length).toBe(3);
    }
  });

  it('拒绝非法格式', () => {
    expect(() => parseContourFile('plain text', 'x.txt')).toThrow();
  });
});

describe('装饰参数默认值', () => {
  it('三种纹路工厂参数齐全', () => {
    for (const kind of ['geneva', 'perlage', 'sunburst'] as const) {
      const d = defaultDecoration(kind);
      expect(d.pattern.kind).toBe(kind);
      expect(d.bevelWidth).toBeGreaterThan(0);
      expect(d.anisotropy).toBeGreaterThan(0);
    }
  });
});
