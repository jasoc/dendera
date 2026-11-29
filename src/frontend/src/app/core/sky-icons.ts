import * as THREE from 'three';
import { EARTH_LAND } from './earth-land';
import { Tune, tune, withoutEdge } from './icon-tune';
import { INK, Ramp, drawSvg, edgeOf, gradeRamp, graded, mix, num, stop, svg, svgUrl, whenLoaded } from './icon-paint';

/**
 * The sky bodies as SVG: round balls by gradient alone (a broad light, a shade that fades slowly into the flat colour, a
 * darker limb all around) and one sign each, in the planet's own hue: no halo, no white, no highlight spot. Markings are laid on a real sphere: a circle on it projects to an exact ellipse, a band
 * lies between two ellipse arcs. The timeline draws these images, the 3D wraps them in textures, the panel shows them.
 */
const RAMP: Record<string, Ramp> = {
  sun: ['#fffbe6', '#ffe48e', '#fcb136', '#dc691b', '#5c220a'],
  moon: ['#ffffff', '#f2ecde', '#d0c7b7', '#887f72', '#25221f'],
  mercury: ['#f4f6f3', '#c2e1d4', '#8ab6a4', '#456b66', '#152427'],
  venus: ['#fff2ea', '#f9cacf', '#e98dab', '#934676', '#2c1230'],
  earth: ['#e2f5ff', '#7cc0f2', '#2f7ad2', '#163a85', '#07122f'],
  mars: ['#ffe3cf', '#f39e74', '#d8593b', '#7e2524', '#280a10'],
  jupiter: ['#fff4e2', '#f7d4a4', '#dd9d60', '#8a4c2b', '#2b140c'],
  saturn: ['#fff7de', '#f5dd9c', '#d6ac58', '#825929', '#291a0c'],
  uranus: ['#f2feff', '#b4eef4', '#67cbdd', '#26738e', '#08222f'],
  neptune: ['#e6edff', '#92aaf6', '#4c6ae0', '#243395', '#0a1038'],
  pluto: ['#f8eeff', '#d7b7f2', '#a679d5', '#593880', '#1c1030'],
};
/** Anything else that is asked for (the lunar node) is a plain grey ball. */
const PLAIN: Ramp = ['#f4f9ff', '#bacad6', '#75889a', '#3c4b5c', '#151d27'];

/** The radius of each disc in its 64×64 picture: rings go beyond it. */
const DISC: Record<string, number> = { sun: 26, moon: 25, mercury: 24, venus: 25, earth: 25, mars: 24, jupiter: 26, saturn: 16.5, uranus: 17.5, neptune: 25, pluto: 24 };
/** Each body's disc, as a share of the radius it is asked to be drawn at. */
const SIZE: Record<string, number> = { sun: 1, mercury: 0.65, venus: 0.8, mars: 0.7, jupiter: 1.05, saturn: 0.85, uranus: 0.75, neptune: 0.75, pluto: 0.58 };
const GAS = new Set(['venus', 'jupiter', 'saturn', 'uranus', 'neptune']);
const C = 32;
const RAD = Math.PI / 180;

interface Disc { r: number; tilt: number }

/** A circle drawn on the ball (centre latitude and longitude, angular radius). */
function spot({ r, tilt }: Disc, lat: number, lon: number, radius: number, fill: string, opacity = 1): string {
  const [a, b, t] = [lat * RAD, lon * RAD, tilt * RAD];
  const x = Math.cos(a) * Math.sin(b);
  const y = Math.sin(a) * Math.cos(t) - Math.cos(a) * Math.cos(b) * Math.sin(t);
  const z = Math.sin(a) * Math.sin(t) + Math.cos(a) * Math.cos(b) * Math.cos(t);
  const k = r * Math.cos(radius * RAD);
  const s = r * Math.sin(radius * RAD);
  const at = `${num(C + x * k)} ${num(C - y * k)}`;
  return `<ellipse rx="${num(s * Math.abs(z))}" ry="${num(s)}" transform="translate(${at}) rotate(${num(Math.atan2(-y, x) / RAD)})" fill="${fill}" opacity="${opacity}"/>`;
}

