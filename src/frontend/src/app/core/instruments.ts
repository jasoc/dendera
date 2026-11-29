import { Moment, SignalView } from './models';
import { PLANET_COLORS, SIGNS, glyph } from './visuals';
import { bodyUrl } from './sky-icons';

/** What an instrument is drawn from: the signals of its kind, and the whole moment for what surrounds them. */
export interface Reading { kind: string; signals: SignalView[]; moment: Moment }

const W = 240;
const H = 160;
const C = W / 2;
const M = H / 2;
const rad = (d: number) => (d * Math.PI) / 180;
const pt = (a: number, r: number, cx = C, cy = M): [number, number] => [cx + Math.cos(rad(a)) * r, cy + Math.sin(rad(a)) * r];
const n = (x: number) => Math.round(x * 100) / 100;
const line = (a: [number, number], b: [number, number], cls = 'l') => `<line x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}" class="${cls}"/>`;
const circ = (x: number, y: number, r: number, cls: string, style = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(Math.max(0, r))}" class="${cls}" style="${style}"/>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const text = (x: number, y: number, s: string, cls = 't') => `<text x="${n(x)}" y="${n(y)}" class="${cls}">${esc(s)}</text>`;
const img = (body: string, x: number, y: number, size: number, phase = 180) => `<image x="${n(x - size / 2)}" y="${n(y - size / 2)}" width="${size}" height="${size}" href="${bodyUrl(body, phase)}"/>`;
const arcPath = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const [p, q] = [pt(a0, r, cx, cy), pt(a1, r, cx, cy)];
  return `M${n(p[0])} ${n(p[1])}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${n(q[0])} ${n(q[1])}`;
};
const arc = (cx: number, cy: number, r: number, a0: number, a1: number, cls = 'l') => `<path d="${arcPath(cx, cy, r, a0, a1)}" class="${cls}"/>`;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const val = (r: Reading, i = 0) => r.signals[i]?.value ?? 0;
const fmt = (v: number) => String(Math.round(v * 10) / 10);

/** A half dial with a needle: from the left (0) to the right (1). */
function dial(u: number, stops: [number, string][], label: string): string {
  let s = '';
  let from = 0;
  for (const [to, cls] of stops) {
    s += arc(C, 120, 88, 180 + from * 180, 180 + to * 180, `band ${cls}`);
    from = to;
  }
  return s + line([C, 120], pt(180 + clamp(u) * 180, 74, C, 120), 'needle') + circ(C, 120, 6, 'g') + text(C, 152, label, 't big');
}
const bodyOf = (s: SignalView) => s.tags['body'] ?? s.tags['transitBody'] ?? s.tags['bodyA'] ?? s.tags['ruler'] ?? '';
const known = (b: string) => b in PLANET_COLORS && b !== 'north-node';

function wheel(r: Reading, divisions = 12): string {
  let s = circ(C, M, 74, 'l') + circ(C, M, 56, 'l');
  for (let i = 0; i < divisions; i++) s += line(pt(-i * (360 / divisions), 56), pt(-i * (360 / divisions), 74));
  if (divisions === 12) SIGNS.forEach((g, i) => { const p = pt(-(i * 30 + 15), 65); s += text(p[0], p[1] + 4, glyph(g), 't sym'); });
  const want = new Set(r.signals.map(bodyOf));
  r.moment.sky.filter((b) => known(b.id)).forEach((b, i) => {
    const p = pt(-b.longitude, 44 - (i % 3) * 13);
    s += line(pt(-b.longitude, 56), p, 'f') + `<g opacity="${want.has(b.id) ? 1 : 0.3}">${img(b.id, p[0], p[1], 18)}</g>`;
  });
  return s;
}

