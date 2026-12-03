// ============================================================
// 核心领域模型 —— 机芯 / 零件 / 装饰工艺 / 材质 / 灯光 / 方案
// 所有可持久化数据均为结构化 JSON,可直接存入 IndexedDB
// ============================================================

/** 装饰纹路类型 */
export type PatternKind = 'none' | 'geneva' | 'perlage' | 'sunburst';

/** 抛光工艺(作用面) */
export type FinishKind = 'mirror' | 'satin';

/** 预设材质标识 */
export type MaterialId = 'rhodium' | 'gold' | 'roseGold' | 'blueSteel' | 'ruthenium' | 'nickel' | 'ruby';

/** 零件大类 */
export type PartCategory = 'plate' | 'bridge' | 'wheel' | 'gear' | 'screw' | 'spring' | 'lever' | 'barrel' | 'caseback' | 'pinion';

/** 孔位(宝石孔 / 螺丝孔 / 通孔),单位 mm */
export interface HoleSpec {
  id: string;
  /** 相对零件原点 x */
  x: number;
  /** 相对零件原点 y */
  y: number;
  /** 孔半径 */
  radius: number;
  /** 是否带倒角(宝石孔通常带镜面倒角) */
  bevel: boolean;
}

/**
 * 零件 2D 轮廓。
 * - polygon: 显式多边形顶点(可由外部导入,SVG/JSON)
 * - circle:  圆盘(轮片、螺钉)
 * - gear:    渐开线近似齿形,程序化生成
 */
export type ContourSpec =
  | { kind: 'polygon'; points: Array<[number, number]> }
  | { kind: 'circle'; radius: number }
  | {
      kind: 'gear';
      rootRadius: number;
      tipRadius: number;
      teeth: number;
      /** 齿厚占齿距比例 0~1 */
      toothRatio?: number;
    };

/** 纹路公共参数(各纹路取用不同字段,统一结构便于序列化与 UI 绑定) */
export interface PatternParams {
  kind: PatternKind;
  /** 日内瓦纹: 条带间距 mm */
  genevaSpacing: number;
  /** 日内瓦纹: 条带宽度 mm(<=间距,其余为过渡) */
  genevaBandWidth: number;
  /** 日内瓦纹: 条纹旋转角(度) */
  genevaAngle: number;
  /** 鱼鳞纹: 圆斑直径 mm */
  perlageDiameter: number;
  /** 鱼鳞纹: 圆斑中心间距(行距/列距)mm */
  perlageSpacing: number;
  /** 鱼鳞纹: 圆斑排列旋转角(度) */
  perlageAngle: number;
  /** 太阳纹: 中心 x(相对零件原点) */
  sunburstCenterX: number;
  /** 太阳纹: 中心 y */
  sunburstCenterY: number;
  /** 太阳纹: 放射条纹密度(每弧度条数) */
  sunburstDensity: number;
}

/** 装饰工艺参数(一个零件一份) */
export interface DecorationSpec {
  pattern: PatternParams;
  /** 倒角宽度 mm,0 表示无倒角 */
  bevelWidth: number;
  /** 倒角角度(度),典型 30~45 */
  bevelAngle: number;
  /** 顶面抛光 */
  topFinish: FinishKind;
  /** 倒角面抛光(行业内倒角通常要求镜面) */
  bevelFinish: FinishKind;
  /** 侧壁抛光 */
  sideFinish: FinishKind;
  /** 各向异性强度 0~1(拉丝方向高光收窄程度) */
  anisotropy: number;
  /** 法线微扰幅度(缎面拉丝的微观起伏),mm 级 */
  microRelief: number;
}

/** 材质参数(物理量纲化,供 BRDF 使用) */
export interface MaterialSpec {
  id: MaterialId;
  label: string;
  /** 基础反射率色调 linear rgb 0~1 */
  baseColor: [number, number, number];
  /** 金属度 0~1(机芯件基本为 1) */
  metallic: number;
  /** 基础粗糙度(镜面 0.05 级,缎面 0.3 级) */
  roughness: number;
  /** 蓝钢等热处理色:薄膜干涉强度 0~1 */
  iridescence: number;
}

/** 零件实例 */
export interface PartSpec {
  id: string;
  name: string;
  category: PartCategory;
  /** 机芯坐标下的位置 mm */
  origin: [number, number];
  /** 面内旋转角(度) */
  rotation: number;
  /** 厚度 mm */
  thickness: number;
  /** 所在机芯层级(z,mm),决定叠放 */
  zLayer: number;
  contour: ContourSpec;
  holes: HoleSpec[];
  decoration: DecorationSpec;
  materialId: MaterialId;
  /** 是否参与运动(轮系旋转 / 摆轮摆动) */
  motion?: PartMotion;
}

/** 运动学参数 */
export interface PartMotion {
  type: 'spin' | 'oscillate';
  /** spin: 转速 度/秒(带符号); oscillate: 振幅 度 */
  amplitude: number;
  /** oscillate: 频率 Hz(摆轮典型 4Hz) */
  frequency?: number;
  /** 旋转中心相对零件原点的偏移(默认 0,0) */
  pivotOffset?: [number, number];
}

/** 机芯型号 */
export interface MovementModel {
  id: string;
  name: string;
  caliber: string;
  description: string;
  /** 直径 mm */
  diameter: number;
  parts: PartSpec[];
  createdAt: number;
  updatedAt: number;
}

/** 灯光配置 */
export interface LightConfig {
  /** 主光源方位角(度,绕机芯) */
  keyAzimuth: number;
  /** 主光源仰角(度) */
  keyElevation: number;
  keyIntensity: number;
  fillIntensity: number;
  rimIntensity: number;
  /** 环境光强度 */
  ambient: number;
  /** 光源色温 K(影响色调) */
  colorTemperature: number;
  /** 自动巡灯(转灯看流光) */
  autoOrbit: boolean;
  orbitSpeed: number;
}

/** 预览状态 */
export interface PreviewState {
  /** 是否显示底盖玻璃(透过底盖看机芯) */
  showCaseback: boolean;
  /** 是否播放运动 */
  animate: boolean;
  /** 相机方位角/仰角/距离 */
  cameraAzimuth: number;
  cameraElevation: number;
  cameraDistance: number;
  /** 微距模式(收紧相机、提高各向异性细节) */
  macro: boolean;
}

/** 持久化方案 */
export interface Scheme {
  id: string;
  name: string;
  note: string;
  movement: MovementModel;
  light: LightConfig;
  preview: PreviewState;
  createdAt: number;
  updatedAt: number;
}

/** 默认纹路参数工厂 */
export function defaultPattern(kind: PatternKind = 'none'): PatternParams {
  return {
    kind,
    genevaSpacing: 0.9,
    genevaBandWidth: 0.62,
    genevaAngle: 45,
    perlageDiameter: 0.8,
    perlageSpacing: 0.62,
    perlageAngle: 0,
    sunburstCenterX: 0,
    sunburstCenterY: 0,
    sunburstDensity: 26,
  };
}

/** 默认装饰工艺 */
export function defaultDecoration(kind: PatternKind = 'none'): DecorationSpec {
  return {
    pattern: defaultPattern(kind),
    bevelWidth: 0.12,
    bevelAngle: 40,
    topFinish: 'satin',
    bevelFinish: 'mirror',
    sideFinish: 'satin',
    anisotropy: 0.85,
    microRelief: 0.012,
  };
}
