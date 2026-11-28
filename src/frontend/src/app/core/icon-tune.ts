import { signal } from '@angular/core';

/**
 * Every value the look of the icons and of the planets depends on: one of twelve profiles (the app uses `smalto`) adjusted
 * by a few sliders and by single values. In development `pages/debug-icons.ts` tries other values on its own page: nothing
 * is kept, and the rest of the app always shows the default.
 */
const BASE = {
  angle: 231, // where the light comes from, in degrees (0 right, 90 below, 231 upper left)
  // fill and colour
  fill: 1, // opacity of the pieces: near 0 only the outline is left
  mono: 0, // 1 = every piece in the tones of the icon's main material
  saturation: 1,
  brightness: 1,
  contrast: 1, // of the gradient across a piece
  // edge
  edge: 1.35,
  edgeDark: 0.5, // 0 = the material's shade, 1 = dark grey
  edgeBright: 0, // 1 = the material's bright tone (line icons)
  // volume
  shade: 0.6,
  shadeReach: 1,
  shadeSoft: 1,
  light: 0.4,
  lightReach: 1,
  hair: 0.5, // hairline of light on the lit side
  rim: 0.45, // back light
  gloss: 0, // specular reflection
  brushed: 0, // brushed metal
  shadow: 0, // cast by the whole icon
  // mechanics
  seam: 0,
  seam2: 0,
  notches: 4,
  notchInk: 0.45,
  rivets: 0, // on every bezel
  joints: 0.3,
  jointGap: 4,
  slots: 0.5,
  wheelTeeth: 2.4, // traditional astrology
  ringTeeth: 0, // every bezel
  sunTeeth: 0, // the Sun of the pack
  plate: 0, // a medallion behind every icon
  iconSize: 1,
  // planets
  pEdge: 1.2,
  pEdgeDark: 0.5,
  pEdgeBright: 0,
  pFill: 1,
  pLight: 0.7,
  pLightSize: 0.52,
  pShade: 0.9,
  pShadeStart: 0.3,
  pShadeDark: 0.25, // 0 = the planet's own shade, 1 = nearly black
  pLimb: 0.42,
  pLimbStart: 0.66,
  pRim: 0, // back light
  pDetail: 1, // 0 plain, 1 one sign, 2 more, 3 rich
  pTexture: 0,
  pSaturation: 1,
  pBrightness: 1,
};
export type Tune = typeof BASE;

export interface Profile { id: string; name: string; note: string; values: Partial<Tune> }

const NO_VOLUME: Partial<Tune> = { shade: 0, light: 0, hair: 0, rim: 0, contrast: 0 };
const NO_PARTS: Partial<Tune> = { notches: 0, joints: 0, slots: 0, wheelTeeth: 0 };
const FLAT_PLANET: Partial<Tune> = { pLight: 0, pShade: 0, pLimb: 0 };

/** From the plainest to the richest. */
export const PROFILES: Profile[] = [
  { id: 'sagoma', name: 'Sagoma', note: 'una tinta, niente altro', values: { ...NO_VOLUME, ...NO_PARTS, ...FLAT_PLANET, mono: 1, edge: 0.9, edgeDark: 1, pDetail: 0, pEdge: 0 } },
  { id: 'linea', name: 'Linea', note: 'solo contorno luminoso', values: { ...NO_VOLUME, ...NO_PARTS, ...FLAT_PLANET, mono: 0.35, fill: 0.16, edge: 0.95, edgeDark: 0, edgeBright: 0.8, pFill: 0.22, pEdge: 2, pEdgeDark: 0, pEdgeBright: 0.8 } },
  { id: 'flat', name: 'Flat', note: 'colori pieni, nessun bordo', values: { ...NO_VOLUME, ...NO_PARTS, ...FLAT_PLANET, edge: 0.5, edgeDark: 1, pEdge: 0, wheelTeeth: 2.4, pLimb: 0.12 } },
  { id: 'bordato', name: 'Flat bordato', note: 'colori pieni e contorno scuro', values: { ...NO_VOLUME, ...NO_PARTS, ...FLAT_PLANET, edge: 1.6, edgeDark: 0.35, pEdge: 1.8, pEdgeDark: 0.35, wheelTeeth: 2.4, pShade: 0.25, pShadeStart: 0.55, pShadeDark: 0 } },
  { id: 'velo', name: 'Velo', note: 'appena sfumato', values: { ...NO_PARTS, shade: 0.28, light: 0.22, hair: 0.15, rim: 0, contrast: 0.8, edge: 1, edgeDark: 0.5, wheelTeeth: 2.4, pLight: 0.4, pLightSize: 0.6, pShade: 0.65, pShadeDark: 0, pLimb: 0.25, pEdge: 0.9 } },
  { id: 'misurato', name: 'Misurato', note: 'rilievo leggero', values: {} },
  { id: 'argilla', name: 'Argilla', note: 'gonfio e morbido', values: { ...NO_PARTS, shade: 0.5, shadeReach: 1.3, shadeSoft: 1.3, light: 0.75, lightReach: 1.4, hair: 0.15, rim: 0.15, contrast: 1.6, edge: 0.6, edgeDark: 0.6, saturation: 1.1, shadow: 0.35, wheelTeeth: 3, pLight: 0.8, pLightSize: 0.62, pShade: 1, pShadeStart: 0.22, pShadeDark: 0.1, pLimb: 0.35, pEdge: 0.4 } },
  { id: 'smalto', name: 'Smalto', note: 'lucido, con riflesso · il predefinito', values: { shade: 0.65, light: 0.45, hair: 0.6, rim: 0.4, contrast: 1.6, gloss: 0.75, edge: 1.3, edgeDark: 0.65, saturation: 1.15, joints: 0.2, pLight: 0.9, pLightSize: 0.42, pShade: 0.95, pLimb: 0.5, pRim: 0.35, pDetail: 2 } },
  { id: 'illustrato', name: 'Illustrato', note: 'inchiostro, ombra forte, controluce', values: { shade: 0.95, light: 0.75, hair: 0.85, rim: 0.85, contrast: 2.2, edge: 1.1, edgeDark: 1, shadow: 0.3, pShade: 1, pShadeDark: 0.6, pLimb: 0.5, pRim: 0.7, pDetail: 2, pEdgeDark: 1 } },
  { id: 'metallo', name: 'Metallo', note: 'spazzolato, con fuga incisa', values: { shade: 0.85, light: 0.6, hair: 0.8, rim: 0.6, contrast: 2, gloss: 0.5, brushed: 0.55, seam: 0.4, notches: 8, rivets: 4, edge: 1.2, edgeDark: 0.85, saturation: 0.75, slots: 0.8, pShade: 1, pShadeDark: 0.45, pRim: 0.5, pDetail: 2, pTexture: 0.4, pSaturation: 0.85 } },
  { id: 'meccanico', name: 'Meccanico', note: 'denti, viti, giunti, fughe', values: { shade: 0.95, light: 0.7, hair: 0.85, rim: 0.75, contrast: 2.2, seam: 0.5, notches: 12, notchInk: 0.6, rivets: 6, joints: 0.5, jointGap: 2.7, slots: 0.85, wheelTeeth: 3.4, ringTeeth: 1.8, sunTeeth: 1, edge: 1, edgeDark: 1, pShade: 1, pShadeDark: 0.5, pRim: 0.6, pDetail: 3, pTexture: 0.4 } },
  { id: 'astrolabio', name: 'Astrolabio', note: 'tutto: medaglione, metallo, incisioni', values: { shade: 1, light: 0.75, hair: 0.95, rim: 0.85, contrast: 2.4, gloss: 0.6, brushed: 0.5, shadow: 0.4, seam: 0.5, seam2: 0.4, notches: 24, notchInk: 0.65, rivets: 8, joints: 0.55, jointGap: 2.4, slots: 0.9, wheelTeeth: 3.6, ringTeeth: 2, sunTeeth: 1.2, plate: 1, edge: 1, edgeDark: 1, pShade: 1, pShadeDark: 0.6, pLight: 0.8, pLimb: 0.5, pRim: 0.8, pDetail: 3, pTexture: 0.8 } },
];