/** The right end of a parallel's visible arc on the rim, and the ellipse it belongs to. */
function parallel({ r, tilt }: Disc, lat: number) {
  const [a, t] = [lat * RAD, tilt * RAD];
  const h = Math.acos(Math.max(-1, Math.min(1, -Math.tan(a) * Math.tan(t))));
  const rx = r * Math.cos(a);
  return { x: num(rx * Math.sin(h)), y: num(C - r * (Math.sin(a) * Math.cos(t) - Math.cos(a) * Math.cos(h) * Math.sin(t))), rx: num(rx), ry: num(rx * Math.sin(t)), large: h > Math.PI / 2 ? 1 : 0 };
}

/** A band between two parallels: two ellipse arcs joined by the rim. */
function band(d: Disc, south: number, north: number, fill: string, opacity = 1): string {
  const n = parallel(d, north);
  const s = parallel(d, south);
  return `<path d="M${C - n.x} ${n.y}A${n.rx} ${n.ry} 0 ${n.large} 0 ${C + n.x} ${n.y}A${d.r} ${d.r} 0 0 1 ${C + s.x} ${s.y}A${s.rx} ${s.ry} 0 ${s.large} 1 ${C - s.x} ${s.y}A${d.r} ${d.r} 0 0 1 ${C - n.x} ${n.y}Z" fill="${fill}" opacity="${opacity}"/>`;
}

const rampOf = (body: string): Ramp => gradeRamp(RAMP[body] ?? PLAIN, tune().pSaturation, tune().pBrightness);
const roll = (deg: number, body: string) => `<g transform="rotate(${deg} ${C} ${C})">${body}</g>`;
const eased = (color: string, from: number, to: number, max: number) =>
  [0, 0.1, 0.25, 0.45, 0.65, 0.82, 1].map((t) => stop(num(from + (to - from) * t), color, num(max * t * t * (3 - 2 * t)))).join('');

