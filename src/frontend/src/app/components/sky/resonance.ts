import * as THREE from 'three';
import { discRadius } from '../../core/sky-icons';
import { radiusOf, shine } from './fx';
import { GroupLayer, SkyContext } from './layer';

/** The Earth's own note (Schumann): rings that leave the person, or the Earth, as strong as the resonance is. */
export class ResonanceLayer extends GroupLayer {
  key = 'resonance' as const;
  private rings?: ReturnType<typeof shine>;

  protected draw(c: SkyContext): void {
    this.rings = undefined;
    const v = c.moment?.signals.find((s) => s.kind === 'schumann')?.value;
    if (v === undefined || v === null) return;
    this.rings = shine(`
      uniform float force;
      void main() {
        float r = length(vP);
        float a = atan(vP.y, vP.x);
        float wave = 0.0;
        for (int i = 0; i < 4; i++) {
          float ph = fract(time * 0.11 + float(i) * 0.25);
          wave += exp(-abs(r - ph - 0.012 * sin(a * 6.0 + time)) * 46.0) * (1.0 - ph) * smoothstep(0.0, 0.15, ph);
        }
        gl_FragColor = vec4(mix(vec3(0.25, 0.95, 0.75), vec3(0.65, 0.45, 1.0), r), wave * force * alpha);
      }`, { force: { value: 0.25 + 0.65 * Math.min(1, v / 100) } });
    this.rings.rotation.x = -Math.PI / 2;
    this.group.add(this.rings);
  }

  frame(c: SkyContext): void {
    if (!this.rings) return;
    const solar = c.morph > 0.5;
    if (solar) this.rings.position.copy(c.earth.position);
    else this.rings.position.set(0, -0.55, 0);
    this.rings.scale.setScalar(solar ? radiusOf(c.earth, discRadius('earth'), c.camera) * 4.2 : 2.4);
    this.rings.material.uniforms['time'].value = c.time;
    this.rings.material.uniforms['alpha'].value = c.fade('resonance') * Math.abs(c.morph - 0.5) * 2;
  }

  legend(c: SkyContext): string | null {
    return c.moment?.signals.find((s) => s.kind === 'schumann')?.label ?? null;
  }
}
