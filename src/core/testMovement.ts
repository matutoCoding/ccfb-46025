import type {
  MovementModel,
  PartSpec,
  PartCategory,
  ContourSpec,
  HoleSpec,
  MaterialId,
  PatternKind,
  DecorationSpec,
  PartMotion,
} from './types';
import { defaultDecoration } from './types';

let seq = 0;
const uid = (prefix: string): string => `${prefix}${String(++seq).padStart(2, '0')}`;

function deco(
  pattern: PatternKind,
  overrides: Partial<DecorationSpec> = {},
): DecorationSpec {
  const d = defaultDecoration(pattern);
  return { ...d, ...overrides, pattern: { ...d.pattern, ...(overrides.pattern ?? {}) } };
}

const bridgeDeco = deco('geneva', {
  bevelWidth: 0.14,
  bevelAngle: 42,
  topFinish: 'satin',
  bevelFinish: 'mirror',
  anisotropy: 0.9,
});
const plateDeco = deco('perlage', {
  bevelWidth: 0.1,
  bevelAngle: 40,
  topFinish: 'satin',
  bevelFinish: 'mirror',
  anisotropy: 0.6,
});
const wheelDeco = deco('sunburst', {
  bevelWidth: 0.06,
  bevelAngle: 45,
  topFinish: 'satin',
  bevelFinish: 'mirror',
  anisotropy: 0.95,
  microRelief: 0.008,
});
const mirrorDeco = deco('none', {
  bevelWidth: 0.05,
  bevelAngle: 45,
  topFinish: 'mirror',
  bevelFinish: 'mirror',
  sideFinish: 'mirror',
  anisotropy: 0.2,
  microRelief: 0.002,
});

interface PartOpts {
  name: string;
  category: PartCategory;
  origin: [number, number];
  zLayer: number;
  thickness: number;
  contour: ContourSpec;
  holes?: HoleSpec[];
  material?: MaterialId;
  decoration: DecorationSpec;
  rotation?: number;
  motion?: PartMotion;
}

function part(opts: PartOpts): PartSpec {
  return {
    id: uid('p'),
    name: opts.name,
    category: opts.category,
    origin: opts.origin,
    rotation: opts.rotation ?? 0,
    thickness: opts.thickness,
    zLayer: opts.zLayer,
    contour: opts.contour,
    holes: opts.holes ?? [],
    decoration: opts.decoration,
    materialId: opts.material ?? 'rhodium',
    motion: opts.motion,
  };
}

const hole = (x: number, y: number, radius: number, bevel = true): HoleSpec => ({
  id: uid('h'),
  x,
  y,
  radius,
  bevel,
});

const circle = (radius: number): ContourSpec => ({ kind: 'circle', radius });
const gear = (root: number, tip: number, teeth: number): ContourSpec => ({
  kind: 'gear',
  rootRadius: root,
  tipRadius: tip,
  teeth,
});
const poly = (points: Array<[number, number]>): ContourSpec => ({ kind: 'polygon', points });

const spin = (degPerSec: number): PartMotion => ({ type: 'spin', amplitude: degPerSec });
const oscillate = (amplitude: number, frequency: number): PartMotion => ({
  type: 'oscillate',
  amplitude,
  frequency,
});

/** 蓝钢螺丝 */
function screw(x: number, y: number, zLayer: number): PartSpec {
  return part({
    name: '蓝钢螺丝',
    category: 'screw',
    origin: [x, y],
    zLayer,
    thickness: 0.18,
    contour: circle(0.55),
    material: 'blueSteel',
    decoration: mirrorDeco,
  });
}

/**
 * 测试机芯: 手动上链,30 零件
 * 布局直径 31mm,主夹板 r=15.2
 */
