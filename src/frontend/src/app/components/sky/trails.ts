import * as THREE from 'three';
import { PLANET_COLORS } from '../../core/visuals';
import { band, lay } from './fx';
import { GroupLayer, SkyContext } from './layer';

interface Trail { id: string; mesh: ReturnType<typeof band>; arc: number }
const p = new THREE.Vector3();

/** The way each planet came along its orbit, longer for the fast ones; who is retrograde leaves a red one, with light running backwards. */
export class TrailsLayer extends GroupLayer {
  key = 'trails' as const;
  private list2: Trail[] = [];

  protected draw(c: SkyContext): void {
    this.list2 = [];
    for (const b of c.moment?.sky ?? []) {
      if (['sun', 'moon', 'north-node'].includes(b.id)) continue;
      const back = b.retrograde;
      const mesh = band(`
        uniform vec3 color; uniform float back;
        void main() {
          float across = pow(1.0 - abs(vUv.y * 2.0 - 1.0), 2.0);
          float body = pow(vUv.x, 1.8);
          float run = pow(0.5 + 0.5 * sin(vUv.x * 18.0 + time * mix(-2.2, 2.2, back)), 4.0);
          gl_FragColor = vec4(mix(color, vec3(1.0, 0.22, 0.16), back * 0.75) * (0.8 + run * 0.6), across * body * (0.55 + 0.45 * run) * alpha * 0.8);
        }`, { color: { value: new THREE.Color(PLANET_COLORS[b.id] ?? '#ffffff') }, back: { value: back ? 1 : 0 } });
      this.list2.push({ id: b.id, mesh, arc: Math.min(1.5, 0.28 + Math.abs(b.speed) * 0.85) });
      this.group.add(mesh);
    }
  }

  frame(c: SkyContext): void {
    const f = c.fade('trails') * THREE.MathUtils.smoothstep(c.morph, 0.55, 1);
    for (const t of this.list2) {
      const body = c.bodies.get(t.id);
      t.mesh.visible = !!body && f > 0.01;
      if (!body || !t.mesh.visible) continue;
      p.copy(body.sprite.position).sub(c.solarOrigin);
      const [r, y, a] = [Math.hypot(p.x, p.z), p.y, Math.atan2(-p.z, p.x)];
      lay(t.mesh, (u, out) => { const k = a - t.arc * (1 - u); return out.set(Math.cos(k) * r, y * (0.4 + 0.6 * u), -Math.sin(k) * r).add(c.solarOrigin); }, (u) => 0.008 + 0.05 * u * u, c.camera);
      t.mesh.material.uniforms['time'].value = c.time;
      t.mesh.material.uniforms['alpha'].value = f;
    }
  }
}
