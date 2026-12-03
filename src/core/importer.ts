import type { ContourSpec, HoleSpec } from './types';

export interface ImportResult {
  contour: ContourSpec;
  holes: HoleSpec[];
}

let holeSeq = 0;

/**
 * 轮廓导入: 支持
 * 1. 结构化 JSON: { points: [[x,y]...], holes?: [{x,y,radius}] }
 * 2. SVG path(直线/折线多边形,path d 中的 M/L/Z 命令)
 * 单位约定 mm,坐标系 y 向上(SVG y 向下,导入时翻转)
 */
export function parseContourFile(text: string, filename: string): ImportResult {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return parseJson(trimmed);
  if (trimmed.startsWith('<') || filename.toLowerCase().endsWith('.svg')) return parseSvg(trimmed);
  throw new Error('不支持的文件格式,请使用 JSON 或 SVG');
}

function parseJson(text: string): ImportResult {
  const data = JSON.parse(text) as {
    points?: Array<[number, number]>;
    radius?: number;
    holes?: Array<{ x: number; y: number; radius: number; bevel?: boolean }>;
  };
  let contour: ContourSpec;
  if (typeof data.radius === 'number') {
    contour = { kind: 'circle', radius: data.radius };
  } else if (Array.isArray(data.points) && data.points.length >= 3) {
    contour = { kind: 'polygon', points: data.points };
  } else {
    throw new Error('JSON 需包含 points(>=3 点)或 radius 字段');
  }
  const holes: HoleSpec[] = (data.holes ?? []).map((h) => ({
    id: `imp-h${++holeSeq}`,
    x: h.x,
    y: h.y,
    radius: h.radius,
    bevel: h.bevel ?? true,
  }));
  return { contour, holes };
}

/** 极简 SVG 解析: 提取第一个 path/polygon 的外轮廓 + 圆为孔 */
function parseSvg(svg: string): ImportResult {
  const points: Array<[number, number]> = [];

  const pathMatch = svg.match(/<path[^>]*\sd="([^"]+)"/i);
  const polyMatch = svg.match(/<polygon[^>]*\spoints="([^"]+)"/i);
  if (pathMatch) {
    const nums = pathMatch[1].match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [];
    const coords = nums.map(Number);
    for (let i = 0; i + 1 < coords.length; i += 2) {
      points.push([coords[i], -coords[i + 1]]);
    }
  } else if (polyMatch) {
    const nums = polyMatch[1].match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [];
    const coords = nums.map(Number);
    for (let i = 0; i + 1 < coords.length; i += 2) {
      points.push([coords[i], -coords[i + 1]]);
    }
  }
  if (points.length < 3) throw new Error('SVG 中未找到有效多边形(path 或 polygon)');

  // 归一化: 平移到质心为原点
  let cx = 0, cy = 0;
  for (const [x, y] of points) { cx += x; cy += y; }
  cx /= points.length; cy /= points.length;
  const normalized = points.map(([x, y]) => [x - cx, y - cy] as [number, number]);

  const holes: HoleSpec[] = [];
  const circleRe = /<circle[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = circleRe.exec(svg)) !== null) {
    const tag = m[0];
    const cxAttr = tag.match(/cx="(-?\d*\.?\d+)"/);
    const cyAttr = tag.match(/cy="(-?\d*\.?\d+)"/);
    const rAttr = tag.match(/r="(-?\d*\.?\d+)"/);
    if (cxAttr && cyAttr && rAttr) {
      holes.push({
        id: `imp-h${++holeSeq}`,
        x: Number(cxAttr[1]) - cx,
        y: -(Number(cyAttr[1])) - cy,
        radius: Number(rAttr[1]),
        bevel: true,
      });
    }
  }
  return { contour: { kind: 'polygon', points: normalized }, holes };
}

/** 读取文件为文本 */
export function readFileAsText(file: File): Promise<string> {
  return file.text();
}
