import * as THREE from 'three';
import { PLANET_COLORS } from './visuals';

/**
 * The shared iconography of the sky bodies: flat discs of their colour with a soft light, a terminator shade and an
 * ink outline, drawn on a canvas. The timeline draws them directly; the 3D uses them as camera-facing textures.
 */
/** Each body's disc, as a share of the radius it is asked to be drawn at. */
const DISC: Record<string, number> = { sun: 1, mercury: 0.6, venus: 0.8, mars: 0.7, jupiter: 1.05, saturn: 0.85, uranus: 0.75, neptune: 0.75, pluto: 0.5 };

/** The radius of the disc inside `iconTexture`, as a share of the texture's side (the icon's canvas is 32 units). */
export function discRadius(body: string): number {
  return body === 'moon' ? 0.3 : ((body === 'sun' ? 7.5 : 8) * (DISC[body] ?? 0.8)) / 32;
}

/** A planet on its ephemeris line, flat like the Moon: a disc of its colour, rings and bands as plain strokes. */
export function drawPlanet(g: CanvasRenderingContext2D, x: number, y: number, body: string, r: number, ink = 1): void {
  const w = (px: number) => px * ink;
  const c = body === 'earth' ? '#4f8fe0' : PLANET_COLORS[body] ?? '#ffffff';
  const rr = r * (DISC[body] ?? 0.8);
  const inkColor = ink < 1 ? 'rgba(15,16,21,0.7)' : '#0f1015';
  g.save();
  g.lineCap = 'round';
  const disc = () => {
    g.save();
    g.shadowColor = body === 'sun' ? 'transparent' : 'rgba(0,0,0,0.6)';
    g.shadowBlur = w(6);
    g.shadowOffsetY = w(1.5);
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, rr, 0, Math.PI * 2);
    g.fill();
    g.restore();
    // a soft light from the upper left and a terminator shade on the lower right: depth, still flat colours
    const light = g.createRadialGradient(x - rr * 0.45, y - rr * 0.45, 0, x - rr * 0.2, y - rr * 0.2, rr * 1.3);
    light.addColorStop(0, 'rgba(255,255,255,0.45)');
    light.addColorStop(0.45, 'rgba(255,255,255,0)');
    light.addColorStop(0.8, 'rgba(10,11,15,0.08)');
    light.addColorStop(1, 'rgba(10,11,15,0.25)');
    g.fillStyle = light;
    g.beginPath();
    g.arc(x, y, rr, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = inkColor;
    g.lineWidth = w(1.2);
    if (body !== 'sun') g.stroke(); // the Sun has no edge: it fades into its corona
  };
  // A ring half as one continuous band: its colour fades from lit to shaded along the ring, with a finer inner edge.
  const ring = (rx: number, ry: number, from: number, to: number) => {
    const tall = ry > rx;
    const shade = g.createLinearGradient(x - rx, y - ry, x + rx, y + ry);
    shade.addColorStop(0, '#ffffff');
    shade.addColorStop(0.3, c);
    shade.addColorStop(1, mix(c, 0.45));
    const arc = (k: number, width: number, style: string | CanvasGradient, alpha: number) => {
      g.save();
      g.globalAlpha = alpha;
      g.strokeStyle = style;
      g.lineWidth = width;
      g.beginPath();
      g.ellipse(x, y, rx * k, ry * k, 0, from, to);
      g.stroke();
      g.restore();
    };
    g.save();
    g.lineCap = 'butt';
    arc(1, tall ? 0.7 + w(0.6) : 1.5 + w(0.8), inkColor, 0.35);
    arc(1, tall ? 0.7 : 1.5, shade, 1);
    if (!tall) arc(0.78, 0.6, shade, 0.7);
    g.restore();
  };
  if (body === 'sun') {
    // a soft corona instead of drawn rays
    const corona = g.createRadialGradient(x, y, rr * 0.85, x, y, rr * 1.75);
    corona.addColorStop(0, 'rgba(255,214,120,0.75)');
    corona.addColorStop(0.35, 'rgba(255,190,90,0.28)');
    corona.addColorStop(1, 'rgba(255,170,70,0)');
    g.fillStyle = corona;
    g.beginPath();
    g.arc(x, y, rr * 1.75, 0, Math.PI * 2);
    g.fill();
  }
  if (body === 'saturn') ring(rr * 1.9, rr * 0.55, Math.PI, Math.PI * 2);
  if (body === 'uranus') ring(rr * 0.5, rr * 1.7, Math.PI / 2, Math.PI * 1.5);
  disc();
  g.save();
  g.beginPath();
  g.arc(x, y, rr - w(0.8), 0, Math.PI * 2);
  g.clip();
  // Markings are drawn on a real sphere seen a little from above: parallels become half ellipses, spots foreshorten.
  const sphere = onSphere(x, y, rr, body === 'uranus' ? 90 : body === 'saturn' ? 0 : -14);
  const fill = (rings: [number, number][][], style: string) => {
    g.fillStyle = style;
    g.beginPath();
    for (const ring of rings) {
      ring.forEach(([lat, lon], i) => { const [px, py] = sphere(lat, lon); if (i) g.lineTo(px, py); else g.moveTo(px, py); });
      g.closePath();
    }
    g.fill('evenodd');
  };
  // A band is bounded by the visible part of its two parallels and by the rim between them: nothing hidden is drawn.
  const half = (lat: number) => (Math.acos(Math.max(-1, Math.min(1, -Math.tan((lat * Math.PI) / 180) * Math.tan((SEEN_FROM * Math.PI) / 180)))) * 180) / Math.PI;
  const band = (south: number, north: number, style: string, wave = 0) => {
    const along = (lat: number): [number, number][] => Array.from({ length: 49 }, (_, i) => {
      const lon = (i / 24 - 1) * half(lat);
      return [lat + Math.sin((lon * Math.PI) / 60) * wave * Math.cos((lon * Math.PI) / 360), lon];
    });
    const rim = (from: number, to: number, side: number): [number, number][] =>
      Array.from({ length: 17 }, (_, i) => { const lat = from + ((to - from) * i) / 16; return [lat, side * half(lat)]; });
    fill([[...along(north), ...rim(north, south, 1), ...along(south).reverse(), ...rim(south, north, -1)]], style);
  };
  const cap = (lat: number, style: string, wave = 0) => band(lat, 89.9, style, wave);
  const area = (points: [number, number][], style: string) => fill([smooth(points)], style);
  const oval = (lat: number, lon: number, dLat: number, dLon: number, style: string) =>
    fill([Array.from({ length: 33 }, (_, i) => [lat + Math.sin((i * Math.PI) / 16) * dLat, lon + Math.cos((i * Math.PI) / 16) * dLon] as [number, number])], style);
  const dark = 'rgba(90,35,15,0.26)';
  if (body === 'jupiter') {
    cap(52, dark);
    band(28, 40, 'rgba(120,50,20,0.28)', 1.5);
    band(8, 20, 'rgba(150,60,20,0.45)', 1.5);
    band(-4, 4, 'rgba(255,240,215,0.4)', 1);
    band(-24, -10, 'rgba(150,60,20,0.45)', 2);
    band(-42, -34, 'rgba(120,50,20,0.25)', 1);
    oval(-22, 22, 9, 17, 'rgba(255,228,200,0.85)');
    oval(-22, 22, 6.5, 12.5, '#d9573a');
  }
  if (body === 'saturn') {
    cap(58, dark);
    band(26, 38, 'rgba(130,90,40,0.28)');
    band(2, 18, 'rgba(255,245,215,0.3)');
    band(-22, -8, 'rgba(130,90,40,0.32)');
  }
  if (body === 'earth') {
    const land = '#5fc47e';
    // Africa with Arabia, Europe, South America, a piece of Asia
    area([[35, -8], [33, 11], [31, 32], [12, 43], [11, 51], [-4, 40], [-18, 37], [-34, 26], [-34, 18], [-17, 12], [4, 9], [5, -8], [14, -17], [28, -13]], land);
    area([[37, -9], [44, -1], [49, -5], [55, 8], [66, 14], [70, 28], [60, 42], [46, 38], [40, 26], [45, 13], [38, 16], [43, 5]], land);
    area([[30, 35], [13, 44], [16, 54], [25, 58], [26, 68], [8, 77], [22, 90], [10, 106], [40, 122], [65, 110], [68, 60], [45, 45]], land);
    area([[10, -72], [6, -52], [-6, -35], [-23, -42], [-40, -62], [-54, -69], [-40, -74], [-18, -70], [-4, -81], [8, -78]], land);
    oval(21, 14, 7, 18, 'rgba(233,206,140,0.7)');
    cap(72, 'rgba(255,255,255,0.92)', 2);
    band(46, 51, 'rgba(255,255,255,0.28)', 5);
    band(-30, -25, 'rgba(255,255,255,0.28)', 6);
  }
  if (body === 'mars') {
    const rust = 'rgba(120,35,20,0.42)';
    area([[22, 62], [8, 75], [-12, 66], [-20, 42], [-8, 24], [-2, 44], [8, 55]], rust); // Syrtis
    area([[-16, -80], [-26, -48], [-36, -18], [-34, 12], [-46, -6], [-44, -52], [-30, -86]], rust);
    area([[40, -40], [34, -12], [42, 8], [52, -14], [50, -38]], 'rgba(120,35,20,0.26)');
    area([[-8, -70], [-5, -40], [-11, -14], [-14, -16], [-9, -42], [-12, -70]], 'rgba(95,25,15,0.65)'); // Valles Marineris
    for (const [lat, lon, r] of [[18, -52, 7], [6, -4, 4]]) {
      oval(lat, lon, r, r, 'rgba(255,190,150,0.55)');
      oval(lat - 1, lon + 1, r * 0.55, r * 0.55, rust);
    }
    cap(68, 'rgba(255,255,255,0.92)', 2.5);
  }
  if (body === 'neptune') {
    band(-30, -18, 'rgba(20,30,110,0.3)');
    band(20, 27, 'rgba(255,255,255,0.35)', 2);
    oval(-8, -24, 8, 15, 'rgba(25,30,100,0.5)');
    oval(2, -14, 2.5, 8, 'rgba(255,255,255,0.8)');
  }
  if (body === 'uranus') {
    cap(52, 'rgba(255,255,255,0.35)');
    band(16, 28, 'rgba(255,255,255,0.2)');
    band(-18, -8, 'rgba(10,80,110,0.18)');
  }
  if (body === 'venus') {
    band(30, 46, 'rgba(255,255,255,0.28)', 4);
    band(-2, 12, 'rgba(150,30,90,0.18)', 5);
    band(-34, -20, 'rgba(255,255,255,0.22)', 4);
  }
  if (body === 'mercury') {
    for (const [lat, lon, r] of [[34, -28, 13], [2, 24, 17], [-32, -10, 9], [-12, -48, 7], [28, 46, 6], [-44, 40, 8]]) {
      oval(lat, lon, r, r, 'rgba(20,70,60,0.28)');
      oval(lat - r * 0.18, lon + r * 0.18, r * 0.7, r * 0.7, 'rgba(255,255,255,0.18)');
    }
  }
  if (body === 'pluto') {
    // the heart
    area([[14, -4], [28, 8], [26, 28], [10, 30], [-26, 6], [-6, -22], [18, -26], [28, -14]], 'rgba(255,238,232,0.7)');
    band(-60, -38, 'rgba(70,20,90,0.25)', 5);
  }
  if (body !== 'sun') {
    // the night side: a curved terminator
    const night = g.createLinearGradient(x - rr * 0.2, y - rr * 0.2, x + rr, y + rr);
    night.addColorStop(0.35, 'rgba(10,11,15,0)');
    night.addColorStop(1, 'rgba(10,11,15,0.5)');
    g.fillStyle = night;
    g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  g.restore();
  if (body === 'saturn') ring(rr * 1.9, rr * 0.55, 0, Math.PI);
  if (body === 'uranus') ring(rr * 0.5, rr * 1.7, -Math.PI / 2, Math.PI / 2);
  g.restore();
}

/** Degrees above their equators the balls are seen from. */
const SEEN_FROM = 20;

/** A latitude and longitude (degrees) on a ball seen from `SEEN_FROM` above its equator, rolled by `roll`; hidden points are
 *  pushed to the rim, so a shape running behind the ball ends exactly on its edge. */
function onSphere(x: number, y: number, r: number, roll: number): (lat: number, lon: number) => [number, number] {
  const tilt = (SEEN_FROM * Math.PI) / 180;
  const turn = (roll * Math.PI) / 180;
  return (lat, lon) => {
    const a = (lat * Math.PI) / 180;
    const b = (lon * Math.PI) / 180;
    let px = Math.cos(a) * Math.sin(b);
    let py = Math.sin(a) * Math.cos(tilt) - Math.cos(a) * Math.cos(b) * Math.sin(tilt);
    const front = Math.sin(a) * Math.sin(tilt) + Math.cos(a) * Math.cos(b) * Math.cos(tilt);
    if (front < 0) {
      const n = Math.hypot(px, py) || 1;
      px /= n;
      py /= n;
    }
    return [x + r * (px * Math.cos(turn) - py * Math.sin(turn)), y - r * (px * Math.sin(turn) + py * Math.cos(turn))];
  };
}

/** A closed outline through the given points, rounded (Catmull-Rom on latitude and longitude). */
function smooth(p: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  const at = (i: number) => p[(i + p.length) % p.length];
  for (let i = 0; i < p.length; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < 6; k++) {
      const t = k / 6;
      out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)) as [number, number]);
    }
  }
  return out;
}

