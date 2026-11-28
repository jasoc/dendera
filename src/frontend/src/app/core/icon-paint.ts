import { tune } from './icon-tune';

/**
 * The paint of Dendera's icons: every icon is an SVG made of these shapes, with no DOM and no canvas. Flat materials lit
 * from the upper left: a faint light and shade that follow the outline and stop before the middle, a hairline of light
 * on top, a thin cold back light below, and a dark edge. A few notches, joints and screws hint at a mechanism, no more.
 *
 * Markup refers to a material as `~gold.l`: `svg` turns that into an id and writes only the gradients and filters in use.
 */
export type Ramp = [light: string, bright: string, base: string, shade: string, edge: string];

const RAMPS = {
  gold: ['#fff3cf', '#f5d06e', '#ce9635', '#794817', '#2c190b'],
  amber: ['#ffe9bd', '#f9bd52', '#e08125', '#8b3a17', '#35140a'],
  ember: ['#ffd5c2', '#f48866', '#d04631', '#7b1d25', '#310b14'],
  rose: ['#ffe2ec', '#f39cbf', '#d25a8e', '#78295b', '#321231'],
  violet: ['#ebe0ff', '#b69cf2', '#7c59d0', '#412b84', '#1a1239'],
  indigo: ['#dde4ff', '#8ca0ee', '#5063ca', '#2a3178', '#111633'],
  azure: ['#dcf0ff', '#7cbcf0', '#3c80d0', '#1d4487', '#0c1c3a'],
  cyan: ['#e2fbff', '#86e2e9', '#37adc3', '#185f75', '#0a2631'],
  teal: ['#dcfbf0', '#76debf', '#31a088', '#165855', '#0a2627'],
  leaf: ['#f1fbd6', '#b4da71', '#6ba241', '#305c2a', '#142614'],
  ivory: ['#ffffff', '#f6efe0', '#d7cab0', '#887764', '#332b24'],
  steel: ['#f4f9ff', '#bacad6', '#75889a', '#3c4b5c', '#151d27'],
  sun: ['#fffbe6', '#ffe48e', '#fcb136', '#dc691b', '#5c220a'],
  night: ['#8590c4', '#4a5698', '#2b3261', '#171b3a', '#0a0c1c'],
} satisfies Record<string, Ramp>;
export type Material = keyof typeof RAMPS;

/** Slots, joints and gaps. */
export const INK = '#07080c';

/** The back light: violet behind cold materials, cyan behind warm ones. */
const COLD = new Set<string>(['violet', 'indigo', 'azure', 'cyan', 'teal', 'night', 'steel']);

export const num = (v: number) => +v.toFixed(2);

export function mix(a: string, b: string, k: number): string {
  return '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
}

/** A colour made livelier or greyer, brighter or darker (1 = as it is). */
export function graded(hex: string, saturation: number, brightness: number): string {
  if (saturation === 1 && brightness === 1) return hex;
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const grey = v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11;
  const out = v.map((c) => Math.round(Math.max(0, Math.min(255, (grey + (c - grey) * saturation) * brightness))));
  return '#' + out.map((c) => c.toString(16).padStart(2, '0')).join('');
}
export const gradeRamp = (c: Ramp, saturation: number, brightness: number) => c.map((h) => graded(h, saturation, brightness)) as Ramp;

const luma = (hex: string) => (parseInt(hex.slice(1, 3), 16) * 0.3 + parseInt(hex.slice(3, 5), 16) * 0.59 + parseInt(hex.slice(5, 7), 16) * 0.11) / 255;

/** A colour as a tone of another ramp, by its lightness. */
function toned(hex: string, into: Ramp): string {
  const l = luma(hex);
  const scale = [...into].reverse().map((h) => ({ h, l: luma(h) }));
  const k = scale.findIndex((x) => x.l >= l);
  if (k <= 0) return scale[k < 0 ? scale.length - 1 : 0].h;
  const [a, b] = [scale[k - 1], scale[k]];
  return mix(a.h, b.h, (l - a.l) / (b.l - a.l || 1));
}

