import type { LightConfig, PreviewState } from './types';

export const DEFAULT_LIGHT: LightConfig = {
  keyAzimuth: 35,
  keyElevation: 55,
  keyIntensity: 1.5,
  fillIntensity: 0.4,
  rimIntensity: 0.7,
  ambient: 0.1,
  colorTemperature: 5500,
  autoOrbit: false,
  orbitSpeed: 24,
};

export const DEFAULT_PREVIEW: PreviewState = {
  showCaseback: true,
  animate: true,
  cameraAzimuth: 25,
  cameraElevation: 38,
  cameraDistance: 46,
  macro: false,
};

/** 色温 K -> linear rgb(黑体辐射近似) */
export function colorTempToRGB(kelvin: number): [number, number, number] {
  const t = kelvin / 100;
  let r: number, g: number, b: number;
  if (t <= 66) {
    r = 255;
    g = 99.47 * Math.log(t) - 161.12;
    b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  } else {
    r = 329.7 * Math.pow(t - 60, -0.1332);
    g = 288.12 * Math.pow(t - 60, -0.0755);
    b = 255;
  }
  const srgb = [r / 255, g / 255, b / 255].map((v) => Math.min(1, Math.max(0, v)));
  // sRGB -> linear
  return srgb.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))) as [
    number,
    number,
    number,
  ];
}
