import * as THREE from 'three';
import { ink } from '../../core/theme';
import { GroupLayer, SkyContext } from './layer';
import { starTexture } from '../../core/sky-icons';
import { STARS } from '../sky-catalog';
import { SR } from './geometry';

/** The brightest stars as small flat sparks, sized by magnitude. */
export class StarsLayer extends GroupLayer {
  key = 'stars' as const;

  protected draw(c: SkyContext): void {
    const tex = starTexture();
    for (const s of STARS) {
      const h = c.sky.equToHor(s.ra, s.dec);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: ink('text'), transparent: true, opacity: h.alt < 0 ? 0.25 : 0.95, depthWrite: false, sizeAttenuation: false }));
      sp.scale.setScalar(Math.max(0.012, 0.03 - s.mag * 0.007));
      sp.position.copy(c.sky.dir(h.az, h.alt, SR * 0.995));
      this.group.add(sp);
      if (s.mag < 1.6) this.list.push({ kind: 'planet', id: 'star:' + s.name, name: s.name, obj: sp });
    }
  }
}