/** A colour darkened toward black by `k`. */
function mix(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * (1 - k))).join(',')})`;
}

/** The Moon as it looks at a phase angle (0 new, 180 full; waxing lit on the right). */
export function drawMoon(g: CanvasRenderingContext2D, x: number, y: number, r: number, phase: number): void {
  const p = ((phase % 360) + 360) % 360;
  g.fillStyle = '#23242b';
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  const k = Math.cos((p * Math.PI) / 180); // 1 new, -1 full: the terminator's horizontal radius
  const waxing = p < 180;
  g.fillStyle = '#efe6cf';
  g.beginPath();
  g.arc(x, y, r, -Math.PI / 2, Math.PI / 2, !waxing);
  g.ellipse(x, y, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, (k > 0) === waxing);
  g.fill();
  g.strokeStyle = 'rgba(239,230,207,0.35)';
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.stroke();
}


/** A body icon on a transparent square canvas, as a texture (cached; the Moon by its phase in 10° steps). */
const cache = new Map<string, THREE.CanvasTexture>();
export function iconTexture(body: string, phase = 180): THREE.CanvasTexture {
  const key = body === 'moon' ? `moon:${Math.round(phase / 10) * 10}` : body;
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.lineWidth = 2;
  if (body === 'moon') {
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.55)';
    g.shadowBlur = 3;
    g.shadowOffsetY = 1;
    drawMoon(g, S / 2, S / 2, S * 0.3, phase);
    g.restore();
    g.lineWidth = 1;
    g.strokeStyle = '#0f1015';
    g.beginPath();
    g.arc(S / 2, S / 2, S * 0.3, 0, Math.PI * 2);
    g.stroke();
  } else {
    g.scale(4, 4);
    // a hairline outline in 3D: the canvas is scaled 4×, so the timeline's ink would be four times as thick
    drawPlanet(g, S / 8, S / 8, body, body === 'sun' ? 7.5 : 8, 0.5); // room for Saturn's and Uranus's rings
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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
