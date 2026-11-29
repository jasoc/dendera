import * as THREE from 'three';
import { discRadius } from '../../core/sky-icons';
import { ink } from '../../core/theme';
import { SR } from './geometry';
import { onScreen, radiusOf, shine } from './fx';
import { GroupLayer, SkyContext } from './layer';
import { line } from './primitives';

/** The day's light: the Sun's arc from rising to setting, the twilight band, and in the solar view the Earth's night side. */
export class LightLayer extends GroupLayer {
  key = 'light' as const;
  private night?: ReturnType<typeof shine>;
  private readonly to = new THREE.Vector3();

  protected draw(c: SkyContext): void {
    const sun = c.moment?.sky.find((b) => b.id === 'sun');
    if (!sun) return;
    // Today's path: the Sun's declination, every hour angle.
    const dec = Math.asin(Math.sin((sun.longitude * Math.PI) / 180) * Math.sin((c.sky.eps * Math.PI) / 180)) * (180 / Math.PI);
    let run: THREE.Vector3[] = [];
    let up: boolean | null = null;
    const flush = () => {
      if (run.length > 1) line(run, up ? ink('gold') : ink('accent'), up ? 0.9 : 0.18, this.group);
    };
    for (let i = 0; i <= 180; i++) {
      const h = c.sky.equToHor(c.sky.lst - 180 + i * 2, dec);
      const p = c.sky.dir(h.az, h.alt, SR * 0.97);
      if (up !== null && up !== h.alt > -0.8) {
        run.push(p);
        flush();
        run = [];
      }
      up = h.alt > -0.8;
      run.push(p);
    }
    flush();
    // Twilight: where the Sun's path runs between 0 and −18° under the horizon.
    for (const alt of [-6, -12, -18]) line(Array.from({ length: 129 }, (_, i) => c.sky.dir((i / 128) * 360, alt)), ink('gold'), 0.22 + alt * 0.009, this.group);
    // The night side: a soft shadow on the disc itself, with the thin gold of dusk along its edge.
    this.night = shine(`
      uniform vec2 sun;
      void main() {
        float r = length(vP);
        float d = dot(vP, sun);
        float inside = smoothstep(1.0, 0.97, r);
        float dark = smoothstep(0.18, -0.4, d);
        float dusk = exp(-abs(d + 0.02) * 9.0);
        gl_FragColor = vec4(mix(vec3(0.0, 0.0, 0.02), vec3(0.95, 0.45, 0.15), dusk * 0.6), inside * max(dark * 0.72, dusk * 0.22) * alpha);
      }`, { sun: { value: new THREE.Vector2(1, 0) } });
    this.night.material.blending = THREE.NormalBlending;
    this.group.add(this.night);
  }

  frame(c: SkyContext): void {
    if (!this.night) return;
    const far = THREE.MathUtils.smoothstep(c.morph, 0.6, 1) * c.fade('light');
    const clear = 1 - THREE.MathUtils.smoothstep(c.morph, 0.05, 0.4);
    for (const ch of this.group.children) if (ch !== this.night) ch.visible = clear > 0.02;
    this.night.visible = far > 0.01;
    this.night.material.uniforms['alpha'].value = far;
    this.night.position.copy(c.earth.position);
    this.night.quaternion.copy(c.camera.quaternion);
    this.night.scale.setScalar(radiusOf(c.earth, discRadius('earth'), c.camera));
    onScreen(this.to.subVectors(c.solarOrigin, c.earth.position), c.camera, this.to);
    (this.night.material.uniforms['sun'].value as THREE.Vector2).set(this.to.x, this.to.y).normalize();
  }

  legend(c: SkyContext): string | null {
    const h = c.moment?.signals.find((s) => s.kind === 'photoperiod');
    const phase = c.moment?.signals.find((s) => s.kind === 'day-phase');
    return h ? [h.detail, phase?.detail].filter(Boolean).join(' · ') : null;
  }
}
