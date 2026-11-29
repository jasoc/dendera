import * as THREE from 'three';
import { ink } from '../../core/theme';
import { GroupLayer, SkyContext } from './layer';
import { SR } from './geometry';
import { line, sprite, wideText } from './primitives';

/** All 88 constellations (lines and names) and the stars to magnitude 5.5, from the d3-celestial catalogue. */
export class ConstellationsLayer extends GroupLayer {
  key = 'constellations' as const;
  data: { lines: [string, [number, number][][]][]; names: [string, string, number, number, number][]; stars: [number, number, number][] } | null = null;

  protected draw(c: SkyContext): void {
        const d = this.data;
    if (!d) return;
    const pos: number[] = [];
    for (const [ra, dec, mag] of d.stars) {
      if (mag < 1.6) continue;
      const h = c.sky.equToHor(ra, dec);
      const p = c.sky.dir(h.az, h.alt, SR * 1.01);
      pos.push(p.x, p.y, p.z);
    }
    this.group.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)),
      new THREE.PointsMaterial({ color: ink('text'), size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.6, depthWrite: false })));
    for (const [, segs] of d.lines) {
      for (const seg of segs) {
        const pts = seg.map(([ra, dec]) => { const h = c.sky.equToHor(ra, dec); return c.sky.dir(h.az, h.alt, SR * 1.005); });
        line(pts, ink('accent'), 0.3, this.group);
      }
    }
    for (const [, name, ra, dec, rank] of d.names) {
      if (rank > 2) continue;
      const h = c.sky.equToHor(ra, dec);
      const t = sprite(wideText(name.toUpperCase(), ink('accent')), '#ffffff', 0.9, rank === 1 ? 0.55 : 0.35);
      t.scale.set(0.9, 0.22, 1);
      t.position.copy(c.sky.dir(h.az, h.alt, SR));
      this.group.add(t);
    }
  }
}
