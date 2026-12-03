// ============================================================
// WGSL 着色器: 程序化装饰纹路 + 各向异性 GGX BRDF
// 纹路全部由零件局部坐标解析计算,无贴图 -> 微距无限清晰
// ============================================================

export const SHARED_WGSL = /* wgsl */ `
struct Camera {
  viewProj: mat4x4<f32>,
  eye: vec3<f32>,
  _pad0: f32,
};

struct Light {
  keyDir: vec3<f32>,     keyIntensity: f32,
  fillDir: vec3<f32>,    fillIntensity: f32,
  rimDir: vec3<f32>,     rimIntensity: f32,
  keyColor: vec3<f32>,   ambient: f32,
  time: f32,             macroBoost: f32,
  _pad1: vec2<f32>,
};

// 每零件装饰参数,48 字节
struct PartUniform {
  materialIndex: f32,
  patternKind: f32,       // 0 none 1 geneva 2 perlage 3 sunburst
  topFinish: f32,         // 0 mirror 1 satin
  bevelFinish: f32,
  sideFinish: f32,
  anisotropy: f32,
  microRelief: f32,
  bevelWidth: f32,
  p0: f32,  p1: f32,  p2: f32,  p3: f32,
  p4: f32,  p5: f32,
};

// 材质,32 字节
struct MaterialUniform {
  baseColor: vec3<f32>,
  metallic: f32,
  roughness: f32,
  iridescence: f32,
  _pad: vec2<f32>,
};

// 实例: 模型矩阵(64) + 法向矩阵(64) + 零件参数偏移(4) = 132,补齐 4 vec4
struct Instance {
  model: mat4x4<f32>,
  normalMat: mat4x4<f32>,
  partIndex: vec4<f32>,
};

@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> light: Light;
@group(0) @binding(2) var<storage, read> parts: array<PartUniform>;
@group(0) @binding(3) var<storage, read> materials: array<MaterialUniform>;
@group(0) @binding(4) var<storage, read> instances: array<Instance>;

struct VertexIn {
  @location(0) position: vec3<f32>,
  @location(1) localXY: vec2<f32>,
  @location(2) normal: vec3<f32>,
  @location(3) faceKind: f32,
};

struct VertexOut {
  @builtin(position) clip: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) localXY: vec2<f32>,
  @location(3) faceKind: f32,
  @location(4) partIndex: f32,
};

@vertex
fn vs_main(in: VertexIn, @builtin(instance_index) instanceIndex: u32) -> VertexOut {
  let inst = instances[instanceIndex];
  var out: VertexOut;
  let wp = inst.model * vec4<f32>(in.position, 1.0);
  out.worldPos = wp.xyz;
  out.clip = camera.viewProj * wp;
  out.normal = normalize((inst.normalMat * vec4<f32>(in.normal, 0.0)).xyz);
  out.localXY = in.localXY;
  out.faceKind = in.faceKind;
  out.partIndex = inst.partIndex.x;
  return out;
}
`;