/** A material as this icon paints it: in its own colour, or in the tones of the icon's main material. */
function ramp(m: Material, main: Material): Ramp {
  const t = tune();
  const own = RAMPS[m] as Ramp;
  const c = t.mono && m !== main ? (own.map((h) => mix(h, toned(h, RAMPS[main] as Ramp), t.mono)) as Ramp) : own;
  return gradeRamp(c, t.saturation, t.brightness);
}

/** The edge of a piece: its shade, greyed and darkened, so it shows on the dark interface without colouring the outline. */
export const edgeOf = (c: Ramp, dark = tune().edgeDark, bright = tune().edgeBright) => mix(mix(c[3], '#1a2029', dark), c[1], bright);

export const stop = (offset: number, color: string, opacity?: number) =>
  `<stop offset="${offset}" stop-color="${color}"${opacity === undefined ? '' : ` stop-opacity="${opacity}"`}/>`;

/** The relief of a piece, by its size: x large, y medium, z small. */
function relief(id: string, material: Material, c: Ramp, size: 'x' | 'y' | 'z'): string {
  const t = tune();
  const [ux, uy] = [Math.cos((t.angle * Math.PI) / 180), Math.sin((t.angle * Math.PI) / 180)];
  const m = { x: 1, y: 0.58, z: 0.34 }[size];
  const fine = Math.max(m, 0.7);
  const inner = (toward: number, blur: number, color: string, opacity: number, out: string) =>
    `<feOffset in="inv" dx="${num(ux * toward)}" dy="${num(uy * toward)}" result="o"/><feGaussianBlur in="o" stdDeviation="${num(blur)}" result="b"/><feFlood flood-color="${color}" flood-opacity="${opacity}"/>`
    + `<feComposite in2="b" operator="in"/><feComposite in2="SourceAlpha" operator="in" result="${out}"/>`;
  // The seams: contours of the blurred outline, so they run parallel to the edge of any shape.
  const contour = (blur: number, opacity: number, out: string) => !opacity || size === 'z' ? '' : `<feGaussianBlur in="SourceAlpha" stdDeviation="${num(blur)}" result="d"/>`
    + `<feComponentTransfer in="d" result="e"><feFuncA type="table" tableValues="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0"/></feComponentTransfer>`
    + `<feFlood flood-color="${c[4]}" flood-opacity="${num(opacity)}"/><feComposite in2="e" operator="in" result="${out}"/>`;
  const seam = contour(size === 'x' ? 2 : 1.15, t.seam, 'g') + contour(size === 'x' ? 3.4 : 1.9, t.seam2, 'g2');
  const gloss = !t.gloss ? '' : `<feGaussianBlur in="SourceAlpha" stdDeviation="${num(1.7 * fine)}" result="h0"/><feSpecularLighting in="h0" surfaceScale="${num(3.4 * fine)}" specularConstant="${num(t.gloss)}" specularExponent="20" lighting-color="${c[0]}" result="sp">`
    + `<feDistantLight azimuth="${t.angle}" elevation="46"/></feSpecularLighting><feComposite in="sp" in2="SourceAlpha" operator="in" result="sp"/>`;
  const brushed = !t.brushed ? '' : `<feTurbulence type="fractalNoise" baseFrequency=".02 1.3" numOctaves="3" seed="4" result="n"/>`
    + `<feColorMatrix in="n" type="matrix" values="0 0 0 0 0.03  0 0 0 0 0.03  0 0 0 0 0.05  ${num(2.2 * t.brushed)} 0 0 0 ${num(-0.95 * t.brushed)}" result="n2"/><feComposite in="n2" in2="SourceAlpha" operator="in" result="br"/>`;
  const layers = ['SourceGraphic', brushed && 'br', 'l', 's', seam && t.seam2 ? 'g2' : '', seam && t.seam ? 'g' : '', gloss && 'sp', 'r', 'h'].filter(Boolean);
  return `<filter id="${id}" filterUnits="userSpaceOnUse" x="-6" y="-6" width="60" height="60" color-interpolation-filters="sRGB">`
    + `<feComponentTransfer in="SourceAlpha" result="inv"><feFuncA type="table" tableValues="1 0"/></feComponentTransfer>`
    + inner(4.12 * m * t.shadeReach, 3 * m * t.shadeReach * t.shadeSoft, c[4], t.shade, 's')
    + inner(-3.28 * m * t.lightReach, 2.4 * m * t.lightReach, c[1], t.light, 'l')
    + inner(1.03 * fine, 0.35, COLD.has(material) ? '#b58cff' : '#7fd9f0', num(t.rim * (size === 'z' ? 0.55 : 1)), 'r')
    + inner(-0.96 * fine, 0.3, c[0], t.hair, 'h')
    + seam + gloss + brushed
    + `<feMerge>${layers.map((l) => `<feMergeNode in="${l}"/>`).join('')}</feMerge></filter>`;
}

