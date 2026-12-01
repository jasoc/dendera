import * as THREE from 'three';
import { discRadius } from '../../core/sky-icons';
import { ink } from '../../core/theme';
import { onScreen, radiusOf, shine } from './fx';
import { SR } from './geometry';
import { GroupLayer, SkyContext } from './layer';
import { line } from './primitives';

const LIT = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];

/** The Sun's light: its arc over the person from rising to setting, the twilights, and in the solar system the day and night of every planet. */
export class LightLayer extends GroupLayer {
  key = 'light' as const;
  private shades: { id: string; mesh: ReturnType<typeof shine> }[] = [];
  private readonly sky = new THREE.Group();
  private readonly to = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  protected draw(c: SkyContext): void {
    this.shades = LIT.map((id) => {
      // The disc as a ball: where its surface turns away from the Sun it darkens, with a warm thread at dusk.
      const mesh = shine(`
        uniform vec3 sun;
        void main() {
          float r = length(vP);
          if (r > 1.0) discard;
          vec3 n = vec3(vP, sqrt(1.0 - r * r));
          float d = dot(n, sun);
          float dark = smoothstep(0.5, -0.8, d);
          float dusk = exp(-pow((d - 0.06) * 5.0, 2.0));
          float edge = smoothstep(1.0, 0.93, r);
          gl_FragColor = vec4(mix(vec3(0.06, 0.035, 0.07), vec3(0.55, 0.25, 0.12), dusk * 0.3 * (1.0 - dark)), edge * (dark * 0.34 + dusk * 0.03) * alpha);
        }`, { sun: { value: new THREE.Vector3(0, 0, 1) } });
      mesh.material.blending = THREE.NormalBlending;
      mesh.renderOrder = 2.5;
      this.group.add(mesh);
      return { id, mesh };
    });
    const g = this.sky;
    g.clear();
    this.group.add(g);
    const sun = c.moment?.sky.find((b) => b.id === 'sun');
    if (!sun) return;
    // Today's path: the Sun's declination, every hour angle.
    const dec = Math.asin(Math.sin((sun.longitude * Math.PI) / 180) * Math.sin((c.sky.eps * Math.PI) / 180)) * (180 / Math.PI);
    let run: THREE.Vector3[] = [];
    let up: boolean | null = null;
    const flush = () => { if (run.length > 1) line(run, up ? ink('gold') : ink('accent'), up ? 0.9 : 0.18, g); };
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
    for (const alt of [-6, -12, -18]) line(Array.from({ length: 129 }, (_, i) => c.sky.dir((i / 128) * 360, alt)), ink('gold'), 0.22 + alt * 0.009, g);
  }

  frame(c: SkyContext): void {
    const f = c.fade('light');
    const far = THREE.MathUtils.smoothstep(c.morph, 0.5, 1) * f;
    this.sky.visible = c.morph < 0.3;
    for (const { id, mesh } of this.shades) {
      const sprite = id === 'earth' ? c.earth : c.bodies.get(id)?.sprite;
      mesh.visible = !!sprite && far > 0.01;
      if (!sprite || !mesh.visible) continue;
      const r = radiusOf(sprite, discRadius(id), c.camera);
      // A little nearer than its planet, so the two never fight for the same depth.
      mesh.position.copy(sprite.position).addScaledVector(this.eye.subVectors(c.camera.position, sprite.position).normalize(), r * 0.2);
      mesh.quaternion.copy(c.camera.quaternion);
      mesh.scale.setScalar(r * 1.01);
      onScreen(this.to.subVectors(c.solarOrigin, sprite.position), c.camera, this.to);
      (mesh.material.uniforms['sun'].value as THREE.Vector3).copy(this.to).normalize();
      mesh.material.uniforms['alpha'].value = far * (sprite.material as THREE.SpriteMaterial).opacity;
    }
  }

  legend(c: SkyContext): string | null {
    const h = c.moment?.signals.find((s) => s.kind === 'photoperiod');
    const phase = c.moment?.signals.find((s) => s.kind === 'day-phase');
    return h ? [h.detail, phase?.detail].filter(Boolean).join(' · ') : null;
  }
}
