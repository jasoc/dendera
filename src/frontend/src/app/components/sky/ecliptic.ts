import * as THREE from 'three';
import { ink } from '../../core/theme';
import { GroupLayer, SkyContext } from './layer';
import { SIGNS, glyph } from '../../core/visuals';
import { line, sprite, textTexture } from './primitives';

/** The ecliptic with its twelve signs. */
export class EclipticLayer extends GroupLayer {
  key = 'ecliptic' as const;

  protected draw(c: SkyContext): void {
    line(Array.from({ length: 181 }, (_, i) => c.sky.eclPoint(i * 2)), ink('gold'), 0.55, this.group);
    SIGNS.forEach((sign, i) => {
      line([c.sky.eclPoint(i * 30, -2.5), c.sky.eclPoint(i * 30, 2.5)], ink('gold'), 0.45, this.group);
      const g = sprite(textTexture(glyph(sign), ink('gold')), '#ffffff', 0.3, 0.85);
      g.position.copy(c.sky.eclPoint(i * 30 + 15, 4.5));
      this.group.add(g);
    });
  }
}
