import { signal } from '@angular/core';

/**
 * Every value the look of the icons and of the planets depends on. They live in `src/icons.css` (`--icon-edge-dark`…), tried in
 * /debug/icone; here are only their names and what is used when one is missing. Reference looks: `src/themes/icons/`.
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

const version = signal(0);
let read: Tune | null = null;

let forced: Tune | null = null;
let soft: { of: Tune; tune: Tune } | null = null;

/** The values of now, from the page's CSS. */
export function tune(): Tune {
  version();
  if (forced) return forced;
  return (read ??= fromCss());
}

function fromCss(): Tune {
  const css = getComputedStyle(document.documentElement);
  return Object.fromEntries(Object.entries(BASE).map(([k, v]) => {
    const n = parseFloat(css.getPropertyValue(`--icon-${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`));
    return [k, Number.isFinite(n) ? n : v];
  })) as Tune;
}

/** Draws for the 3D: no dark outline, which small and far away turns into jagged steps; the disc ends in its own colour. */
export function withoutEdge<T>(draw: () => T): T {
  const now = tune();
  if (soft?.of !== now) soft = { of: now, tune: { ...now, pEdge: 0, pEdgeBright: 0, pLimb: Math.min(now.pLimb, 0.25) } };
  const before = forced;
  forced = soft.tune;
  try { return draw(); } finally { forced = before; }
}

/** The CSS changed: everything drawn with the old values is drawn again. */
export function refreshIcons(): void {
  read = null;
  version.update((v) => v + 1);
}