const NEUTRAL = new Set<string>(['ivory', 'steel', 'night']);

/** The material most of an icon is made of: large pieces weigh more, neutral ones less, the first wins a tie. */
function mainOf(body: string): Material {
  const count = new Map<Material, number>();
  for (const [, m, size] of body.matchAll(/~([a-z]+)\.([xyz])/g)) {
    count.set(m as Material, (count.get(m as Material) ?? 0) + { x: 10, y: 2, z: 1 }[size as 'x' | 'y' | 'z'] * (NEUTRAL.has(m) ? 0.3 : 1));
  }
  return [...count].reduce((a, b) => (b[1] > a[1] ? b : a), ['steel', 0] as [Material, number])[0];
}

/** The whole picture. An icon is always used as an image of its own, so its ids cannot meet another icon's. */
export function svg(body: string, side: number, pixels: number, defs = ''): string {
  const t = tune();
  const main = mainOf(body);
  const used = new Map<string, string>();
  if (t.fill < 1) body = body.replace(/fill="url\(#~([a-z]+)\.l\)"(?! fill-opacity)/g, `$& fill-opacity="${t.fill}"`);
  const plain = !(t.shade || t.light || t.hair || t.rim || t.gloss || t.brushed || t.seam || t.seam2);
  const markup = (plain ? body.replace(/ filter="url\(#~[^"]*"/g, '') : body).replace(/~([a-z]+)\.([a-z0-9])/g, (_, name: Material, kind: string) => {
    const id = `${name}-${kind}`;
    const c = ramp(name, main);
    if (kind === 'e') return edgeOf(c);
    if (/\d/.test(kind)) return c[+kind];
    if (!used.has(id)) {
      const stops = stop(0, mix(c[2], c[1], Math.min(1, 0.2 + 0.22 * t.contrast))) + stop(0.5, mix(c[2], c[1], 0.2)) + stop(1, mix(c[2], c[3], Math.min(1, 0.1 * t.contrast)));
      const a = (t.angle * Math.PI) / 180;
      const ends = (centre: number, r: number) => `x1="${num(centre + r * Math.cos(a))}" y1="${num(centre + r * Math.sin(a))}" x2="${num(centre - r * Math.cos(a))}" y2="${num(centre - r * Math.sin(a))}"`;
      used.set(id, kind === 'l' ? `<linearGradient id="${id}" ${ends(0.5, 0.6)}>${stops}</linearGradient>`
        : kind === 'u' ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" ${ends(24, 27)}>${stops}</linearGradient>`
        : relief(id, name, c, kind as 'x' | 'y' | 'z'));
    }
    return id;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" width="${pixels}" height="${pixels}"><defs>${[...used.values()].join('')}${defs}</defs>${markup}</svg>`;
}

/** An icon of the pack: its medallion and its shadow, when the profile has them. */
export function icon(body: string): string {
  const t = tune();
  const m = mainOf(body);
  const inside = t.plate
    ? orb(24, 24, 20.5, 'night', 'x') + ring(24, 24, 21, 4, m === 'night' ? 'gold' : m) + `<g transform="translate(24 24) scale(.64) translate(-24 -24)">${body}</g>`
    : body;
  if (!t.shadow) return svg(inside, 48, 96);
  return svg(`<g filter="url(#cast)">${inside}</g>`, 48, 96, `<filter id="cast" filterUnits="userSpaceOnUse" x="-6" y="-6" width="60" height="60"><feDropShadow dx="${num(-1.4 * Math.cos((t.angle * Math.PI) / 180))}" dy="${num(-1.4 * Math.sin((t.angle * Math.PI) / 180))}" stdDeviation="1.1" flood-color="#000" flood-opacity="${num(t.shadow)}"/></filter>`);
}

/** An SVG as the address of an image. */
export const svgUrl = (markup: string) => 'data:image/svg+xml,' + encodeURIComponent(markup);

// ---- geometry (48×48 grid) ----
export type Point = [number, number];
export const pt = (x: number, y: number, r: number, deg: number): Point => [num(x + r * Math.cos((deg * Math.PI) / 180)), num(y + r * Math.sin((deg * Math.PI) / 180))];
export const circ = (x: number, y: number, r: number) =>
  `M${num(x - r)} ${num(y)}A${num(r)} ${num(r)} 0 1 1 ${num(x + r)} ${num(y)}A${num(r)} ${num(r)} 0 1 1 ${num(x - r)} ${num(y)}Z`;
export const arc = (x: number, y: number, r: number, from: number, to: number) =>
  `M${pt(x, y, r, from)}A${r} ${r} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${pt(x, y, r, to)}`;
export function ell(x: number, y: number, a: number, b: number, turn = 0): string {
  const dx = a * Math.cos((turn * Math.PI) / 180);
  const dy = a * Math.sin((turn * Math.PI) / 180);
  return `M${num(x - dx)} ${num(y - dy)}A${a} ${b} ${turn} 1 1 ${num(x + dx)} ${num(y + dy)}A${a} ${b} ${turn} 1 1 ${num(x - dx)} ${num(y - dy)}Z`;
}
export const hex = (x: number, y: number, r: number) => 'M' + [0, 1, 2, 3, 4, 5].map((i) => pt(x, y, r, i * 60 - 90)).join('L') + 'Z';
export const box = (x: number, y: number, w: number, h: number, r = 2) =>
  `M${x + r} ${y}h${num(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${num(h - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${r}h${num(2 * r - w)}a${r} ${r} 0 0 1 ${-r} ${-r}v${num(2 * r - h)}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
export function spark(x: number, y: number, r: number, waist = 0.16): string {
  const q = r * waist;
  return `M${num(x)} ${num(y - r)}Q${num(x + q)} ${num(y - q)} ${num(x + r)} ${num(y)}Q${num(x + q)} ${num(y + q)} ${num(x)} ${num(y + r)}Q${num(x - q)} ${num(y + q)} ${num(x - r)} ${num(y)}Q${num(x - q)} ${num(y - q)} ${num(x)} ${num(y - r)}Z`;
}
export const drop = (x: number, y: number, r: number) =>
  `M${num(x)} ${num(y - r * 1.9)}C${num(x + r * 0.35)} ${num(y - r * 1.25)} ${num(x + r)} ${num(y - r * 0.6)} ${num(x + r)} ${num(y)}A${num(r)} ${num(r)} 0 0 1 ${num(x - r)} ${num(y)}C${num(x - r)} ${num(y - r * 0.6)} ${num(x - r * 0.35)} ${num(y - r * 1.25)} ${num(x)} ${num(y - r * 1.9)}Z`;
/** A circle minus a circle, open toward `deg`. */
export function crescent(x: number, y: number, r: number, deg = -30): string {
  const q = r * 0.82;
  const d = r * 0.46;
  const t = (Math.acos((r * r + d * d - q * q) / (2 * r * d)) * 180) / Math.PI;
  const a = pt(x, y, r, deg + t);
  return `M${a}A${num(r)} ${num(r)} 0 1 1 ${pt(x, y, r, deg - t)}A${num(q)} ${num(q)} 0 1 0 ${a}Z`;
}
export function cloud(x: number, y: number, s: number): string {
  const f = (v: number) => num(v * s);
  return `M${num(x - 12 * s)} ${num(y + 9 * s)}a${f(7.5)} ${f(7.5)} 0 0 1 ${f(-0.8)} ${f(-14.9)}a${f(11)} ${f(11)} 0 0 1 ${f(21.2)} ${f(-2.6)}a${f(8.8)} ${f(8.8)} 0 0 1 ${f(4.6)} ${f(17.5)}Z`;
}
/** A toothed wheel; with `hole` it is a ring (fill it with `evenodd`). */
export function gear(x: number, y: number, r: number, teeth: number, height: number, hole = 0): string {
  const step = 360 / teeth;
  let d = '';
  for (let i = 0; i < teeth; i++) {
    const corners = [[-0.27, r], [-0.17, r + height], [0.17, r + height], [0.27, r]];
    d += corners.map(([t, q], k) => (i || k ? 'L' : 'M') + pt(x, y, q, (i + t) * step).join(' ')).join('');
    d += `A${r} ${r} 0 0 1 ${pt(x, y, r, (i + 0.73) * step).join(' ')}`;
  }
  return d + 'Z' + (hole ? circ(x, y, hole) : '');
}

// ---- painted pieces ----
/** The smaller side of a path's box, from its end points (enough to choose a relief). */
function span(d: string): number {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+/g) ?? [];
  const args: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, A: 7, Z: 0 };
  const xs: number[] = [];
  const ys: number[] = [];
  let [i, x, y, c] = [0, 0, 0, 'M'] as [number, number, number, string];
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) c = tokens[i++];
    const up = c.toUpperCase();
    const n = args[up];
    if (!n) continue;
    const a = tokens.slice(i, (i += n)).map(Number);
    const [ox, oy] = c === up ? [0, 0] : [x, y];
    if (up === 'H') x = ox + a[0];
    else if (up === 'V') y = oy + a[0];
    else [x, y] = [ox + a[n - 2], oy + a[n - 1]];
    xs.push(x);
    ys.push(y);
  }
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  return Math.min(w || h, h || w);
}
const sizeOf = (v: number) => (v > 17 ? 'x' : v > 9 ? 'y' : 'z');

/** A filled piece. */
export function shape(d: string, m: Material, attrs = '', size: string = sizeOf(Math.max(span(d), d.includes('A') ? 14 : 0))): string {
  return `<path d="${d}" fill="none" stroke="~${m}.e" stroke-width="${num(tune().edge * 2)}" stroke-linejoin="round"/><path d="${d}" fill="url(#~${m}.l)" fill-opacity="${tune().fill}" filter="url(#~${m}.${size})" ${attrs}/>`;
}
/** A plain ball. */
export function orb(x: number, y: number, r: number, m: Material, size = 'y'): string {
  const at = `cx="${num(x)}" cy="${num(y)}" r="${num(r)}"`;
  return `<circle ${at} fill="none" stroke="~${m}.e" stroke-width="${num(tune().edge * 2)}"/><circle ${at} fill="url(#~${m}.l)" fill-opacity="${tune().fill}" filter="url(#~${m}.${size})"/>`;
}
/** A ball or a dial; a small one is a screw, with its slot. */
export function ball(x: number, y: number, r: number, m: Material): string {
  const slot = r >= 2.4 && r < 5.2
    ? `<path d="M${num(x - r * 0.5)} ${num(y + r * 0.5)}L${num(x + r * 0.5)} ${num(y - r * 0.5)}" stroke="${INK}" stroke-opacity="${tune().slots}" stroke-width="${num(r * 0.26)}" stroke-linecap="round"/>`
    : '';
  return orb(x, y, r, m, sizeOf(r * 2)) + slot;
}
/** A pipe along a path; `joints` cuts it in segments. */
export function tube(d: string, w: number, m: Material, cap = 'round', joints = w >= 4.4): string {
  const at = `d="${d}" fill="none" stroke-linecap="${cap}" stroke-linejoin="round"`;
  return `<path ${at} stroke="~${m}.e" stroke-width="${num(w + tune().edge * 2)}"/><path ${at} stroke="url(#~${m}.u)" stroke-opacity="${tune().fill}" stroke-width="${w}" filter="url(#~${m}.${w > 7 ? 'y' : 'z'})"/>`
    + (joints ? `<path d="${d}" fill="none" stroke="${INK}" stroke-opacity="${tune().joints}" stroke-width="${num(w)}" stroke-dasharray=".8 ${num(w * tune().jointGap)}" stroke-dashoffset="${num((-w * tune().jointGap) / 2)}"/>` : '');
}
/** A machined bezel: a ring with notches, rivets or teeth. */
export function ring(x: number, y: number, r: number, w: number, m: Material): string {
  const { notches, notchInk, rivets, ringTeeth } = tune();
  const outline = ringTeeth ? gear(x, y, num(r + w / 2 - ringTeeth / 2), 16, ringTeeth, r - w / 2) : circ(x, y, r + w / 2) + circ(x, y, r - w / 2);
  const studs = Array.from({ length: rivets }, (_, i) => {
    const [cx, cy] = pt(x, y, r, ((i + 0.5) * 360) / rivets);
    return `<circle cx="${cx}" cy="${cy}" r="${num(w * 0.22)}" fill="~${m}.0" stroke="${INK}" stroke-width=".5" stroke-opacity=".7"/>`;
  }).join('');
  return shape(outline, m, 'fill-rule="evenodd"', w > 5 ? 'y' : 'z')
    + (notches ? `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${INK}" stroke-opacity="${notchInk}" stroke-width="${num(w * 0.5)}" stroke-dasharray=".8 ${num((2 * Math.PI * r) / notches - 0.8)}" stroke-dashoffset=".4"/>` : '')
    + studs;
}
/** A dark recess, without relief. */
export const well = (d: string, m: Material) => `<path d="${d}" fill="~${m}.4"/>`;
export const turn = (deg: number, body: string, x = 24, y = 24) => `<g transform="rotate(${num(deg)} ${x} ${y})">${body}</g>`;

