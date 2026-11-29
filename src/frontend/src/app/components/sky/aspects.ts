import * as THREE from 'three';
import { band, lay } from './fx';
import { GroupLayer, SkyContext } from './layer';

const QUALITY: Record<string, string> = { conjunction: '#ffd27a', opposition: '#ff4d4a', square: '#ff6b3d', trine: '#4fe0b0', sextile: '#6fa8ff' };
interface Arc { a: string; b: string; mesh: ReturnType<typeof band> }
const [A, B, M] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

/** The aspects of the sky now: an arch of light between two bodies, warm when they pull, cool when they help, brighter when exact. */
export class AspectsLayer extends GroupLayer {
  key = 'aspects' as const;
  private arcs: Arc[] = [];

  protected draw(c: SkyContext): void {
    this.arcs = [];
    for (const s of (c.moment?.signals ?? []).filter((x) => x.kind === 'sky-aspect').sort((x, y) => y.intensity - x.intensity).slice(0, 12)) {
      const [a, b] = [s.tags['bodyA'], s.tags['bodyB']];
      const color = QUALITY[s.tags['aspect']];
      if (!a || !b || !color) continue;
      const mesh = band(`
        uniform vec3 color; uniform float force;
        void main() {
          float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
          float core = pow(across, 6.0) + pow(across, 2.0) * 0.25;
          float ends = smoothstep(0.02, 0.18, vUv.x) * smoothstep(0.02, 0.18, 1.0 - vUv.x);
          float pulse = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(vUv.x * 9.0 - time * 1.3), 3.0);
          gl_FragColor = vec4(color, core * ends * pulse * force * alpha);
        }`, { color: { value: new THREE.Color(color) }, force: { value: 0.25 + 0.6 * s.intensity } });
      this.arcs.push({ a, b, mesh });
      this.group.add(mesh);
    }
  }

  frame(c: SkyContext): void {
    const f = c.fade('aspects');
    for (const x of this.arcs) {
      const [a, b] = [c.bodies.get(x.a)?.sprite, c.bodies.get(x.b)?.sprite];
      x.mesh.visible = !!a && !!b && f > 0.01;
      if (!a || !b || !x.mesh.visible) continue;
      A.copy(a.position);
      B.copy(b.position);
      M.lerpVectors(A, B, 0.5).y += A.distanceTo(B) * 0.22 * c.morph;
      const curve = new THREE.QuadraticBezierCurve3(A, M, B);
      lay(x.mesh, (u, out) => curve.getPoint(u, out), () => 0.016 + 0.014 * c.morph, c.camera);
      x.mesh.material.uniforms['time'].value = c.time;
      x.mesh.material.uniforms['alpha'].value = f;
    }
  }
}