export function createTestMovement(): MovementModel {
  seq = 0;
  const parts: PartSpec[] = [];

  // ---------- 夹板层 (7) ----------
  parts.push(
    part({
      name: '主夹板',
      category: 'plate',
      origin: [0, 0],
      zLayer: 0,
      thickness: 1.2,
      contour: circle(15.2),
      holes: [
        hole(-5.5, -4.5, 0.55),
        hole(0, 0, 0.45),
        hole(4.5, 3.2, 0.35),
        hole(6.5, -2.5, 0.3),
        hole(2.5, -6, 0.28),
        hole(6.8, -8, 0.4),
      ],
      material: 'nickel',
      decoration: plateDeco,
    }),
    part({
      name: '条夹板',
      category: 'bridge',
      origin: [0, 0],
      zLayer: 1.8,
      thickness: 0.55,
      contour: poly([
        [-9.6, -8.6], [-6.2, -9.4], [-2.2, -8.2], [-0.9, -5.6],
        [-1.6, -2.2], [-4.6, -0.5], [-8.4, -1.4], [-10.1, -4.4],
      ]),
      holes: [hole(-5.5, -4.5, 0.6), hole(-8.4, -6.8, 0.34), hole(-2.4, -3.2, 0.34)],
      material: 'rhodium',
      decoration: bridgeDeco,
    }),
    part({
      name: '轮系夹板',
      category: 'bridge',
      origin: [0, 0],
      zLayer: 1.85,
      thickness: 0.55,
      contour: poly([
        [-2.4, -1.8], [1.2, -2.6], [5.2, -3.9], [8.6, -2.2],
        [8.9, 1.6], [6.4, 4.6], [2.6, 5.2], [-1.4, 3.6], [-2.8, 0.8],
      ]),
      holes: [
        hole(0, 0, 0.5),
        hole(4.5, 3.2, 0.4),
        hole(6.5, -2.5, 0.34),
        hole(7.4, 3.4, 0.32),
      ],
      material: 'rhodium',
      decoration: bridgeDeco,
    }),
    part({
      name: '叉夹板',
      category: 'bridge',
      origin: [0, 0],
      zLayer: 1.9,
      thickness: 0.45,
      contour: poly([
        [-1.6, -9.2], [1.4, -9.4], [2.2, -7.4], [1.2, -5.8],
        [-1.2, -5.9], [-2.1, -7.5],
      ]),
      holes: [hole(0, -7.5, 0.28), hole(-1.1, -8.6, 0.3)],
      material: 'rhodium',
      decoration: bridgeDeco,
    }),
    part({
      name: '摆夹板',
      category: 'bridge',
      origin: [0, 0],
      zLayer: 1.95,
      thickness: 0.5,
      contour: poly([
        [3.4, -11.4], [7.2, -11.7], [10.6, -10.2], [10.9, -7.4],
        [8.6, -5.4], [5.6, -5.2], [3.6, -6.6], [2.9, -9.2],
      ]),
      holes: [hole(6.8, -8, 0.42), hole(9.4, -9.6, 0.32), hole(4.4, -6.4, 0.3)],
      material: 'rhodium',
      decoration: bridgeDeco,
    }),
    part({
      name: '柄夹板',
      category: 'bridge',
      origin: [0, 0],
      zLayer: 2.0,
      thickness: 0.4,
      contour: poly([
        [-4.4, -7.4], [-1.2, -7.9], [0.4, -6.6], [-0.4, -4.8],
        [-3.6, -4.4], [-4.9, -5.8],
      ]),
      holes: [hole(-2.2, -6, 0.3)],
      material: 'rhodium',
      decoration: bridgeDeco,
    }),
    part({
      name: '夹板压片',
      category: 'lever',
      origin: [0, 0],
      zLayer: 2.45,
      thickness: 0.2,
      contour: poly([
        [-8.9, 0.2], [-7.6, 0.9], [-4.8, 0.4], [-5.2, -0.5], [-8.4, -0.7],
      ]),
      holes: [hole(-8.2, -0.2, 0.28)],
      material: 'ruthenium',
      decoration: deco('none', { topFinish: 'mirror', bevelFinish: 'mirror', anisotropy: 0.3 }),
    }),
  );

  // ---------- 条盒与上链 (4) ----------
  parts.push(
    part({
      name: '条盒',
      category: 'barrel',
      origin: [-5.5, -4.5],
      zLayer: 1.3,
      thickness: 0.9,
      contour: circle(4.1),
      holes: [hole(0, 0, 0.5)],
      material: 'nickel',
      decoration: deco('perlage', { bevelWidth: 0.08, anisotropy: 0.5 }),
      motion: spin(1.2),
    }),
    part({
      name: '条盒盖',
      category: 'barrel',
      origin: [-5.5, -4.5],
      zLayer: 2.25,
      thickness: 0.18,
      contour: circle(3.9),
      holes: [hole(0, 0, 0.42)],
      material: 'nickel',
      decoration: deco('perlage', { bevelWidth: 0.06, anisotropy: 0.5 }),
    }),
    part({
      name: '大钢钞',
      category: 'gear',
      origin: [-5.5, -4.5],
      zLayer: 2.55,
      thickness: 0.3,
      contour: gear(1.9, 2.2, 22),
      holes: [hole(0, 0, 0.36), hole(1.1, 0, 0.22, false), hole(-1.1, 0, 0.22, false)],
      material: 'rhodium',
      decoration: wheelDeco,
      motion: spin(3.5),
    }),
    part({
      name: '小钢钞',
      category: 'gear',
      origin: [-2.0, -5.8],
      zLayer: 2.6,
      thickness: 0.26,
      contour: gear(1.05, 1.28, 16),
      holes: [hole(0, 0, 0.28)],
      material: 'rhodium',
      decoration: wheelDeco,
      motion: spin(-5.2),
    }),
  );

  // ---------- 轮系 (6) ----------
  const wheel = (
    name: string,
    x: number,
    y: number,
    root: number,
    tip: number,
    teeth: number,
    speed: number,
    zLayer: number,
  ): PartSpec =>
    part({
      name,
      category: 'gear',
      origin: [x, y],
      zLayer,
      thickness: 0.28,
      contour: gear(root, tip, teeth),
      holes: [
        hole(0, 0, 0.26),
        hole(root * 0.62, 0, root * 0.16, false),
        hole(-root * 0.31, root * 0.54, root * 0.16, false),
        hole(-root * 0.31, -root * 0.54, root * 0.16, false),
      ],
      material: 'rhodium',
      decoration: wheelDeco,
      motion: spin(speed),
    });

  const pinion = (name: string, x: number, y: number, r: number, speed: number, zLayer: number): PartSpec =>
    part({
      name,
      category: 'pinion',
      origin: [x, y],
      zLayer,
      thickness: 0.5,
      contour: gear(r, r * 1.22, 10),
      holes: [hole(0, 0, r * 0.28)],
      material: 'rhodium',
      decoration: deco('none', { topFinish: 'mirror', bevelWidth: 0.03, anisotropy: 0.4 }),
      motion: spin(speed),
    });

  parts.push(
    wheel('中心轮片', 0, 0, 2.4, 2.75, 24, 6, 1.35),
    pinion('中心齿轴', 0, 0, 0.55, 6, 1.3),
    wheel('过轮片(三轮)', 4.5, 3.2, 1.65, 1.95, 20, -18, 1.4),
    pinion('三齿轴', 4.5, 3.2, 0.42, -18, 1.35),
    wheel('秒轮片(四轮)', 6.5, -2.5, 1.35, 1.62, 18, 54, 1.42),
    pinion('四齿轴', 6.5, -2.5, 0.36, 54, 1.37),
  );

  // ---------- 擒纵 (5) ----------
  parts.push(
    part({
      name: '擒纵轮片',
      category: 'gear',
      origin: [2.5, -6],
      zLayer: 1.45,
      thickness: 0.22,
      contour: gear(1.05, 1.35, 15),
      holes: [hole(0, 0, 0.22)],
      material: 'rhodium',
      decoration: wheelDeco,
      motion: spin(-162),
    }),
    part({
      name: '擒纵齿轴',
      category: 'pinion',
      origin: [2.5, -6],
      zLayer: 1.4,
      thickness: 0.4,
      contour: gear(0.3, 0.37, 8),
      holes: [hole(0, 0, 0.12)],
      material: 'rhodium',
      decoration: mirrorDeco,
      motion: spin(-162),
    }),
    part({
      name: '擒纵叉',
      category: 'lever',
      origin: [0, -7.5],
      zLayer: 1.6,
      thickness: 0.24,
      contour: poly([
        [-2.6, -8.7], [-1.9, -9.1], [-0.4, -7.9], [0.4, -7.9],
        [1.9, -9.1], [2.6, -8.7], [1.2, -6.9], [0.5, -5.6],
        [-0.5, -5.6], [-1.2, -6.9],
      ]),
      holes: [hole(0, 0, 0.24), hole(0, -6.3, 0.16, false)],
      material: 'rhodium',
      decoration: deco('none', { topFinish: 'mirror', bevelFinish: 'mirror', bevelWidth: 0.05 }),
      motion: oscillate(11, 4),
    }),
    part({
      name: '进瓦(擒纵叉瓦)',
      category: 'lever',
      origin: [-2.1, -8.8],
      zLayer: 1.62,
      thickness: 0.16,
      rotation: 18,
      contour: poly([[-0.28, -0.5], [0.28, -0.5], [0.28, 0.5], [-0.28, 0.5]]),
      material: 'ruby',
      decoration: mirrorDeco,
    }),
    part({
      name: '出瓦(擒纵叉瓦)',
      category: 'lever',
      origin: [2.1, -8.8],
      zLayer: 1.62,
      thickness: 0.16,
      rotation: -18,
      contour: poly([[-0.28, -0.5], [0.28, -0.5], [0.28, 0.5], [-0.28, 0.5]]),
      material: 'ruby',
      decoration: mirrorDeco,
    }),
  );

  // ---------- 摆轮组件 (4) ----------
  parts.push(
    part({
      name: '摆轮',
      category: 'wheel',
      origin: [6.8, -8],
      zLayer: 2.1,
      thickness: 0.3,
      contour: circle(3.3),
      holes: [hole(0, 0, 2.72), hole(0, 3.02, 0.2, false), hole(0, -3.02, 0.2, false)],
      material: 'gold',
      decoration: deco('sunburst', {
        bevelWidth: 0.07,
        topFinish: 'mirror',
        bevelFinish: 'mirror',
        anisotropy: 0.7,
      }),
      motion: oscillate(150, 4),
    }),
    part({
      name: '游丝',
      category: 'spring',
      origin: [6.8, -8],
      zLayer: 2.35,
      thickness: 0.08,
      contour: circle(2.55),
      holes: [hole(0, 0, 2.32)],
      material: 'rhodium',
      decoration: deco('none', { topFinish: 'mirror', bevelWidth: 0.01, anisotropy: 0.2 }),
      motion: oscillate(150, 4),
    }),
    part({
      name: '摆轴',
      category: 'pinion',
      origin: [6.8, -8],
      zLayer: 1.9,
      thickness: 0.9,
      contour: circle(0.26),
      holes: [],
      material: 'rhodium',
      decoration: mirrorDeco,
    }),
    part({
      name: '快慢针',
      category: 'lever',
      origin: [6.8, -8],
      zLayer: 2.5,
      thickness: 0.16,
      contour: poly([
        [-0.5, -0.3], [2.2, -0.5], [3.0, -0.15], [3.0, 0.15],
        [2.2, 0.5], [-0.5, 0.3],
      ]),
      holes: [hole(0, 0, 0.3)],
      material: 'rhodium',
      decoration: deco('none', { topFinish: 'satin', bevelFinish: 'mirror', bevelWidth: 0.04 }),
    }),
  );

  // ---------- 蓝钢螺丝 (4) ----------
  parts.push(
    screw(-8.4, -6.8, 2.5),
    screw(7.4, 3.4, 2.5),
    screw(-1.1, -8.6, 2.5),
    screw(9.4, -9.6, 2.55),
  );

  const now = Date.now();
  return {
    id: 'cal-test-01',
    name: '测试手动上链机芯',
    caliber: 'TM-300',
    description: '30 零件手动上链测试机芯: 鱼鳞纹主夹板 / 日内瓦纹夹板 / 太阳纹轮系 / 蓝钢螺丝',
    diameter: 31,
    parts,
    createdAt: now,
    updatedAt: now,
  };
}
