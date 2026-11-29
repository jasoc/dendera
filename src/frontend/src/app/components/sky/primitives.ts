import * as THREE from 'three';
import { fontOf } from '../../core/theme';

export function line(points: THREE.Vector3[], color: string, opacity: number, group: THREE.Object3D): THREE.Line {
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  group.add(l);
  return l;
}

export function sprite(tex: THREE.Texture, color: string, size: number, opacity: number): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.set(size, size, 1);
  return s;
}

/** Empties a group (but its first `keep` children), freeing the geometries. */
export function clear(g: THREE.Group, keep = 0): void {
  for (const c of g.children.slice(keep)) {
    g.remove(c);
    c.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}

export function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.22, 'rgba(255,255,255,.6)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const textCache = new Map<string, THREE.Texture>();

export function textTexture(text: string, color: string): THREE.Texture {
  const key = text + color;
  const hit = textCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.font = `${text.length > 2 ? 44 : 64}px "Segoe UI Symbol", "Noto Sans Symbols", "DejaVu Sans", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 68);
  const t = new THREE.CanvasTexture(c);
  textCache.set(key, t);
  return t;
}

export function wideText(text: string, color: string): THREE.Texture {
  const key = 'w' + text + color;
  const hit = textCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.font = fontOf('ui', 54, 500);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 66, 500);
  const t = new THREE.CanvasTexture(c);
  textCache.set(key, t);
  return t;
}