/** The marks of each body by level: none, its one sign, more of them, all of them. Always in the planet's own hue. */
function sign(body: string, r: number, c: Ramp, level: number): string {
  const d = (tilt: number): Disc => ({ r, tilt });
  const dark = (k: number) => mix(c[2], c[3], k);
  const pale = (k: number) => mix(c[2], c[1], k);
  const at = (from: number, ...marks: string[]) => (level >= from ? marks.join('') : '');
  const craters = (list: [number, number, number][], k: number) => list.map(([lat, lon, q]) => spot(d(10), lat, lon, q, dark(k)) + at(3, spot(d(10), lat - q * 0.16, lon + q * 0.2, q * 0.76, pale(0.15)))).join('');
  switch (body) {
    case 'sun': return at(2, spot(d(0), 22, -24, 5, dark(0.35), 0.6), spot(d(0), -18, 22, 7, dark(0.35), 0.6)) + at(3, spot(d(0), 18, -12, 3, dark(0.4), 0.6), spot(d(0), -24, 36, 4, dark(0.4), 0.6), spot(d(0), 2, 48, 3, dark(0.4), 0.5));
    case 'mercury': return at(1, craters([[16, -20, 20], [-28, 16, 13]], 0.5)) + at(2, craters([[2, 38, 9], [44, 24, 8], [-14, -44, 8]], 0.4)) + at(3, craters([[-46, -20, 6], [30, 50, 5], [-8, 6, 5], [52, -30, 5]], 0.4));
    case 'venus': return roll(-16, at(1, band(d(20), -8, 16, pale(0.75), 0.8)) + at(2, band(d(20), 36, 50, pale(0.6), 0.6), band(d(20), -44, -30, pale(0.6), 0.6)) + at(3, band(d(20), 22, 27, dark(0.3), 0.5), band(d(20), -18, -14, dark(0.3), 0.5), band(d(20), 60, 80, dark(0.25), 0.5)));
    case 'earth': return at(1, `<path d="${EARTH_LAND}" fill="${graded('#5f9468', tune().pSaturation, tune().pBrightness)}"/>`) + at(2, spot(d(22), 90, 0, 17, '#dcebf2', 0.85)) + at(3, roll(-14, band(d(22), 44, 49, '#dcebf2', 0.3) + band(d(22), 2, 7, '#dcebf2', 0.28) + band(d(22), -38, -32, '#dcebf2', 0.3)));
    case 'mars': return roll(-14, at(1, band(d(14), -34, -6, dark(0.55), 0.75), spot(d(14), 90, 0, 26, mix(c[1], c[0], 0.45), 0.9)) + at(2, spot(d(14), 24, 26, 10, dark(0.5), 0.8), spot(d(14), 24, 26, 5, pale(0.4), 0.8)) + at(3, spot(d(14), -50, 10, 7, dark(0.7), 0.7), spot(d(14), 6, -34, 6, dark(0.4), 0.8), spot(d(14), -20, 44, 8, dark(0.75), 0.6), spot(d(14), 40, -24, 4, dark(0.4), 0.7)));
    case 'jupiter': return roll(-16, at(1, band(d(13), 8, 24, c[3], 0.55), band(d(13), -30, -10, c[3], 0.62)) + at(2, band(d(13), 52, 89, c[3], 0.4), band(d(13), 34, 40, c[3], 0.35), band(d(13), -48, -42, c[3], 0.4)) + at(3, band(d(13), -2, 3, pale(0.9), 0.6), band(d(13), 28, 31, pale(0.9), 0.6), band(d(13), -37, -34, pale(0.9), 0.6), band(d(13), -70, -60, c[3], 0.4))
      + at(3, spot(d(13), -28, 2, 17, pale(0.9), 0.9)) + at(1, spot(d(13), -28, 2, 13, mix(c[2], '#b5402a', 0.85))) + at(3, spot(d(13), -40, 40, 4, pale(0.9), 0.8), spot(d(13), -42, 28, 3, pale(0.9), 0.8)));
    case 'saturn': return roll(-18, at(1, band(d(16), 14, 34, c[3], 0.35)) + at(2, band(d(16), -20, -6, c[3], 0.28), band(d(16), 52, 89, c[3], 0.3)) + at(3, band(d(16), 2, 8, pale(0.8), 0.6), band(d(16), 40, 44, pale(0.8), 0.6)));
    case 'uranus': return roll(-74, at(2, spot(d(16), 90, 0, 42, pale(0.8), 0.6)) + at(3, band(d(16), 18, 24, pale(0.8), 0.5), band(d(16), -14, -8, dark(0.4), 0.5)));
    case 'neptune': return roll(-14, at(2, band(d(14), 34, 48, pale(0.5), 0.5), band(d(14), -44, -30, dark(0.4), 0.5)) + at(1, spot(d(14), 6, -8, 21, dark(0.7))) + at(3, spot(d(14), 4, -10, 13, dark(0.95)), band(d(14), -24, -21, pale(0.9), 0.5), spot(d(14), -36, 24, 7, dark(0.8))));
    case 'pluto': return at(2, roll(-18, band(d(12), -80, -44, dark(0.5), 0.7))) + at(1, spot(d(10), -6, 14, 38, pale(0.8), 0.8)) + at(3, craters([[36, -30, 9], [14, -48, 7], [52, 10, 6]], 0.35));
    case 'moon': {
      const seas = (list: [number, number, number][], k: number) => `<g opacity=".85">${list.map(([lat, lon, q]) => spot(d(0), lat, lon, q, dark(k))).join('')}</g>`;
      return at(1, seas([[31, -18, 21], [25, 19, 14], [6, 31, 16], [-2, -44, 18]], 0.45)) + at(2, seas([[16, 59, 9], [-20, -20, 11], [-8, 50, 10]], 0.4), spot(d(0), -43, -11, 5, c[0], 0.8))
        + at(3, craters([[-30, 22, 6], [-56, 20, 6], [-50, -40, 6], [58, 10, 6], [10, -20, 4]], 0.35));
    }
    default: return '';
  }
}

/** The near and the far half of a ring, to be drawn over and under the disc. */
function halfRing(body: string, near: boolean): string {
  if (body === 'saturn') {
    const y = near ? C - 0.35 : C; // the halves overlap a little: no seam between them
    const half = (out: number, inn: number, fill: string) =>
      `<path d="M${C - out} ${y}A${out} ${num(out * 0.28)} 0 0 ${near ? 0 : 1} ${C + out} ${y}H${C + inn}A${inn} ${num(inn * 0.28)} 0 0 ${near ? 1 : 0} ${C - inn} ${y}Z" fill="${fill}"/>`;
    const gap = tune().pDetail >= 2 ? half(26.9, 25.9, INK) : '';
    return roll(-18, half(30.2 + tune().pEdge * 0.8, 21.4 - tune().pEdge * 0.8, edgeOf(rampOf('saturn'), tune().pEdgeDark, tune().pEdgeBright)) + half(30.2, 21.4, 'url(#ring)') + gap);
  }
  if (body === 'uranus') {
    const line = (stroke: string, w: number) => `<path d="M3 ${C}A29 7 0 0 ${near ? 0 : 1} 61 ${C}" fill="none" stroke="${stroke}" stroke-width="${w}"/>`;
    return roll(-74, line(edgeOf(rampOf('uranus'), tune().pEdgeDark, tune().pEdgeBright), 2 + tune().pEdge * 1.8) + line('url(#ring)', 2));
  }
  return '';
}

