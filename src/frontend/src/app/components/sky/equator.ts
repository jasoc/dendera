import * as THREE from 'three';
import { ink } from '../../core/theme';
import { GroupLayer, SkyContext } from './layer';
import { line } from './primitives';

/** The celestial equator. */
export class EquatorLayer extends GroupLayer {
  key = 'equator' as const;

  protected draw(c: SkyContext): void {
    line(Array.from({ length: 129 }, (_, i) => { const h = c.sky.equToHor((i / 128) * 360, 0); return c.sky.dir(h.az, h.alt); }), ink('accent'), 0.35, this.group);
  }
}
