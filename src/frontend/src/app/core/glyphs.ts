import { SCHOOL_COLORS, visualOf } from './visuals';

/**
 * Dendera's own icon pack, in the manner of the planet icons (`sky-icons.ts`): flat shapes of one colour, lit from the
 * upper left and shaded toward the lower right. One glyph for every school, influence, signal kind and 3D overlay.
 * A glyph is SVG markup on a 24×24 grid painted with `currentColor`; `glyphUrl` turns it into a coloured image, used
 * by `<app-glyph>` and by the timeline's canvas.
 */

// ---- small drawing helpers ----
const dot = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
const ring = (x: number, y: number, r: number, w = 1.8) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke-width="${w}"/>`;
const line = (d: string, w = 2) => `<path d="${d}" fill="none" stroke-width="${w}"/>`;
const solid = (d: string) => `<path d="${d}" fill="currentColor" stroke="none"/>`;
const soft = (d: string) => `<path d="${d}" fill="currentColor" stroke="none" opacity=".4"/>`;
const spark = (x: number, y: number, r: number) => solid(`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`);
const drop = (x: number, y: number, r: number) => solid(`M${x} ${y - r * 1.7}C${x + r * 0.5} ${y - r * 0.9} ${x + r} ${y - r * 0.4} ${x + r} ${y + r * 0.2}A${r} ${r} 0 0 1 ${x - r} ${y + r * 0.2}C${x - r} ${y - r * 0.4} ${x - r * 0.5} ${y - r * 0.9} ${x} ${y - r * 1.7}Z`);
const crescent = (x: number, y: number, r: number) => solid(`M${x + r * 0.35} ${y - r}A${r} ${r} 0 1 0 ${x + r} ${y + r * 0.45}A${r * 0.85} ${r * 0.85} 0 0 1 ${x + r * 0.35} ${y - r}Z`);
const cloud = (y = 0) => solid(`M7 ${17 + y}a4 4 0 0 1-.4-8A5.5 5.5 0 0 1 17 ${8 + y}a4.6 4.6 0 0 1 .4 ${9}Z`);
const sunDisc = (x: number, y: number, r: number) => dot(x, y, r) + [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
  const a = (k * Math.PI) / 4;
  return dot(+(x + Math.cos(a) * r * 1.75).toFixed(2), +(y + Math.sin(a) * r * 1.75).toFixed(2), r * 0.22);
}).join('');
const hexagon = (x: number, y: number, r: number) => `M${x} ${y - r}L${x + r * 0.87} ${y - r / 2}V${y + r / 2}L${x} ${y + r}L${x - r * 0.87} ${y + r / 2}V${y - r / 2}Z`;
const wave = (y: number, w = 2) => line(`M2 ${y}q2.5-3.5 5 0t5 0t5 0t5 0`, w);
const petal = (turn: number) => `<path transform="rotate(${turn} 12 18)" d="M12 18C8.6 14 8.8 9 12 5c3.2 4 3.4 9 0 13Z" fill="currentColor" stroke="none" opacity=".85"/>`;
const arrow = (d: string, head: string) => line(d) + solid(head);
const hourglass = solid('M6 3h12v2.2c0 3-3.4 4.6-4.4 6.8 1 2.2 4.4 3.8 4.4 6.8V21H6v-2.2c0-3 3.4-4.6 4.4-6.8C9.4 9.8 6 8.2 6 5.2Z');

const GLYPH: Record<string, string> = {
  // ---- schools ----
  'school:traditional-astrology': ring(12, 12, 9) + ring(12, 12, 4.5, 1.2) + line('M12 3v4.5M12 16.5V21M3 12h4.5M16.5 12H21M5.6 5.6l3.2 3.2M15.2 15.2l3.2 3.2M18.4 5.6l-3.2 3.2M8.8 15.2l-3.2 3.2', 1) + dot(12, 12, 1.8),
  'school:biometeorology': sunDisc(15.5, 8, 2.8) + cloud(2),
  'school:chronobiology': ring(12, 12, 9) + soft('M12 3a9 9 0 0 1 0 18Z') + line('M12 7v5l3.5 2.5'),
  'school:human-design': solid('M12 1.5l3.6 5.6H8.4Z') + solid('M8.8 8.4h6.4v3.4H8.8Z') + solid('M12 12.6l3.4 3.4-3.4 3.4-3.4-3.4Z') + solid('M2.5 13l5 3.2-5 3.2ZM21.5 13l-5 3.2 5 3.2Z') + solid('M9.4 20.2h5.2v2.6H9.4Z'),
  'school:tcm': ring(12, 12, 9.2, 1.4) + solid('M12 2.8a9.2 9.2 0 0 1 0 18.4 4.6 4.6 0 0 1 0-9.2 4.6 4.6 0 0 0 0-9.2Z') + dot(12, 16.6, 1.5) + ring(12, 7.4, 1.1, 1),
  'school:tantric-yoga': petal(-72) + petal(-36) + petal(36) + petal(72) + petal(0) + line('M5 21h14', 1.6),

  // ---- influences ----
  'influence:ephemeris': ring(12, 12, 4) + `<ellipse cx="12" cy="12" rx="10.5" ry="4.4" transform="rotate(-24 12 12)" fill="none" stroke-width="1.4"/>` + dot(12, 12, 3) + dot(20.6, 7.2, 1.8),
  'influence:tcm-calendar': ring(12, 12, 9) + solid('M12 6c4 2.5 4 9.5 0 12-4-2.5-4-9.5 0-12Z') + line('M12 8v10', 0.8),
  'influence:human-design': line(hexagon(12, 12, 9.5), 1.8) + solid(hexagon(12, 12, 4)),
  'influence:planetary-hours': ring(12, 12, 9) + line('M12 6.5V12l4 3') + spark(19, 5, 4),
  'influence:lunar-stations': crescent(11, 13, 8) + dot(18, 5, 1.6) + dot(21, 10, 1.1) + dot(14.5, 2.8, 1),
  'influence:life-times': hourglass,
  'influence:decumbiture': solid('M3 11h18v6h-2v3h-2v-3H7v3H5v-3H3Z') + dot(7.5, 8, 2.4) + crescent(17, 6, 3.6),
  'influence:noaa-swpc': dot(6, 12, 4.2) + line('M13 6q4 1 8-1M13.5 12h8M13 18q4-1 8 1'),
  'influence:air-quality': line('M3 8h10a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 18h7') + dot(19.5, 6, 1.4) + dot(16.5, 9.5, 0.9),
  'influence:gfz': ring(12, 12, 4.5) + soft('M12 7.5a4.5 4.5 0 0 1 0 9Z') + line('M7 4C1.5 8 1.5 16 7 20M17 4c5.5 4 5.5 12 0 16', 1.6),
  'influence:open-meteo': cloud(-2) + drop(8.5, 20, 1.6) + drop(15.5, 20, 1.6),
  'influence:schumann': ring(12, 12, 3) + line('M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.4 4.6a10.6 10.6 0 0 0 0 14.8M19.6 4.6a10.6 10.6 0 0 1 0 14.8', 1.5) + dot(12, 12, 1.6),

  // ---- signal kinds ----
  'kind:placement': ring(12, 12, 9, 1.2) + dot(12, 3, 2.6) + dot(12, 12, 3.4),
  'kind:sidereal-placement': ring(12, 12, 9, 1.2) + dot(18.4, 5.6, 2.4) + spark(12, 12, 6),
  'kind:dignity': solid('M3 8l4.6 3.6L12 4l4.4 7.6L21 8l-2 11H5Z') + line('M5 21.5h14', 1.4),
  'kind:solar-hour': sunDisc(12, 8, 3) + line('M3 17h18M7 21h10'),
  'kind:decan': solid('M4 5h4v14H4Z') + solid('M10 5h4v14h-4Z') + soft('M16 5h4v14h-4Z'),
  'kind:fixed-star': spark(12, 12, 11) + dot(12, 12, 2.2) + spark(19.5, 4.5, 3),
  'kind:retrograde': arrow('M8 8h6a5.5 5.5 0 0 1 0 11H7', 'M9.5 3.5 3 8l6.5 4.5Z'),
  'kind:slow-motion': ring(12, 12, 9, 1.4) + dot(12, 3, 1.4) + dot(18.4, 5.6, 1.1) + solid('M9.5 8l7 4-7 4Z'),
  'kind:station': ring(12, 12, 9.2) + solid('M8.4 8h2.6v8H8.4ZM13 8h2.6v8H13Z'),
  'kind:retrograde-count': arrow('M9 6h5a4 4 0 0 1 0 8h-3', 'M10 2.5 4.5 6l5.5 3.5Z') + dot(5, 19.5, 2) + dot(11, 19.5, 2) + dot(17, 19.5, 2),
  'kind:sky-aspect': line('M12 4 4.5 18h15Z', 1.4) + dot(12, 4, 2.8) + dot(4.5, 18, 2.8) + dot(19.5, 18, 2.8),
  'kind:transit-aspect': ring(12, 14, 6, 1.4) + dot(12, 14, 2.2) + dot(19, 4.5, 2.8) + line('M17 6.5l-3.5 5', 1.6),
  'kind:lunar-phase': ring(12, 12, 9, 1.2) + solid('M12 3a9 9 0 0 1 0 18 5.5 9 0 0 0 0-18Z'),
  'kind:lunar-distance': dot(6, 12, 4.6) + ring(19, 12, 2.6, 1.6) + line('M12.5 12h2', 1.4) + line('M3 20h18M3 18v4M21 18v4', 1.2),
  'kind:photoperiod': solid('M5 16a7 7 0 0 1 14 0Z') + line('M2 16h20M12 4v2.5M4.6 7.6l1.8 1.8M19.4 7.6l-1.8 1.8') + soft('M5 19h14v2H5Z'),
  'kind:photoperiod-change': solid('M3 17a6 6 0 0 1 12 0Z') + line('M1.5 17h15M9 6.5v2') + arrow('M19.5 16V7', 'M16 8.5 19.5 3 23 8.5Z'),
  'kind:day-phase': ring(12, 12, 9, 1.4) + solid('M3 12a9 9 0 0 1 18 0Z') + dot(8.5, 16.5, 1) + dot(14.5, 17.8, 1.2),
  'kind:eclipse': ring(12, 12, 9.4, 1.2) + dot(14, 10.5, 6.8) + soft('M12 4a8 8 0 1 0 8 8 8 8 0 0 1-8-8Z'),
  'kind:solar-term': solid('M5 19C4 9 11 4 21 4c0 10-5 17-15 15Z') + line('M3 21c4-6 8-9 13-12', 1.2),
  'kind:organ-clock': ring(12, 12, 9) + line('M12 3v3M12 18v3M3 12h3M18 12h3', 1.4) + solid('M12 15.8s-4-2.4-4-5a2.1 2.1 0 0 1 4-1 2.1 2.1 0 0 1 4 1c0 2.600-4 5-4 5Z'),
  'kind:ganzhi': solid('M4 4h7v7H4Z') + solid('M13 13h7v7h-7Z') + line('M13 4h7v7h-7ZM4 13h7v7H4Z', 1.4),
  'kind:hd-gate': line(hexagon(12, 12, 9.5), 1.6) + line('M8 8.5h8M8 12h2.8M13.2 12H16M8 15.5h8', 1.7),
  'kind:planetary-hour': ring(12, 13, 8.5) + line('M12 8.5V13h3.5') + dot(19, 4.5, 3),
  'kind:lunar-mansion': solid('M3 11 12 3l9 8v10H3Z') + `<path d="M13.5 10.5a4.2 4.2 0 1 0 2.4 6.600 3.600 3.600 0 0 1-2.4-6.600Z" fill="#0b0d12" stroke="none"/>`,
  'kind:nakshatra': crescent(10, 13, 8) + spark(18, 6.5, 5.5),
  'kind:septennial': ring(12, 12, 9, 1.4) + line('M7.5 8h9l-6 10', 2.2),
  'kind:profection': line('M12 3a9 9 0 1 1-8 5', 2) + solid('M1.5 9.5 3.5 3l5 4.500Z') + dot(12, 12, 3),
  'kind:dasha': solid('M2 15h5v6H2Z') + solid('M9.5 9h5v12h-5Z') + solid('M17 3h5v18h-5Z'),
  'kind:illness-day': solid('M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z'),
  'kind:decumbiture-moon': crescent(9, 10, 7.5) + solid('M15 12h3v3h3v3h-3v3h-3v-3h-3v-3h3Z'),
  'kind:solar-wind': solid('M2 12a6 6 0 0 1 6-6v12a6 6 0 0 1-6-6Z') + line('M10 7q3-2 6 0t6 0M10 12h12M10 17q3 2 6 0t6 0', 1.8),
  'kind:imf-bz': line('M12 3v18') + solid('M8 7l4-5.500L16 7ZM8 17l4 5.500 4-5.500Z') + line('M5 8q-3 4 0 8M19 8q3 4 0 8', 1.4),
  'kind:xray-flare': dot(10, 14, 6.5) + solid('M13 9 21 2l-3 7.500 4 .5-8 6 1.500-5Z'),
  'kind:air-quality': line('M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3') + dot(5, 19, 1.4) + dot(9.5, 20.5, 1),
  'kind:pollen': dot(12, 12, 3.2) + [0, 60, 120, 180, 240, 300].map((a) => `<ellipse cx="12" cy="5.2" rx="2.4" ry="3.2" transform="rotate(${a} 12 12)" fill="currentColor" stroke="none" opacity=".75"/>`).join(''),
  'kind:uv': dot(12, 9, 4.5) + line('M12 1v1.500M4.500 9H3M21 9h-1.500M6 3.500 7.200 4.700M18 3.500l-1.200 1.200') + line('M6 16l2 5 2-5M14 21v-5h2.500a1.500 1.500 0 0 1 0 3H14', 1.6),
  'kind:geomagnetic': dot(12, 12, 3.6) + line('M12 4C4 4 3 20 12 20S20 4 12 4M12 1C-2 2-2 22 12 23c14-1 14-21 0-22', 1.3),
  'kind:pressure': ring(12, 13, 8.5) + line('M12 13l4.500-4.500', 2.2) + dot(12, 13, 1.8) + line('M12 4.500V2M7 2h10', 1.4),
  'kind:pressure-change': ring(10, 13, 7.5) + line('M10 13 7 9') + dot(10, 13, 1.6) + arrow('M20.500 4v10', 'M17.500 13l3 5.500 3-5.500Z'),
  'kind:temperature': solid('M9.500 4a2.500 2.500 0 0 1 5 0v9.500a5 5 0 1 1-5 0Z') + `<path d="M12 7v10" stroke="#0b0d12" stroke-width="1.4" fill="none"/>`,
  'kind:temperature-swing': solid('M5.500 4.500a2.500 2.500 0 0 1 5 0v9a4.600 4.600 0 1 1-5 0Z') + arrow('M17.500 6v12', 'M14.500 7l3-5.500 3 5.500ZM14.500 17l3 5.500 3-5.500Z'),
  'kind:humidity': drop(12, 14, 6.5),
  'kind:muggy': drop(7, 15, 4) + drop(16.500, 17, 3.5) + wave(5, 1.8),
  'kind:dryness': soft('M12 3c3 4 6 7 6 10.500a6 6 0 0 1-12 0C6 10 9 7 12 3Z') + line('M4 20 20 4', 2.4),
  'kind:wind': line('M2 9h12a3 3 0 1 0-3-3M2 14h18M2 19h10a2.500 2.500 0 1 1-2.500 2.500', 2.2),
  'kind:schumann': wave(7, 1.6) + wave(12, 2.4) + wave(17, 1.6),
  'kind:cluster': ring(12, 12, 9.4, 1.2) + dot(8.5, 9, 2.8) + dot(15.5, 10, 2.8) + dot(11.5, 15.5, 2.8),

  // ---- 3D overlays ----
  'overlay:nodes': line('M12 5 6 13l6 6 6-6ZM12 5v14', 1.2) + dot(12, 5, 2.8) + dot(6, 13, 2.8) + dot(18, 13, 2.8) + dot(12, 19, 2.8),
  'overlay:influences': dot(5, 5, 3.4) + line('M7 7q9 1 11 12', 3) + soft('M6 8q4 8 12 11-3-10-11-13Z') + dot(18, 19, 1.8),
  'overlay:horizon': `<ellipse cx="12" cy="15" rx="10" ry="4.500" fill="none" stroke-width="1.6"/>` + solid('M7 15a5 5 0 0 1 10 0Z') + line('M12 4v3'),
  'overlay:ecliptic': `<ellipse cx="12" cy="12" rx="10.500" ry="5" transform="rotate(-30 12 12)" fill="none" stroke-width="1.6"/>` + dot(12, 12, 3.4) + dot(20, 7, 1.8),
  'overlay:stars': spark(9, 10, 8) + spark(18, 17, 5) + spark(18.500, 5, 3),
  'overlay:constellations': line('M4 18 9 9l7 3 4-8', 1.2) + dot(4, 18, 2.2) + dot(9, 9, 2.6) + dot(16, 12, 2) + dot(20, 4, 2.2),
  'overlay:equator': ring(12, 12, 9, 1.4) + line('M3 12c4 4 14 4 18 0', 2.4) + line('M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18', 0.9),
  'overlay:hd': line(hexagon(12, 12, 10), 1.4) + solid('M12 5.500l3 4.500H9Z') + solid('M12 11.500l3 3-3 3-3-3Z'),
};

const OVERLAY_COLOR = '#cfe8ea';
const INFLUENCE_COLORS: Record<string, string> = {
  ephemeris: '#d4b066', 'tcm-calendar': '#c8553d', 'human-design': '#8f86d6', 'planetary-hours': '#c9a86a', 'lunar-stations': '#e9e2d2',
  'life-times': '#e0b878', decumbiture: '#d0643f', 'noaa-swpc': '#d99a4e', 'air-quality': '#9cc47a', gfz: '#56b3a8', 'open-meteo': '#6688d8', schumann: '#6ee7d0',
};

/** The colour a glyph is painted with when the caller has no reason to choose one. */
export function glyphColor(key: string): string {
  const [family, id] = key.split(':');
  if (family === 'school') return SCHOOL_COLORS[id] ?? '#a49c8b';
  if (family === 'influence') return INFLUENCE_COLORS[id] ?? '#a49c8b';
  return family === 'kind' ? visualOf(id).color : OVERLAY_COLOR;
}

/** The same hue, more saturated: the icons' colours are livelier than the interface's. */
function vivid(hex: string): string {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const max = Math.max(...v);
  const min = Math.min(...v);
  if (max - min < 24) return hex; // whites and greys stay as they are
  const mid = (max + min) / 2;
  return '#' + v.map((c) => Math.round(Math.max(0, Math.min(255, mid + (c - mid) * 1.45 + 6))).toString(16).padStart(2, '0')).join('');
}

function shade(hex: string, k: number): string {
  return '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
}

const urls = new Map<string, string>();

/** The glyph as an SVG image: its colour, then a pass of light and shade over the same shapes. */
export function glyphUrl(key: string, color = glyphColor(key)): string {
  const id = key + color;
  const hit = urls.get(id);
  if (hit) return hit;
  const bright = vivid(color);
  const body = GLYPH[key] ?? ring(12, 12, 7) + dot(12, 12, 2.5);
  const lit = body.replaceAll('"currentColor"', '"url(#l)"').replaceAll('#0b0d12', 'none');
  // As on the planets: a bright flat colour, a darker edge around the whole shape (a dilation of it), then the light.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.5 -1.5 27 27" width="48" height="48">`
    + `<filter id="e" filterUnits="userSpaceOnUse" x="-2" y="-2" width="28" height="28"><feMorphology in="SourceAlpha" operator="dilate" radius="1" result="d"/>`
    + `<feFlood flood-color="${shade(bright, 0.34)}"/><feComposite in2="d" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
    + `<linearGradient id="l" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="22" y2="22"><stop offset="0" stop-color="#fff" stop-opacity=".5"/>`
    + `<stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#0a0b0f" stop-opacity=".28"/></linearGradient>`
    + `<g filter="url(#e)"><g color="${bright}" stroke="${bright}" stroke-linecap="round" stroke-linejoin="round">${body}</g>`
    + `<g stroke="url(#l)" stroke-linecap="round" stroke-linejoin="round">${lit}</g></g></svg>`;
  const url = 'data:image/svg+xml,' + encodeURIComponent(svg);
  urls.set(id, url);
  return url;
}

const images = new Map<string, HTMLImageElement>();

/** The glyph ready for a canvas; it may still be loading the first time (`onload` asks for a repaint). */
export function glyphImage(key: string, color?: string, onload?: () => void): HTMLImageElement {
  const url = glyphUrl(key, color);
  let img = images.get(url);
  if (!img) {
    img = new Image();
    if (onload) img.onload = onload;
    img.src = url;
    images.set(url, img);
  }
  return img;
}
