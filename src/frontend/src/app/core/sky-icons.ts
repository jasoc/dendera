import * as THREE from 'three';
import { PLANET_COLORS } from './visuals';

/**
 * The shared iconography of the sky bodies: flat discs of their colour with a soft light, a terminator shade and an
 * ink outline, drawn on a canvas. The timeline draws them directly; the 3D uses them as camera-facing textures.
 */
/** A planet on its ephemeris line, flat like the Moon: a disc of its colour, rings and bands as plain strokes. */
export function drawPlanet(g: CanvasRenderingContext2D, x: number, y: number, body: string, r: number): void {
  const c = body === 'earth' ? '#4f8fe0' : PLANET_COLORS[body] ?? '#ffffff';
  const size: Record<string, number> = { sun: 1, mercury: 0.6, venus: 0.8, mars: 0.7, jupiter: 1.05, saturn: 0.85, uranus: 0.75, neptune: 0.75, pluto: 0.5 };
  const rr = r * (size[body] ?? 0.8);
  const ink = '#0f1015';
  g.save();
  g.lineCap = 'round';
  const disc = () => {
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 6;
    g.shadowOffsetY = 1.5;
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, rr, 0, Math.PI * 2);
    g.fill();
    g.restore();
    // a soft light from the upper left and a terminator shade on the lower right: depth, still flat colours
    const light = g.createRadialGradient(x - rr * 0.45, y - rr * 0.45, 0, x - rr * 0.2, y - rr * 0.2, rr * 1.3);
    light.addColorStop(0, 'rgba(255,255,255,0.45)');
    light.addColorStop(0.45, 'rgba(255,255,255,0)');
    light.addColorStop(0.8, 'rgba(10,11,15,0.15)');
    light.addColorStop(1, 'rgba(10,11,15,0.5)');
    g.fillStyle = light;
    g.beginPath();
    g.arc(x, y, rr, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 1.2;
    g.stroke();
  };
  const ring = (rx: number, ry: number, from: number, to: number) => {
    g.strokeStyle = ink;
    g.lineWidth = 3.4;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, from, to);
    g.stroke();
    g.strokeStyle = c;
    g.lineWidth = 1.6;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, from, to);
    g.stroke();
    g.strokeStyle = 'rgba(15,16,21,0.45)';
    g.stroke();
  };
  if (body === 'sun') {
    g.strokeStyle = c;
    g.lineWidth = 1.6;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * (rr + 3), y + Math.sin(a) * (rr + 3));
      g.lineTo(x + Math.cos(a) * (rr + 6), y + Math.sin(a) * (rr + 6));
      g.stroke();
    }
  }
  if (body === 'saturn') ring(rr * 1.9, rr * 0.55, Math.PI, Math.PI * 2);
  if (body === 'uranus') ring(rr * 0.5, rr * 1.7, Math.PI / 2, Math.PI * 1.5);
  disc();
  g.save();
  g.beginPath();
  g.arc(x, y, rr - 0.8, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = 'rgba(15,16,21,0.28)';
  if (body === 'jupiter') {
    g.fillRect(x - rr, y - rr * 0.45, rr * 2, rr * 0.25);
    g.fillRect(x - rr, y + rr * 0.15, rr * 2, rr * 0.3);
  }
  if (body === 'earth') {
    // two continents and a polar cap, flat
    g.fillStyle = 'rgba(95,180,138,0.95)';
    g.beginPath();
    g.ellipse(x - rr * 0.3, y - rr * 0.15, rr * 0.38, rr * 0.5, 0.5, 0, Math.PI * 2);
    g.ellipse(x + rr * 0.45, y + rr * 0.35, rr * 0.28, rr * 0.38, -0.4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(x - rr, y - rr, rr * 2, rr * 0.25);
  }
  if (body === 'neptune') g.fillRect(x - rr, y + rr * 0.1, rr * 2, rr * 0.25);
  if (body === 'mars') {
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(x - rr, y - rr, rr * 2, rr * 0.4);
  }
  if (body === 'mercury' || body === 'pluto') {
    // the shaded half, like a phase
    g.fillStyle = 'rgba(15,16,21,0.35)';
    g.fillRect(x, y - rr, rr, rr * 2);
  }
  g.restore();
  if (body === 'saturn') ring(rr * 1.9, rr * 0.55, 0, Math.PI);
  if (body === 'uranus') ring(rr * 0.5, rr * 1.7, -Math.PI / 2, Math.PI / 2);
  g.restore();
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
    g.shadowBlur = 8;
    g.shadowOffsetY = 3;
    drawMoon(g, S / 2, S / 2, S * 0.3, phase);
    g.restore();
    g.lineWidth = 2.4;
    g.strokeStyle = '#0f1015';
    g.beginPath();
    g.arc(S / 2, S / 2, S * 0.3, 0, Math.PI * 2);
    g.stroke();
  } else {
    g.scale(4, 4);
    drawPlanet(g, S / 8, S / 8, body, body === 'sun' ? 7.5 : 8); // room for Saturn's and Uranus's rings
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