// ---- images ----
interface Picture { img: HTMLImageElement; waiting: Set<() => void>; stamps: Map<number, HTMLCanvasElement> }
const pictures = new Map<string, Picture>();

function picture(url: string): Picture {
  let p = pictures.get(url);
  if (!p) {
    const made: Picture = (p = { img: new Image(), waiting: new Set(), stamps: new Map() });
    made.img.onload = () => {
      for (const then of made.waiting) then();
      made.waiting.clear();
    };
    made.img.src = url;
    pictures.set(url, made);
  }
  return p;
}

function scaled(source: CanvasImageSource, side: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = side;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, side, side);
  return c;
}

/** Calls back once the image is loaded (at once if it already is). */
export function whenLoaded(url: string, then: () => void): void {
  const p = picture(url);
  if (p.img.complete && p.img.naturalWidth) then();
  else p.waiting.add(then);
}

/** Drops the images of the previous values, so a long session at the sliders does not keep thousands of them. */
export function forgetPictures(): void {
  for (const [url, p] of pictures) if (!p.waiting.size) pictures.delete(url);
}

/**
 * Draws an SVG on a canvas, once it has loaded: until then it draws nothing and calls `repaint` when it is ready. The
 * vector is painted once per size and then stamped, so a canvas can redraw it at every frame.
 */
export function drawSvg(g: CanvasRenderingContext2D, url: string, x: number, y: number, size: number, repaint?: () => void): void {
  const p = picture(url);
  if (!p.img.complete || !p.img.naturalWidth) {
    if (repaint) p.waiting.add(repaint);
    return;
  }
  const px = Math.max(1, Math.round(size * Math.abs(g.getTransform().a || 1)));
  let stamp = p.stamps.get(px);
  if (!stamp) {
    // Painted larger and halved down to size: the hairlines of the relief would break up if painted at 20 px.
    let side = px * (px < 64 ? 4 : px < 160 ? 2 : 1);
    stamp = scaled(p.img, side);
    while (side > px) stamp = scaled(stamp, (side /= 2));
    p.stamps.set(px, stamp);
  }
  g.drawImage(stamp, x, y, size, size);
}
