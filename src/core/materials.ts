import type { MaterialId, MaterialSpec } from './types';

// 颜色均为 linear sRGB 0~1
export const MATERIALS: Record<MaterialId, MaterialSpec> = {
  rhodium: {
    id: 'rhodium',
    label: '镀铑(亮银)',
    baseColor: [0.86, 0.87, 0.9],
    metallic: 1,
    roughness: 0.18,
    iridescence: 0,
  },
  gold: {
    id: 'gold',
    label: '镀金(黄金)',
    baseColor: [1.0, 0.76, 0.34],
    metallic: 1,
    roughness: 0.2,
    iridescence: 0,
  },
  roseGold: {
    id: 'roseGold',
    label: '玫瑰金',
    baseColor: [0.95, 0.62, 0.47],
    metallic: 1,
    roughness: 0.21,
    iridescence: 0,
  },
  blueSteel: {
    id: 'blueSteel',
    label: '蓝钢(热处理)',
    baseColor: [0.32, 0.45, 0.72],
    metallic: 1,
    roughness: 0.12,
    // 薄膜干涉: 钢 290°C 回火蓝
    iridescence: 0.85,
  },
  ruthenium: {
    id: 'ruthenium',
    label: '镀钌(枪灰)',
    baseColor: [0.42, 0.43, 0.47],
    metallic: 1,
    roughness: 0.24,
    iridescence: 0,
  },
  nickel: {
    id: 'nickel',
    label: '镀镍(原色)',
    baseColor: [0.78, 0.79, 0.78],
    metallic: 1,
    roughness: 0.3,
    iridescence: 0,
  },
  ruby: {
    id: 'ruby',
    label: '红宝石(轴承/叉瓦)',
    baseColor: [0.62, 0.05, 0.1],
    // 红宝石为介电体,低金属度 + 菲涅尔反射
    metallic: 0,
    roughness: 0.06,
    iridescence: 0,
  },
};

export const MATERIAL_LIST: MaterialSpec[] = Object.values(MATERIALS);

export function getMaterial(id: MaterialId): MaterialSpec {
  return MATERIALS[id] ?? MATERIALS.rhodium;
}
