import * as THREE from 'three';
import { DEvent } from '../../core/models';
import { discRadius } from '../../core/sky-icons';
import { ink } from '../../core/theme';
import { GroupLayer, SkyContext } from './layer';
import { PLANET_COLORS } from '../../core/visuals';

interface Ribbon { body: string; node: string; color: THREE.Color; width: number; mesh: THREE.Mesh; shell: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; strong: boolean }

/** Which planets reach which nodes: the selected event's, otherwise the strongest readings of the moment. */
export class RibbonsLayer extends GroupLayer {
  key = 'influences' as const;
  private ribbons: Ribbon[] = [];

  protected draw(c: SkyContext): void {
    const [m, ev, node] = [c.moment, c.event, c.node];
    this.ribbons = [];
    if (!m) return;
    const bodiesOf = (e: DEvent) => Object.entries(e.subjects).filter(([k]) => /^(body|transitBody|bodyA|bodyB)$/.test(k)).flatMap(([, v]) => v.split(','));
    const pairs: { body: string; node: string; weight: number; strong: boolean }[] = [];
    // The influences of the moment are always there; the selection's own are added first, stronger.
    const add = (e: DEvent, zones: number, weight: number, strong: boolean) => {
      for (const b of bodiesOf(e)) for (const z of e.zones.filter((z) => c.anchors[z]).slice(0, zones)) {
        if (!pairs.some((p) => p.body === b && p.node === z)) pairs.push({ body: b, node: z, weight, strong });
      }
    };
    if (ev) add(ev, 4, 1, true);
    for (const r of m.events.filter((e) => e.family === 'reading').sort((a, b) => b.weight - a.weight)) {
      if (pairs.length >= 12) break;
      add(r, 2, Math.min(1, r.weight), !!node && r.zones.includes(node));
    }
    const N = 32;
    const index: number[] = [];
    for (let i = 0; i < N; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    for (const p of pairs.slice(0, 12)) {
      if (!c.bodies.has(p.body)) continue;
      const color = new THREE.Color(PLANET_COLORS[p.body] ?? ink('gold'));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((N + 1) * 6), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: N + 1 }, (_, i) => [i / N, 0, i / N, 1]).flat(), 2));
      g.setIndex(index);
      const mesh = new THREE.Mesh(g, ribbonMaterial(color));
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      mesh.material.opacity = p.strong ? 1 : 0.6 + 0.3 * p.weight;
      this.group.add(mesh);
      const shell = shellMesh(color);
      this.group.add(shell);
      this.ribbons.push({ body: p.body, node: p.node, color, width: p.strong ? 0.07 : 0.035 + 0.03 * p.weight, mesh, shell, strong: p.strong });
    }
  }

  /** Each ribbon follows its planet and its node: a soft curved band facing the camera, wider at the planet. */
  frame(c: SkyContext): void {
    const e = c.morph;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const mid = new THREE.Vector3();
    const p = new THREE.Vector3();
    const t = new THREE.Vector3();
    const side = new THREE.Vector3();
    const view = new THREE.Vector3();
    for (const r of this.ribbons) {
      const body = c.bodies.get(r.body);
      const node = c.nodeSprites.get(r.node);
      if (!body || !node) continue;
      a.copy(body.sprite.position);
      node.getWorldPosition(b);
      const len = a.distanceTo(b);
      mid.lerpVectors(a, b, 0.5).add(new THREE.Vector3(0, 0.18 * len, 0));
      // The band is born on the ball's surface, on the side facing its node: never cut across the middle of the disc.
      const radius = body.sprite.scale.x * discRadius(r.body) * a.distanceTo(c.camera.position);
      const out = t.subVectors(mid, a).normalize().clone();
      r.shell.position.copy(a).addScaledVector(view.subVectors(c.camera.position, a).normalize(), radius * 0.15);
      r.shell.quaternion.copy(c.camera.quaternion);
      r.shell.scale.setScalar(radius * 1.8);
      r.shell.material.uniforms['dir'].value.copy(out).applyQuaternion(c.camera.quaternion.clone().invert());
      r.shell.material.uniforms['time'].value = c.time;
      r.shell.material.uniforms['alpha'].value = (r.mesh.material as THREE.Material).opacity;
      a.addScaledVector(out, radius * 0.8);
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const pos = r.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const N = pos.count / 2 - 1;
      const width = r.width * (1 + 1.6 * e);
      const prev = new THREE.Vector3();
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        curve.getPoint(u, p);
        curve.getTangent(u, t);
        view.subVectors(c.camera.position, p).normalize();
        const taper = width * (0.3 + 0.7 * (1 - u));
        const soak = THREE.MathUtils.smoothstep(u, 0, 0.25);
        side.crossVectors(t, view);
        // Where the stream runs toward the camera the band narrows to nothing instead of folding on itself.
        const across = THREE.MathUtils.smoothstep(side.length(), 0.05, 0.45);
        side.normalize();
        if (side.dot(prev) < 0) side.negate();
        prev.copy(side);
        side.multiplyScalar(THREE.MathUtils.lerp(Math.max(radius * 0.9, taper), taper, soak) * across);
        pos.setXYZ(2 * i, p.x + side.x, p.y + side.y, p.z + side.z);
        pos.setXYZ(2 * i + 1, p.x - side.x, p.y - side.y, p.z - side.z);
      }
      pos.needsUpdate = true;
      const mat = r.mesh.material as THREE.ShaderMaterial;
      mat.uniforms['time'].value = c.time;
      mat.uniforms['alpha'].value = mat.opacity * (0.75 + 0.5 * e);
    }
  }
}

function ribbonMaterial(color: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: color }, time: { value: 0 }, alpha: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 color; uniform float time; uniform float alpha; varying vec2 vUv;
      void main() {
        float edge = pow(1.0 - abs(vUv.y * 2.0 - 1.0), 1.8);
        float along = smoothstep(0.0, 0.2, vUv.x) * (1.0 - 0.8 * smoothstep(0.55, 1.0, vUv.x));
        float flow = 0.6 + 0.4 * sin(vUv.x * 16.0 - time * 2.4);
        gl_FragColor = vec4(color * (0.75 + 0.2 * edge), edge * along * flow * alpha * 0.55);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

/**
 * The light an influence leaves on its planet, shaded as if the icon were a 3D ball: it wraps the side the stream
 * leaves from and spills a little past the rim. A camera-facing plane 1.8 times the disc.
 */
function shellMesh(color: THREE.Color): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { color: { value: color }, dir: { value: new THREE.Vector3(0, 0, 1) }, alpha: { value: 1 }, time: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy * 1.8; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 color; uniform vec3 dir; uniform float alpha; uniform float time; varying vec2 vP;
      void main() {
        float r = length(vP);
        vec3 n = r < 1.0 ? vec3(vP, sqrt(1.0 - r * r)) : vec3(vP / r, 0.0);
        float facing = max(dot(n, dir), 0.0);
        float inside = pow(facing, 2.0) * 0.85 + 0.18 * pow(1.0 - n.z, 2.0);
        float halo = exp(-(r - 1.0) * 4.5) * (0.18 + 0.85 * pow(facing, 2.0)) * (1.0 - smoothstep(1.4, 1.8, r));
        float edge = smoothstep(0.98, 1.02, r);
        gl_FragColor = vec4(color, mix(inside, halo, edge) * alpha * 0.5 * (0.9 + 0.1 * sin(time * 2.4)));
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  mesh.renderOrder = 3;
  return mesh;
}