export const FRAGMENT_WGSL = /* wgsl */ `

// ---------- 纹路方向场与微观法线 ----------

// 各向异性方向(纹路走向),返回局部 xy 平面单位向量
fn patternDirection(kind: f32, uv: vec2<f32>, p: PartUniform) -> vec2<f32> {
  if (kind == 1.0) {
    // 日内瓦纹: 恒定走向,角度参数 p2(弧度)
    let a = p.p2;
    return vec2<f32>(cos(a), sin(a));
  } else if (kind == 2.0) {
    // 鱼鳞纹: 圆斑切线方向
    let d = p.p1;
    let ang = p.p2;
    let ca = cos(ang); let sa = sin(ang);
    let q = vec2<f32>(uv.x * ca - uv.y * sa, uv.x * sa + uv.y * ca);
    let gx = d * 0.8660254;
    let gy = d;
    let ci = round(q.x / gx);
    let cj = round((q.y - q.x * 0.5773503) / gy);
    let cx = ci * gx;
    let cy = cj * gy + cx * 0.5773503;
    let delta = vec2<f32>(q.x - cx, q.y - cy);
    let r = length(delta);
    if (r < 1e-5) { return vec2<f32>(1.0, 0.0); }
    let t = vec2<f32>(-delta.y, delta.x) / r;
    // 旋回原坐标系
    return vec2<f32>(t.x * ca + t.y * sa, -t.x * sa + t.y * ca);
  } else if (kind == 3.0) {
    // 太阳纹: 放射方向(中心 p2,p3)
    let d = uv - vec2<f32>(p.p2, p.p3);
    let r = length(d);
    if (r < 1e-5) { return vec2<f32>(1.0, 0.0); }
    return d / r;
  }
  return vec2<f32>(1.0, 0.0);
}

// 边缘凹槽: 周期 [0,1) 内,中心 bandWidth 两侧各一道窄槽
fn grooveEdge(phase: f32, bandWidth: f32) -> f32 {
  let edge = (1.0 - bandWidth) * 0.5;
  let d1 = abs(phase - edge);
  let d2 = abs(phase - (1.0 - edge));
  let g = exp(-d1 * d1 * 900.0) + exp(-d2 * d2 * 900.0);
  return clamp(g, 0.0, 1.0);
}

// 程序化纹路 -> (明暗调制, 法线微扰)
fn patternSignal(uv: vec2<f32>, p: PartUniform, faceKind: f32) -> vec3<f32> {
  var shade = 1.0;
  var nOff = vec2<f32>(0.0, 0.0);
  let kind = p.patternKind;
  if (faceKind != 0.0 || kind == 0.0) {
    return vec3<f32>(shade, nOff.x, nOff.y);
  }

  if (kind == 1.0) {
    // 日内瓦波纹: 旋转后的等距条带,条带内沿走向做细密拉丝
    let spacing = max(p.p0, 0.05);
    let bandW = clamp(p.p1, 0.1, 0.98);
    let ang = p.p2;
    let ca = cos(-ang); let sa = sin(-ang);
    let q = vec2<f32>(uv.x * ca - uv.y * sa, uv.x * sa + uv.y * ca);
    let phase = fract(q.y / spacing);
    let band = step((1.0 - bandW) * 0.5, phase) * step(phase, 0.5 + bandW * 0.5);
    shade = mix(0.68, 1.0, band);
    let g = grooveEdge(phase, bandW);
    shade -= g * 0.18;
    // 凹槽法线(沿条带法向)
    let bandNormal = vec2<f32>(sin(ang), -cos(ang));
    nOff += bandNormal * g * 2.2;
    // 细密拉丝高频分量,沿条纹走向
    let along = q.x;
    let brush = sin(along * 260.0) * 0.5 + sin(along * 113.0) * 0.35;
    shade += brush * 0.012 * band;
  } else if (kind == 2.0) {
    // 鱼鳞纹: 六边形密铺圆斑,每圆斑内螺旋打磨
    let diameter = max(p.p0, 0.05);
    let d = max(p.p1, 0.05);
    let ang = p.p2;
    let ca = cos(ang); let sa = sin(ang);
    let q = vec2<f32>(uv.x * ca - uv.y * sa, uv.x * sa + uv.y * ca);
    let gx = d * 0.8660254;
    let gy = d;
    let ci = round(q.x / gx);
    let cj = round((q.y - q.x * 0.5773503) / gy);
    let cx = ci * gx;
    let cy = cj * gy + cx * 0.5773503;
    let delta = vec2<f32>(q.x - cx, q.y - cy);
    let r = length(delta) / (diameter * 0.5);
    let inside = 1.0 - smoothstep(0.82, 1.0, r);
    // 同心圆打磨痕
    let rings = sin(r * 22.0) * 0.5 + 0.5;
    shade = mix(0.72, 1.0, inside) + rings * 0.07 * inside;
    // 圆斑边缘压暗 + 法线凸起
    let rim = smoothstep(0.7, 1.0, r) * inside;
    shade -= rim * 0.16;
    let radial = select(vec2<f32>(1.0, 0.0), delta / max(length(delta), 1e-5), length(delta) > 1e-5);
    let radialWorld = vec2<f32>(radial.x * ca + radial.y * sa, -radial.x * sa + radial.y * ca);
    nOff += radialWorld * rim * 1.6;
  } else if (kind == 3.0) {
    // 太阳纹: 绕中心的细密放射拉丝
    let center = vec2<f32>(p.p2, p.p3);
    let d = uv - center;
    let r = length(d);
    let ang2 = atan2(d.y, d.x);
    let density = max(p.p4, 1.0);
    let streak = sin(ang2 * density) * 0.5 + sin(ang2 * density * 2.7) * 0.25;
    shade = 0.97 + streak * 0.05;
    // 法线沿切向微扰(放射纹的高光随角度流动)
    let tangent = vec2<f32>(-d.y, d.x) / max(r, 1e-5);
    nOff += tangent * streak * 0.9;
  }

  // 宏微观强度: relief 越大起伏越强,微距模式再提升
  let strength = p.microRelief * 60.0 * (1.0 + light.macroBoost * 0.8);
  return vec3<f32>(shade, nOff.x * strength, nOff.y * strength);
}

// ---------- BRDF ----------

fn schlickF0(c: vec3<f32>, metallic: f32) -> vec3<f32> {
  return mix(vec3<f32>(0.04), c, metallic);
}

fn fresnelSchlick(cosTheta: f32, F0: vec3<f32>) -> vec3<f32> {
  let t = clamp(1.0 - cosTheta, 0.0, 1.0);
  return F0 + (vec3<f32>(1.0) - F0) * t * t * t * t * t;
}

fn distGGXAniso(NdotH: f32, TdotH: f32, BdotH: f32,
                 alpha: f32, alphaT: f32) -> f32 {
  let a2 = alpha * alpha;
  let at2 = alphaT * alphaT;
  let denom = TdotH * TdotH / a2 + BdotH * BdotH / at2 + NdotH * NdotH;
  return 1.0 / (3.14159265 * a2 * at2 * denom * denom);
}

fn geomSmith(NdotV: f32, NdotL: f32, alpha: f32) -> f32 {
  let k = alpha * 0.5;
  let gv = NdotV / (NdotV * (1.0 - k) + k);
  let gl = NdotL / (NdotL * (1.0 - k) + k);
  return gv * gl;
}

// 分析式棚拍环境: 顶光带 + 两侧反光板 + 地色,避免金属发死
fn envRadiance(R: vec3<f32>) -> vec3<f32> {
  let up = clamp(R.z * 0.5 + 0.5, 0.0, 1.0);
  var col = mix(vec3<f32>(0.02, 0.022, 0.028), vec3<f32>(0.2, 0.22, 0.26), up * up);
  // 顶部柔光箱(略偏后,正俯视时不至于整片白)
  let topBox = exp(-pow((1.0 - R.z) * 3.2, 2.0)) * (0.55 + 0.45 * clamp(R.y * -1.2, 0.0, 1.0));
  col += vec3<f32>(1.0, 0.97, 0.92) * topBox * 0.7;
  // 左右竖条反光板(各向异性流光的主要来源)
  let side = exp(-pow(abs(R.x) - 0.92, 2.0) * 60.0) * clamp(R.z + 0.3, 0.0, 1.0);
  col += vec3<f32>(0.75, 0.8, 0.9) * side * 0.55;
  return col;
}

fn directLight(L: vec3<f32>, radiance: vec3<f32>, V: vec3<f32>, N: vec3<f32>,
               T: vec3<f32>, B: vec3<f32>, alpha: f32, alphaT: f32,
               F0: vec3<f32>, metallic: f32, baseColor: vec3<f32>) -> vec3<f32> {
  let H = normalize(V + L);
  let NdotL = max(dot(N, L), 0.0);
  let NdotV = max(dot(N, V), 1e-4);
  let NdotH = max(dot(N, H), 1e-4);
  let TdotH = dot(T, H);
  let BdotH = dot(B, H);
  let D = distGGXAniso(NdotH, TdotH, BdotH, alpha, alphaT);
  let G = geomSmith(NdotV, NdotL, alpha);
  let F = fresnelSchlick(max(dot(H, V), 0.0), F0);
  let spec = (D * G * F) / max(4.0 * NdotV * NdotL, 1e-4);
  let kd = (vec3<f32>(1.0) - F) * (1.0 - metallic);
  return (kd * baseColor / 3.14159265 + spec) * radiance * NdotL;
}

// 蓝钢薄膜干涉: 随入射角变化的回火色
fn iridescenceTint(cosTheta: f32, strength: f32) -> vec3<f32> {
  let phase = clamp(1.0 - cosTheta, 0.0, 1.0) * 2.2 + 0.4;
  let r = 0.5 + 0.5 * sin(phase * 6.28318);
  let g = 0.5 + 0.5 * sin(phase * 6.28318 + 2.1);
  let b = 0.5 + 0.5 * sin(phase * 6.28318 + 4.2);
  return mix(vec3<f32>(1.0), vec3<f32>(r, g, b), strength * 0.7);
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
  let p = parts[u32(in.partIndex)];
  let m = materials[u32(p.materialIndex)];
  let N0 = normalize(in.normal);
  let V = normalize(camera.eye - in.worldPos);

  // 纹路信号(仅顶面)
  let sig = patternSignal(in.localXY, p, in.faceKind);
  var N = N0;
  if (in.faceKind == 0.0 && p.patternKind != 0.0) {
    // 把局部 xy 微扰旋到世界空间(经实例法向矩阵)
    let worldOffset = (instances[u32(in.partIndex)].normalMat
                       * vec4<f32>(sig.y, sig.z, 0.0, 0.0)).xyz;
    N = normalize(N0 + worldOffset);
  }

  // 各面粗糙度: 镜面/缎面区分
  var rough = m.roughness;
  var finishSel = p.sideFinish;
  if (in.faceKind == 0.0) { finishSel = p.topFinish; }
  if (in.faceKind == 1.0) { finishSel = p.bevelFinish; }
  if (finishSel > 0.5) { rough = max(rough, 0.32); }
  else { rough = min(rough, 0.08); }
  rough = clamp(rough, 0.04, 0.9);

  // 各向异性: 纹路方向 -> 世界切向量
  let dir2 = patternDirection(p.patternKind, in.localXY, p);
  let dirWorld = (instances[u32(in.partIndex)].normalMat
                  * vec4<f32>(dir2.x, dir2.y, 0.0, 0.0)).xyz;
  let T = normalize(dirWorld - N0 * dot(dirWorld, N0));
  let B = normalize(cross(N0, T));
  let aniso = clamp(p.anisotropy, 0.0, 0.97)
              * select(0.35, 1.0, in.faceKind == 0.0);
  let alpha = rough * rough;
  let alphaT = max(alpha * (1.0 - aniso), 1e-4);

  var baseColor = m.baseColor * sig.x;
  var F0 = schlickF0(baseColor, m.metallic);

  // 环境反射: 缎面(高粗糙度)环境反射按粗糙度衰减,镜面件保持锐利
  let R = reflect(-V, N);
  let env = envRadiance(R);
  let NdotV = max(dot(N, V), 1e-4);
  var Fenv = fresnelSchlick(NdotV, F0);
  let envFilter = 1.0 - 0.55 * clamp(rough / 0.5, 0.0, 1.0);
  var color = env * Fenv * 0.45 * envFilter;
  color += baseColor * light.ambient * (1.0 - m.metallic * 0.85);

  // 三灯直射
  color += directLight(normalize(light.keyDir), light.keyColor * light.keyIntensity,
                       V, N, T, B, alpha, alphaT, F0, m.metallic, baseColor);
  color += directLight(normalize(light.fillDir), vec3<f32>(0.75, 0.82, 1.0) * light.fillIntensity,
                       V, N, T, B, alpha, alphaT, F0, m.metallic, baseColor);
  color += directLight(normalize(light.rimDir), vec3<f32>(0.9, 0.95, 1.0) * light.rimIntensity,
                       V, N, T, B, alpha, alphaT, F0, m.metallic, baseColor);

  // 蓝钢/热处理薄膜干涉
  if (m.iridescence > 0.01) {
    let tint = iridescenceTint(NdotV, m.iridescence);
    color *= tint;
  }

  // tone map (ACES Narkowicz) + gamma,曝光系数压住金属高光
  let exposure = 0.85;
  color = clamp(color * exposure, vec3<f32>(0.0), vec3<f32>(8.0));
  let c = (color * (2.51 * color + 0.03)) / (color * (2.43 * color + 0.59) + 0.14);
  let out8 = pow(clamp(c, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(1.0 / 2.2));
  return vec4<f32>(out8, 1.0);
}
`;

export const GLASS_FRAGMENT_WGSL = /* wgsl */ `
@fragment
fn glass_fs(in: VertexOut) -> @location(0) vec4<f32> {
  let V = normalize(camera.eye - in.worldPos);
  let N = normalize(in.normal);
  let fres = 0.04 + 0.96 * pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 5.0);
  let R = reflect(-V, N);
  let env = envRadiance(R);
  let col = env * fres * 0.8 + vec3<f32>(0.55, 0.7, 0.85) * 0.03;
  return vec4<f32>(col, 0.25 + fres * 0.4);
}
`;