function bodySvg(body: string, phase: number): string {
  const t = tune();
  const c = rampOf(body);
  const at = `cx="${num(0.5 + 0.256 * Math.cos(t.angle * RAD))}" cy="${num(0.5 + 0.256 * Math.sin(t.angle * RAD))}"`;
  const r = DISC[body] ?? 22;
  const disc = (fill: string, opacity = 1) => `<circle cx="${C}" cy="${C}" r="${r}" fill="${fill}" opacity="${opacity}"/>`;
  const defs = `<linearGradient id="base" x1=".1" y1="0" x2=".8" y2="1">${stop(0, mix(c[2], c[1], 0.3))}${stop(1, mix(c[2], c[1], 0.08))}</linearGradient>`
    // the whole ball turns: the shade starts near the lit side and grows slowly, the limb closes it all around
    + `<radialGradient id="shade" ${at} r=".84">${eased(body === 'sun' ? c[3] : mix(c[3], c[4], t.pShadeDark), t.pShadeStart, 1, t.pShade)}</radialGradient>`
    + `<radialGradient id="limb">${eased(c[3], t.pLimbStart, 1, t.pLimb)}</radialGradient>`
    + `<radialGradient id="light" ${at} r="${t.pLightSize}">${stop(0, mix(c[1], c[0], 0.4), t.pLight)}${stop(0.3, c[1], num(t.pLight * 0.64))}${stop(0.65, c[1], num(t.pLight * 0.21))}${stop(1, c[1], 0)}</radialGradient>`
    + (body === 'saturn' ? `<linearGradient id="ring" gradientUnits="userSpaceOnUse" x1="2" y1="0" x2="62" y2="0">${stop(0, mix(c[2], c[1], 0.8))}${stop(0.55, c[2])}${stop(1, c[3])}</linearGradient>` : '')
    + (body === 'uranus' ? `<linearGradient id="ring" x1="0" y1="0" x2=".6" y2="1">${stop(0, mix(c[1], c[0], 0.3))}${stop(1, c[3])}</linearGradient>` : '')
    + `<radialGradient id="rim" cx="${num(0.5 + 0.05 * Math.cos(t.angle * RAD))}" cy="${num(0.5 + 0.05 * Math.sin(t.angle * RAD))}" r=".55">${stop(0.93, '#9fd4f2', 0)}${stop(0.985, '#9fd4f2', t.pRim)}${stop(1, '#9fd4f2', t.pRim)}</radialGradient>`
    + (t.pTexture ? `<filter id="grain" filterUnits="userSpaceOnUse" x="0" y="0" width="64" height="64" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${GAS.has(body) ? '.025 .22' : '.11'}" numOctaves="3" seed="7"/><feColorMatrix type="matrix" values="${[1, 3, 5].map((i) => `0 0 0 0 ${num(parseInt(c[3].slice(i, i + 2), 16) / 255)}`).join(' ')} ${num(2.6 * t.pTexture)} 0 0 0 ${num(-1.05 * t.pTexture)}"/></filter>` : '')
    + `<clipPath id="disc"><circle cx="${C}" cy="${C}" r="${r}"/></clipPath>`;
  let out = (t.pEdge ? `<circle cx="${C}" cy="${C}" r="${num(r + t.pEdge / 2 - 0.2)}" fill="none" stroke="${edgeOf(c, t.pEdgeDark, t.pEdgeBright)}" stroke-width="${num(t.pEdge + 0.4)}"/>` : '') + disc('url(#base)', t.pFill) + `<g clip-path="url(#disc)">${sign(body, r, c, t.pDetail)}${t.pTexture ? roll(-15, '<rect width="64" height="64" filter="url(#grain)"/>') : ''}</g>`;
  if (body === 'moon') {
    const k = Math.cos(phase * RAD); // 1 new, -1 full: the terminator's horizontal radius
    const waxing = phase < 180;
    out += disc('url(#light)', 0.5) + disc('url(#shade)', 0.6) + disc('url(#limb)')
      + `<path d="M${C} ${C - r}A${r} ${r} 0 0 ${waxing ? 0 : 1} ${C} ${C + r}A${num(Math.abs(k) * r)} ${r} 0 0 ${k > 0 === waxing ? 0 : 1} ${C} ${C - r}Z" fill="#161a2b" opacity=".93"/>`;
  } else out += disc('url(#light)') + disc('url(#shade)') + disc('url(#limb)') + (t.pRim && body !== 'sun' ? disc('url(#rim)') : '');
  return svg(halfRing(body, false) + out + halfRing(body, true), 64, 256, defs);
}