/** What is chosen: a profile, how much of each of its aspects (1 = as the profile says), and single values that win over both. */
export const DEFAULT_LOOK = { profile: 'smalto', volume: 1, edge: 1, detail: 1, color: 1, size: 1, round: 1, planets: 1, planetColor: 1 };
export type Look = typeof DEFAULT_LOOK & { over?: Partial<Tune> };
export type Aspect = Exclude<keyof Look, 'profile' | 'over'>;

const clamp = (v: number, max = 1) => Math.min(max, Math.max(0, v));

/** Below 1 a value fades out; above 1 it grows by a step of its own, so it also comes to life where a profile has none. */
const grown = (value: number, f: number, step: number, max = 1) => clamp(f <= 1 ? value * f : value + (f - 1) * step, max);

export function resolve(look: Look): Tune {
  const t: Tune = { ...BASE, ...PROFILES.find((p) => p.id === look.profile)?.values };
  const { volume: v, edge: e, detail: d, round: r, planets: p } = look;
  return {
    ...t,
    shade: grown(t.shade, v, 0.6), light: grown(t.light, v, 0.4), hair: grown(t.hair, v, 0.5), rim: grown(t.rim, v, 0.4), contrast: grown(t.contrast, v, 1.4, 5),
    gloss: clamp(t.gloss * v), shadow: clamp(t.shadow * v),
    edge: grown(t.edge, e, 1.2, 4), pEdge: grown(t.pEdge, e, 1.2, 4),
    seam: grown(t.seam, d, 0.45), seam2: clamp(t.seam2 * d), brushed: clamp(t.brushed * d), notches: Math.round(grown(t.notches, d, 12, 36)), rivets: Math.round(t.rivets * d), joints: grown(t.joints, d, 0.45),
    slots: grown(t.slots, d, 0.5), wheelTeeth: grown(t.wheelTeeth, d, 1.6, 5), ringTeeth: clamp(t.ringTeeth * d, 4), sunTeeth: grown(t.sunTeeth, d, 1, 2),
    saturation: t.saturation * look.color, iconSize: t.iconSize * look.size,
    pLight: grown(t.pLight, r, 0.6), pShade: grown(t.pShade, r, 0.8), pLimb: grown(t.pLimb, r, 0.4), pRim: clamp(t.pRim * r),
    pDetail: Math.min(3, Math.round(p <= 1 ? t.pDetail * p : t.pDetail + p - 1)), pTexture: grown(t.pTexture, p, 0.2), pSaturation: t.pSaturation * look.planetColor,
    ...look.over,
  };
}

export const look = signal<Look>(DEFAULT_LOOK);
const current = signal<Tune>(resolve(look()));
let forced: Tune | null = null;

/** The values of now. */
export const tune = (): Tune => forced ?? current();

/** Draws something with other values than the ones in use (the previews of the profiles). */
export function withTune<T>(t: Tune, draw: () => T): T {
  const before = forced;
  forced = t;
  try {
    return draw();
  } finally {
    forced = before;
  }
}

export function setLook(l: Look): void {
  look.set(l);
  current.set(resolve(l));
}
