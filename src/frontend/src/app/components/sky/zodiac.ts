import * as THREE from 'three';
import { ink } from '../../core/theme';
import { SIGNS, glyph } from '../../core/visuals';
import { RING } from './geometry';
import { GroupLayer, SkyContext } from './layer';
import { line, sprite, textTexture } from './primitives';

const R = RING * 10.2;

/** Around the solar system, the belt of the signs with the person's natal points set in it. */
export class ZodiacLayer extends GroupLayer {
  key = 'zodiac' as const;

  protected draw(c: SkyContext): void {
    const at = (lon: number, r: number) => new THREE.Vector3(Math.cos((lon * Math.PI) / 180) * r, 0, -Math.sin((lon * Math.PI) / 180) * r);
    const ring = (r: number, o: number) => line(Array.from({ length: 181 }, (_, i) => at(i * 2, r)), ink('gold'), o, this.group);
    ring(R, 0.5);
    ring(R * 1.012, 0.2);
    ring(R * 1.1, 0.4);
    SIGNS.forEach((s, i) => {
      line([at(i * 30, R), at(i * 30, R * 1.1)], ink('gold'), 0.5, this.group);
      for (const d of [10, 20]) line([at(i * 30 + d, R), at(i * 30 + d, R * 1.03)], ink('gold'), 0.35, this.group);
      const g = sprite(textTexture(glyph(s), ink('gold')), '#ffffff', 0.5, 0.9);
      g.position.copy(at(i * 30 + 15, R * 1.055));
      this.group.add(g);
    });
    for (const n of c.moment?.natal ?? []) {
      const m = sprite(textTexture(glyph(n.id).length <= 3 ? glyph(n.id) : '✦', ink('text')), '#ffffff', 0.3, 0.9);
      m.position.copy(at(n.longitude, R * 0.95));
      line([at(n.longitude, R * 0.975), at(n.longitude, R)], ink('text'), 0.7, this.group);
      this.group.add(m);
    }
  }

  frame(c: SkyContext): void {
    this.group.position.copy(c.solarOrigin);
    const s = 0.9 + 0.1 * c.morph;
    this.group.scale.setScalar(s);
  }
}