const DRAW: Record<string, (r: Reading) => string> = {
  wheel: (r) => wheel(r),
  decans: (r) => wheel(r, 36),
  speeds: (r) => r.moment.sky.filter((b) => known(b.id) && !['sun', 'moon'].includes(b.id)).map((b, i) => {
    const y = 14 + i * 18;
    const u = Math.sign(b.speed) * Math.sqrt(Math.min(1, Math.abs(b.speed) / 1.4)) * 90;
    return img(b.id, 18, y, 16) + line([130, y], [130 + u, y], b.retrograde ? 'bar bad' : 'bar ok');
  }).join('') + line([130, 4], [130, 150]),
  count: (r) => Array.from({ length: 8 }, (_, i) => circ(32 + i * 25, M, 9, i < val(r) ? 'bad' : 'l')).join(''),
  aspects: (r) => {
    const at = new Map(r.moment.sky.map((b) => [b.id, pt(-b.longitude, 58)] as const));
    return circ(C, M, 58, 'l') + r.signals.map((s) => { const [a, b] = [at.get(s.tags['bodyA']), at.get(s.tags['bodyB'])]; return a && b ? line(a, b, 'a') : ''; }).join('')
      + r.moment.sky.filter((b) => known(b.id)).map((b) => { const p = at.get(b.id)!; return img(b.id, p[0], p[1], 18); }).join('');
  },
  transits: (r) => {
    const natal = new Map(r.moment.natal.map((x) => [x.id, pt(-x.longitude, 40)] as const));
    const sky = new Map(r.moment.sky.map((b) => [b.id, pt(-b.longitude, 68)] as const));
    return circ(C, M, 40, 'l') + circ(C, M, 68, 'l') + [...natal.values()].map((p) => circ(p[0], p[1], 3, 'g')).join('')
      + r.signals.map((s) => { const [a, b] = [sky.get(s.tags['transitBody']), natal.get(s.tags['natalPoint'])]; return a && b ? line(a, b, 'a') : ''; }).join('')
      + r.moment.sky.filter((b) => known(b.id)).map((b) => { const p = sky.get(b.id)!; return img(b.id, p[0], p[1], 16); }).join('');
  },
  stars: (r) => Array.from({ length: 40 }, (_, i) => circ((i * 67) % W, (i * 41) % H, i % 5 ? 0.8 : 1.6, 'w')).join('') + r.signals.slice(0, 5).map((s, i) => { const x = 30 + i * 45; return img(bodyOf(s), x, M, 24) + text(x, M + 30, '✦', 't sym'); }).join(''),
  moon: (r) => { const s = r.signals.find((x) => x.kind === 'lunar-phase') ?? r.moment.signals.find((x) => x.kind === 'lunar-phase'); const p = s?.value ?? 180; return img('moon', C, M, 116, p) + arc(C, M, 72, -90, -90 + Math.max(1, Math.min(359, p)), 'band a'); },
  distance: (r) => { const u = clamp((val(r) - 356000) / 51000); return `<ellipse cx="${C}" cy="${M}" rx="104" ry="58" class="l"/>` + img('earth', C - 38, M, 30) + img('moon', C - 104 + 18 + u * 190, M, 22) + text(C, 152, `${Math.round(val(r)).toLocaleString('it')} km`); },
  mansions: (r) => { const at = r.moment.sky.find((b) => b.id === 'moon')?.longitude ?? 0; const k = r.kind === 'nakshatra' ? 27 : 28; let s = ''; const on = Math.floor((at / 360) * k); for (let i = 0; i < k; i++) s += arc(C, M, 62, -90 + (i * 360) / k + 1, -90 + ((i + 1) * 360) / k - 1, `band ${i === on ? 'p' : 'd'}`); return s + img('moon', C, M, 42); },
  arc: (r) => {
    const hours = r.moment.signals.find((s) => s.kind === 'photoperiod')?.value ?? 12;
    const alt = r.moment.signals.find((s) => s.kind === 'day-phase')?.value ?? 0;
    const half = (hours / 24) * 180;
    const sun = pt(r.moment.sky.length && alt > 0 ? 270 : 90, 60, C, 92);
    return arc(C, 92, 60, 270 - half, 270 + half, 'band g') + arc(C, 92, 60, 270 + half, 270 - half + 360, 'band d') + line([20, 92 - 60 * Math.cos(rad(half))], [220, 92 - 60 * Math.cos(rad(half))]) + img('sun', sun[0], 92 - 60 * Math.cos(rad(half)) - alt * 0.6, 26) + text(C, 98, `${Math.floor(hours)}h ${Math.round((hours % 1) * 60)}m`, 't big');
  },
  eclipse: () => img('sun', C, M, 100) + circ(C + 26, M - 6, 42, 'dark'),
  uv: (r) => Array.from({ length: 12 }, (_, i) => { const a = i * 30; return line(pt(a, 36), pt(a, 36 + (i < val(r) ? 30 : 8)), i < val(r) ? 'bar g' : 'l'); }).join('') + img('sun', C, M, 58) + text(C, 154, fmt(val(r))),
  clock: (r) => {
    const solar = Number(r.moment.signals.find((s) => s.kind === 'solar-hour')?.tags['hour'] ?? 0);
    let s = circ(C, M, 70, 'l');
    for (let i = 0; i < 24; i++) s += line(pt(i * 15 - 90, 70), pt(i * 15 - 90, i % 2 ? 65 : 60));
    if (r.kind === 'organ-clock') { const from = Math.floor((((solar + 1) % 24) / 2)) * 2 - 1; s += arc(C, M, 52, from * 15 - 90, (from + 2) * 15 - 90, 'band p'); }
    const ruler = r.signals[0]?.tags['ruler'];
    return s + line([C, M], pt(solar * 15 - 90, 56), 'needle') + (ruler ? img(ruler, C, M, 36) : circ(C, M, 4, 'g'));
  },
  kp: (r) => dial(val(r) / 9, [[0.33, 'ok'], [0.55, 'g'], [1, 'bad']], `Kp ${fmt(val(r))}`),
  stream: (r) => { const k = Math.round(clamp(val(r) / 900) * 40) + 6; return img('sun', 0, M, 90) + Array.from({ length: k }, (_, i) => { const x = 60 + ((i * 53) % 130); const y = 14 + ((i * 37) % 132); return line([x, y], [x + val(r) / 30, y], 'g l'); }).join('') + `<path d="M196 18Q${n(222 - clamp(val(r) / 900) * 40)} 80 196 142" class="a l"/>` + img('earth', 218, M, 26) + text(C, 154, `${Math.round(val(r))} km/s`); },
  needle: (r) => { const u = clamp((val(r) + 20) / 40); return line([C, 14], [C, 140]) + text(C + 12, 22, 'N') + text(C + 12, 140, 'S') + line([C, M], [C, 140 - u * 126], u < 0.5 ? 'needle bad' : 'needle') + circ(C, M, 5, 'g') + text(40, M + 5, `${fmt(val(r))} nT`, 't big'); },
  flare: (r) => { const u = (Math.log10(Math.max(1e-8, val(r))) + 8) / 5; const level = Math.floor(clamp(u) * 5); return img('sun', 60, M, 84) + ['A', 'B', 'C', 'M', 'X'].map((l, i) => `<rect x="${124 + i * 22}" y="${130 - (i + 1) * 22}" width="16" height="${(i + 1) * 22}" class="${i <= level ? (i > 2 ? 'bad' : 'g') : 'd'}"/>` + text(132 + i * 22, 148, l)).join(''); },
  barometer: (r) => (r.kind === 'pressure' ? dial((val(r) - 970) / 80, [[0.35, 'a'], [0.7, 'd'], [1, 'g']], `${Math.round(val(r))} hPa`) : dial((val(r) + 20) / 40, [[0.3, 'bad'], [0.7, 'd'], [1, 'bad']], `${fmt(val(r))} hPa`)),
  thermometer: (r) => { const u = clamp((val(r) + 10) / 50); return `<rect x="${C - 9}" y="12" width="18" height="110" rx="9" class="d"/><rect x="${C - 5}" y="${n(118 - u * 100)}" width="10" height="${n(u * 100 + 8)}" rx="5" class="p"/>` + circ(C, 128, 16, 'p') + text(C + 52, M, `${fmt(val(r))} °C`, 't big'); },
  drop: (r) => { const u = clamp(val(r) / 100); return `<clipPath id="drop"><path d="M120 14C150 60 164 78 164 102A44 44 0 0 1 76 102C76 78 90 60 120 14Z"/></clipPath><path d="M120 14C150 60 164 78 164 102A44 44 0 0 1 76 102C76 78 90 60 120 14Z" class="l"/><rect x="70" y="${n(146 - u * 132)}" width="100" height="140" class="a" opacity=".6" clip-path="url(#drop)"/>` + text(C, 110, `${fmt(val(r))}${r.signals[0]?.unit === '%' ? '%' : ''}`, 't big'); },
  vane: (r) => Array.from({ length: 5 }, (_, i) => { const len = 30 + clamp(val(r) / 60) * 150 - i * 12; return `<path d="M20 ${30 + i * 25}H${n(Math.max(40, 20 + len))}q14 0 14 -10" class="a l w2"/>`; }).join('') + text(180, 130, `${Math.round(val(r))} km/h`, 't big'),
  air: (r) => r.signals.slice(0, 6).map((s, i) => `<rect x="${26 + i * 34}" y="${n(130 - Math.max(0.04, s.intensity) * 110)}" width="20" height="${n(Math.max(0.04, s.intensity) * 110)}" rx="4" class="${s.intensity > 0.6 ? 'bad' : s.intensity > 0.3 ? 'g' : 'ok'}"/>` + text(36 + i * 34, 148, fmt(s.value ?? 0), 't small')).join(''),
  resonance: (r) => [7.8, 14.3, 20.8, 27.3].map((hz, i) => { const a = (val(r) / 100) * (30 - i * 6) + 4; const pts = Array.from({ length: 61 }, (_, k) => `${n(k * 4)},${n(30 + i * 34 + Math.sin(k * 0.2 * (i + 1)) * a * 0.5)}`).join(' '); return `<polyline points="${pts}" class="l a"/>` + text(224, 22 + i * 34, fmt(hz), 't small'); }).join(''),
  terms: (r) => { const at = r.moment.sky.find((b) => b.id === 'sun')?.longitude ?? 0; const on = Math.floor(at / 15); let s = ''; for (let i = 0; i < 24; i++) s += arc(C, M, 64, -(i + 1) * 15 + 1, -i * 15 - 1, `band ${i === on ? 'p' : i % 6 < 3 ? 'd' : 'a dim'}`); return s + img('sun', C, M, 36); },
  pillars: (r) => ['yearStem', 'dayStem', 'hourBranch'].map((k, i) => `<rect x="${30 + i * 64}" y="20" width="52" height="116" rx="10" class="d"/>` + text(56 + i * 64, 74, (r.signals[0]?.tags[k] ?? '').replace(/^.*-/, ''), 't big')).join('') + [0, 1, 2].map((i) => line([38 + i * 64, 92], [74 + i * 64, 92], 'g l')).join(''),
  gates: (r) => { const lit = new Set(r.signals.map((s) => Math.floor(s.value ?? 0))); let s = ''; for (let i = 0; i < 64; i++) s += arc(C, M, 62, i * 5.625 + 0.5, (i + 1) * 5.625 - 0.5, `band ${lit.has(i + 1) ? 'g' : 'd'}`); return s + text(C, M + 6, String(lit.size), 't big'); },
  houses: (r) => { const h = Number(r.signals[0]?.tags['house'] ?? val(r)) || 1; let s = ''; for (let i = 0; i < 12; i++) s += `<path d="M${C} ${M}L${pt(180 - i * 30, 66).map(n).join(' ')}A66 66 0 0 0 ${pt(150 - i * 30, 66).map(n).join(' ')}Z" class="${i + 1 === h ? 'p' : 'd'}"/>`; return s + text(C, M + 6, String(h), 't big'); },
  life: (r) => { const age = clamp(val(r) / 90); return line([20, M], [220, M], 'bar d') + line([20, M], [20 + age * 200, M], 'bar p') + Array.from({ length: 13 }, (_, i) => circ(20 + (i * 7 * 200) / 90, M, 4, 'g')).join('') + text(C, M + 36, r.signals[0]?.label ?? ''); },
};

export const INSTRUMENTS = Object.keys(DRAW);

/** The drawing of an instrument as SVG markup (our own shapes and escaped texts only). */
export function drawInstrument(name: string, r: Reading): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${(DRAW[name] ?? DRAW['life'])(r)}</svg>`;
}