const drawn = new WeakMap<Tune, Map<string, string>>();

/** A body as the address of an SVG image; the Moon at a phase angle (0 new, 180 full; waxing lit on the right), in 5° steps. */
export function bodyUrl(body: string, phase = 180): string {
  const p = body === 'moon' ? (((Math.round(phase / 5) * 5) % 360) + 360) % 360 : 0;
  const key = `${body}:${p}`;
  let urls = drawn.get(tune());
  if (!urls) drawn.set(tune(), (urls = new Map()));
  let url = urls.get(key);
  if (!url) urls.set(key, (url = svgUrl(bodySvg(body, p))));
  return url;
}

function drawBody(g: CanvasRenderingContext2D, x: number, y: number, body: string, disc: number, phase: number, repaint?: () => void): void {
  const size = (64 * disc) / (DISC[body] ?? 22);
  drawSvg(g, bodyUrl(body, phase), x - size / 2, y - size / 2, size, repaint);
}

/** A planet on a canvas, centred at a point; `r` is the same for all, each body takes its own share of it. */
export function drawPlanet(g: CanvasRenderingContext2D, x: number, y: number, body: string, r: number, repaint?: () => void): void {
  drawBody(g, x, y, body, r * (SIZE[body] ?? 0.8), 180, repaint);
}

/** The Moon on a canvas as it looks at a phase angle; `r` is the radius of its disc. */
export function drawMoon(g: CanvasRenderingContext2D, x: number, y: number, r: number, phase: number, repaint?: () => void): void {
  drawBody(g, x, y, 'moon', r, phase, repaint);
}

/** The radius of the disc inside `iconTexture`, as a share of the texture's side. */
export function discRadius(body: string): number {
  return body === 'moon' ? 0.3 : ((body === 'sun' ? 7.5 : 8) * (SIZE[body] ?? 0.8)) / 32;
}

/** A body on a transparent square, as a texture (cached; the Moon by its phase in 10° steps). It fills in once loaded. */
const cache = new Map<string, THREE.CanvasTexture>();
export function iconTexture(body: string, phase = 180): THREE.CanvasTexture {
  const step = Math.round(phase / 10) * 10;
  const key = body === 'moon' ? `moon:${step}` : body;
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  const paint = () => whenLoaded(withoutEdge(() => bodyUrl(body, step)), () => {
    g.clearRect(0, 0, S, S);
    withoutEdge(() => drawBody(g, S / 2, S / 2, body, discRadius(body) * S, step));
    tex.needsUpdate = true;
  });
  paint();
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  cache.set(key, tex);
  return tex;
}

/** A small flat star: a four-pointed spark with a soft halo. */
export function starTexture(): THREE.CanvasTexture {
  const hit = cache.get('star');
  if (hit) return hit;
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const h = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  h.addColorStop(0, 'rgba(255,255,255,0.5)');
  h.addColorStop(0.3, 'rgba(255,255,255,0.08)');
  h.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = h;
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#ffffff';
  g.beginPath();
  const m = S / 2;
  g.moveTo(m, m - 20);
  g.quadraticCurveTo(m, m, m + 20, m);
  g.quadraticCurveTo(m, m, m, m + 20);
  g.quadraticCurveTo(m, m, m - 20, m);
  g.quadraticCurveTo(m, m, m, m - 20);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set('star', tex);
  return tex;
}
