import * as THREE from 'three';
import { discRadius } from '../../core/sky-icons';
import { PLANET_COLORS } from '../../core/visuals';
import { onScreen, radiusOf, shine } from './fx';
import { GroupLayer, SkyContext } from './layer';

const AIR = 1.7;
const CORONA = 3.4;
interface Air { id: string; mesh: ReturnType<typeof shine> }

/** The air of every planet, lit from the Sun; the Sun's corona, livelier as its X-rays grow; the crown of the planet that rules the hour; a pulse on who stands still. */
export class AtmosphereLayer extends GroupLayer {
  key = 'atmosphere' as const;
  private airs: Air[] = [];
  private corona?: ReturnType<typeof shine>;
  private readonly to = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();

  protected draw(c: SkyContext): void {
    this.airs = [];
    const signals = c.moment?.signals ?? [];
    const ruler = signals.find((s) => s.kind === 'planetary-hour')?.tags['ruler'];
    const still = new Set(signals.filter((s) => s.kind === 'station').map((s) => s.tags['body']));
    for (const id of ['moon', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto']) {
      const color = new THREE.Color(id === 'earth' ? '#6fb6ff' : (PLANET_COLORS[id] ?? '#ffffff'));
      const mesh = shine(`
        uniform vec3 color; uniform vec2 sun; uniform float crown; uniform float still; uniform float thick;
        void main() {
          float r = length(vP) * ${AIR.toFixed(1)};
          vec2 n = vP / max(0.001, length(vP));
          float lit = 0.3 + 0.7 * smoothstep(-0.5, 0.9, dot(n, sun));
          float swirl = 0.85 + 0.15 * noise(n * 3.0 + time * 0.12);
          float out_ = exp(-(r - 1.0) * 6.5) * step(1.0, r) * smoothstep(${AIR.toFixed(1)}, 1.15, r);
          float rim = pow(clamp(r, 0.0, 1.0), 9.0) * 0.55 * step(r, 1.0);
          float a = (out_ * 0.75 + rim) * lit * swirl * thick;
          a += still * exp(-abs(r - 1.25 - 0.12 * sin(time * 1.6)) * 22.0) * 0.8;
          float rays = pow(0.5 + 0.5 * cos(atan(vP.y, vP.x) * 12.0 + time * 0.25), 10.0);
          a += crown * rays * exp(-(r - 1.0) * 4.0) * step(1.02, r) * smoothstep(${AIR.toFixed(1)}, 1.3, r);
          gl_FragColor = vec4(color + 0.25 * lit, a * alpha);
        }`, {
        color: { value: color }, sun: { value: new THREE.Vector2(1, 0) }, crown: { value: ruler === id ? 1 : 0 }, still: { value: still.has(id) ? 1 : 0 },
        thick: { value: id === 'moon' || id === 'mercury' || id === 'pluto' ? 0.4 : id === 'venus' || id === 'earth' ? 1.1 : 0.85 },
      });
      this.airs.push({ id, mesh });
      this.group.add(mesh);
    }
    const x = signals.find((s) => s.kind === 'xray-flare')?.value ?? 1e-7;
    this.corona = shine(`
      uniform float force;
      void main() {
        float r = length(vP) * ${CORONA.toFixed(1)};
        float a = atan(vP.y, vP.x);
        vec2 q = vec2(cos(a), sin(a));
        float tongues = fbm(q * 2.6 + vec2(time * 0.07, -time * 0.05)) * 0.7 + fbm(q * 6.0 - time * 0.11) * 0.3;
        float reach = 1.0 + (0.45 + 1.5 * force) * tongues;
        float glow = exp(-(r - 1.0) * 2.4) * 0.5 + smoothstep(reach + 0.35, 1.0, r) * 0.55;
        float edge = smoothstep(0.86, 1.02, r) * smoothstep(${CORONA.toFixed(1)}, 2.2, r);
        vec3 c = mix(vec3(1.0, 0.36, 0.06), vec3(1.0, 0.85, 0.45), exp(-(r - 1.0) * 2.0));
        gl_FragColor = vec4(c, glow * edge * alpha);
      }`, { force: { value: Math.max(0, Math.min(1, (Math.log10(Math.max(1e-8, x)) + 7.3) / 3)) } });
    this.group.add(this.corona);
  }

  frame(c: SkyContext): void {
    const f = c.fade('atmosphere');
    const sun = c.bodies.get('sun')?.sprite;
    for (const { id, mesh } of this.airs) {
      const sprite = id === 'earth' ? c.earth : c.bodies.get(id)?.sprite;
      mesh.visible = !!sprite?.visible;
      if (!sprite || !mesh.visible) continue;
      const r = radiusOf(sprite, discRadius(id), c.camera);
      mesh.position.copy(sprite.position);
      // Under the person's feet the Earth's air stays behind them.
      if (id === 'earth' && c.morph < 0.9) mesh.position.addScaledVector(this.to.subVectors(sprite.position, c.camera.position).normalize(), r * 0.9 * (1 - c.morph));
      mesh.quaternion.copy(c.camera.quaternion);
      mesh.scale.setScalar(r * AIR);
      const u = mesh.material.uniforms;
      u['time'].value = c.time;
      u['alpha'].value = f * (id === 'earth' ? 1 : (sprite.material as THREE.SpriteMaterial).opacity);
      if (!sun) continue;
      onScreen(this.to.subVectors(sun.position, sprite.position), c.camera, this.dir);
      (u['sun'].value as THREE.Vector2).set(this.dir.x, this.dir.y).normalize();
    }
    if (!this.corona || !sun) return;
    this.corona.position.copy(sun.position);
    this.corona.quaternion.copy(c.camera.quaternion);
    this.corona.scale.setScalar(radiusOf(sun, discRadius('sun'), c.camera) * CORONA);
    this.corona.material.uniforms['time'].value = c.time;
    this.corona.material.uniforms['alpha'].value = f * (sun.material as THREE.SpriteMaterial).opacity;
  }

  legend(c: SkyContext): string | null {
    return c.moment?.signals.find((s) => s.kind === 'xray-flare')?.label ?? null;
  }
}
