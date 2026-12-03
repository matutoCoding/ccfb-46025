import type { MovementModel, PartSpec, Scheme } from './types';
import { getMaterial } from './materials';

const finishLabel = (f: 'mirror' | 'satin'): string => (f === 'mirror' ? '镜面抛光' : '缎面拉丝');

const patternName: Record<string, string> = {
  none: '无纹路(光面)',
  geneva: '日内瓦波纹',
  perlage: '鱼鳞纹(珍珠纹)',
  sunburst: '太阳纹(放射纹)',
};

function partSection(part: PartSpec): string {
  const d = part.decoration;
  const p = d.pattern;
  const mat = getMaterial(part.materialId);
  const lines: string[] = [];
  lines.push(`## 零件: ${part.name} (${part.id})`);
  lines.push('');
  lines.push(`- 类别: ${part.category}`);
  lines.push(`- 材质: ${mat.label}`);
  lines.push(`- 厚度: ${part.thickness.toFixed(2)} mm`);
  lines.push(`- 位置: (${part.origin[0].toFixed(2)}, ${part.origin[1].toFixed(2)}), 面内旋转 ${part.rotation}°`);
  lines.push('');
  lines.push('### 装饰工艺');
  lines.push(`- 纹路: ${patternName[p.kind]}`);
  if (p.kind === 'geneva') {
    lines.push(`  - 条带间距: ${p.genevaSpacing.toFixed(3)} mm`);
    lines.push(`  - 条带宽度: ${p.genevaBandWidth.toFixed(3)} mm`);
    lines.push(`  - 条纹角度: ${p.genevaAngle.toFixed(1)}°`);
  } else if (p.kind === 'perlage') {
    lines.push(`  - 圆斑直径: ${p.perlageDiameter.toFixed(3)} mm`);
    lines.push(`  - 圆斑间距: ${p.perlageSpacing.toFixed(3)} mm`);
    lines.push(`  - 排列角度: ${p.perlageAngle.toFixed(1)}°`);
  } else if (p.kind === 'sunburst') {
    lines.push(`  - 放射中心: (${p.sunburstCenterX.toFixed(2)}, ${p.sunburstCenterY.toFixed(2)})`);
    lines.push(`  - 条纹密度: ${p.sunburstDensity} 条/弧度`);
  }
  lines.push(`- 倒角宽度: ${d.bevelWidth.toFixed(3)} mm`);
  lines.push(`- 倒角角度: ${d.bevelAngle.toFixed(1)}°`);
  lines.push(`- 顶面工艺: ${finishLabel(d.topFinish)}`);
  lines.push(`- 倒角面工艺: ${finishLabel(d.bevelFinish)}`);
  lines.push(`- 侧壁工艺: ${finishLabel(d.sideFinish)}`);
  lines.push(`- 各向异性强度: ${(d.anisotropy * 100).toFixed(0)}%`);
  lines.push(`- 微观起伏: ${d.microRelief.toFixed(3)} mm`);
  lines.push('');
  lines.push('### 孔位');
  if (part.holes.length === 0) lines.push('- 无');
  for (const h of part.holes) {
    lines.push(
      `- ${h.id}: 中心(${h.x.toFixed(2)}, ${h.y.toFixed(2)}), 半径 ${h.radius.toFixed(2)} mm${h.bevel ? ', 带倒角' : ''}`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

/** 整机装饰工艺文件(Markdown) */
export function exportProcessDoc(scheme: Scheme): string {
  const m = scheme.movement;
  const head = [
    `# 装饰工艺参数文件`,
    '',
    `- 方案名称: ${scheme.name}`,
    `- 机芯型号: ${m.name} (${m.caliber})`,
    `- 机芯直径: ${m.diameter} mm`,
    `- 零件数量: ${m.parts.length}`,
    `- 生成时间: ${new Date(scheme.updatedAt).toLocaleString('zh-CN')}`,
    `- 灯光: 色温 ${scheme.light.colorTemperature}K, 主光强度 ${scheme.light.keyIntensity}`,
    '',
    '---',
    '',
  ].join('\n');
  return head + m.parts.map(partSection).join('---\n\n');
}

/** 单零件工艺 JSON(机读) */
export function exportPartJson(part: PartSpec): string {
  return JSON.stringify(
    {
      partId: part.id,
      partName: part.name,
      material: part.materialId,
      thickness: part.thickness,
      decoration: part.decoration,
      holes: part.holes,
      contour: part.contour,
    },
    null,
    2,
  );
}

/** 触发浏览器下载 */
export function downloadText(filename: string, text: string, mime = 'text/plain'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 整机工艺 JSON 汇总 */
export function exportMovementJson(model: MovementModel): string {
  return JSON.stringify(model, null, 2);
}
