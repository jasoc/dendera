import * as THREE from 'three';
import { discRadius } from '../../core/sky-icons';
import { NOISE, band, lay, radiusOf, shine } from './fx';
import { GroupLayer, SkyContext } from './layer';

const GRAINS = 520;
const SHELLS = [2.2, 3.1, 4.2];
const MERIDIANS = 8;
const [to, side, up, tmp] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

/**
 * The field between the Sun and the Earth: the wind as fine glowing dust (its speed, warm when the field points south and
 * opens the door), the Earth's lines bent by it into a tail, the shock in front; in the sky, the aurora as high as Kp.
 */
export class MagneticLayer extends GroupLayer {
  key = 'magnetic' as const;
  private aurora?: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private dust?: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private lines: { mesh: ReturnType<typeof band>; shell: number; turn: number }[] = [];
  private shock?: ReturnType<typeof shine>;
  private ring?: ReturnType<typeof shine>;
  private speed = 400;
  private kp = 0;

  private value(c: SkyContext, kind: string): number | null {
    return c.moment?.signals.find((s) => s.kind === kind)?.value ?? null;
  }

  protected draw(c: SkyContext): void {
    this.aurora = this.dust = this.shock = this.ring = undefined;
    this.lines = [];
    this.kp = this.value(c, 'geomagnetic') ?? 2;
    this.speed = this.value(c, 'solar-wind') ?? 400;
    const bz = this.value(c, 'imf-bz') ?? 0;
    const open = THREE.MathUtils.clamp(-bz / 8, 0, 1);
    const storm = THREE.MathUtils.clamp((this.kp - 2) / 5, 0, 1);
    this.curtain(c);

    const seed = new Float32Array(GRAINS * 3);
    for (let i = 0; i < GRAINS * 3; i++) seed[i] = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(GRAINS * 3), 3));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 3));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(new Float32Array(GRAINS), 1));
    this.dust = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { alpha: { value: 1 }, warm: { value: open }, size: { value: 3 } },
      vertexShader: 'attribute float glow; attribute vec3 seed; uniform float size; varying float vG; varying float vS; void main() { vG = glow; vS = abs(seed.z); vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * (0.6 + 1.6 * vS) * (14.0 / max(1.0, -mv.z)); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float alpha; uniform float warm; varying float vG; varying float vS; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-r * r * 5.0) * vG * alpha; vec3 c = mix(mix(vec3(0.95, 0.75, 0.4), vec3(0.5, 0.75, 1.0), vS), vec3(1.0, 0.25, 0.2), warm * 0.8); gl_FragColor = vec4(c, a * 0.75); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 3;
    this.group.add(this.dust);

    for (const shell of SHELLS) for (let k = 0; k < MERIDIANS; k++) {
      const mesh = band(`
        uniform vec3 color; uniform float storm;
        void main() {
          float across = pow(1.0 - abs(vUv.y * 2.0 - 1.0), 2.5);
          float flow = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(vUv.x * 14.0 - time * (1.0 + 2.0 * storm)), 3.0);
          float ends = smoothstep(0.0, 0.12, vUv.x) * smoothstep(0.0, 0.12, 1.0 - vUv.x);
          float poles = 1.0 - abs(vUv.x * 2.0 - 1.0);
          gl_FragColor = vec4(mix(color, vec3(1.0, 0.3, 0.35), storm * (1.0 - poles)), across * flow * ends * (0.28 + 0.4 * storm) * alpha);
        }`, { color: { value: new THREE.Color(shell < 3 ? '#4fe3c0' : '#7f8cff') }, storm: { value: storm } });
      this.lines.push({ mesh, shell, turn: (k / MERIDIANS) * Math.PI * 2 });
      this.group.add(mesh);
    }
    this.shock = shine(`
      uniform vec2 sun; uniform float force;
      void main() {
        float r = length(vP);
        float facing = dot(vP / max(r, 0.001), sun);
        float arc = exp(-abs(r - 0.72 + 0.05 * fbm(vP * 4.0 + time * 0.3)) * 26.0) * smoothstep(0.1, 0.95, facing);
        float haze = exp(-abs(r - 0.6) * 6.0) * smoothstep(0.0, 1.0, facing) * 0.25;
        gl_FragColor = vec4(mix(vec3(0.35, 0.7, 1.0), vec3(1.0, 0.45, 0.3), force), (arc + haze) * (0.35 + 0.5 * force) * alpha);
      }`, { sun: { value: new THREE.Vector2(1, 0) }, force: { value: THREE.MathUtils.clamp((this.speed - 350) / 400, 0, 1) } });
    this.group.add(this.shock);
    // The auroral ovals on the two poles of the disc.
    this.ring = shine(`
      uniform float force;
      void main() {
        float pole = min(length((vP - vec2(0.0, 0.5)) * vec2(1.0, 2.6)), length((vP + vec2(0.0, 0.5)) * vec2(1.0, 2.6)));
        float oval = exp(-abs(pole - 0.28 - 0.05 * fbm(vP * 7.0 + time * 0.5)) * 24.0);
        float rays = 0.6 + 0.4 * sin(vP.x * 40.0 + time * 2.0);
        gl_FragColor = vec4(mix(vec3(0.2, 1.0, 0.55), vec3(1.0, 0.3, 0.5), force), oval * rays * force * alpha * step(length(vP) , 1.0));
      }`, { force: { value: Math.min(1, 0.15 + storm) } });
    this.group.add(this.ring);
  }

  /** The aurora: a curtain on the side of the nearer pole. */
  private curtain(c: SkyContext): void {
    if (this.kp < 1) return;
    const K = 96;
    const span = 70 + this.kp * 18;
    const pole = c.sky.lat >= 0 ? 0 : 180;
    const pos: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= K; i++) {
      const az = pole - span / 2 + (i / K) * span;
      const low = c.sky.dir(az, 2 + Math.sin(i * 0.23) * 2, 4.1);
      const high = c.sky.dir(az + Math.sin(i * 0.31) * 2, 12 + this.kp * 4.5 + Math.sin(i * 0.19) * 5, 4.1);
      pos.push(low.x, low.y, low.z, high.x, high.y, high.z);
      uv.push(i / K, 0, i / K, 1);
      if (i < K) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    this.aurora = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, alpha: { value: 1 }, force: { value: Math.min(1, 0.2 + this.kp / 8) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float time; uniform float alpha; uniform float force; varying vec2 vUv; ${NOISE}
        void main() {
          float fold = fbm(vec2(vUv.x * 9.0 + time * 0.06, time * 0.05));
          float rays = 0.5 + 0.5 * noise(vec2(vUv.x * 90.0 + fold * 12.0, time * 0.4));
          float ends = smoothstep(0.0, 0.22, vUv.x) * smoothstep(0.0, 0.22, 1.0 - vUv.x);
          float tall = smoothstep(0.0, 0.1, vUv.y) * pow(1.0 - vUv.y, 1.4 + fold);
          vec3 c = mix(vec3(0.15, 0.95, 0.5), mix(vec3(0.45, 0.3, 0.95), vec3(1.0, 0.2, 0.3), force), smoothstep(0.2, 0.95, vUv.y));
          gl_FragColor = vec4(c, tall * rays * ends * (0.35 + fold) * force * alpha);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    this.group.add(this.aurora);
  }

  frame(c: SkyContext): void {
    const f = c.fade('magnetic');
    if (this.aurora) {
      this.aurora.visible = c.morph < 0.4;
      this.aurora.material.uniforms['time'].value = c.time;
      this.aurora.material.uniforms['alpha'].value = f * (1 - THREE.MathUtils.smoothstep(c.morph, 0.05, 0.4));
    }
    const far = THREE.MathUtils.smoothstep(c.morph, 0.6, 1) * f;
    const on = far > 0.01 && !!this.dust;
    for (const m of [this.dust, this.shock, this.ring, ...this.lines.map((l) => l.mesh)]) if (m) m.visible = on;
    if (!on) return;
    const earth = c.earth.position;
    const R = radiusOf(c.earth, discRadius('earth'), c.camera);
    to.subVectors(earth, c.solarOrigin);
    const len = to.length();
    to.normalize();
    up.set(0, 1, 0);
    side.crossVectors(up, to).normalize();
    // The nose moves with the wind, as (v/400)^(−1/3).
    const nose = Math.pow(this.speed / 400, -1 / 3);

    for (const l of this.lines) {
      const day = Math.cos(l.turn);
      lay(l.mesh, (u, out) => {
        const th = 0.16 + u * (Math.PI - 0.32);
        const r = l.shell * R * Math.sin(th) ** 2;
        const x = Math.cos(l.turn) * r * Math.sin(th);
        const stretch = x < 0 ? 0.72 * nose : 1 + 0.9 * Math.min(1, x / (R * 4));
        return out.copy(earth).addScaledVector(to, x * stretch).addScaledVector(side, Math.sin(l.turn) * r * Math.sin(th) * 0.9).addScaledVector(up, r * Math.cos(th));
      }, () => R * (day < 0 ? 0.05 : 0.07), c.camera);
      l.mesh.material.uniforms['time'].value = c.time + l.turn;
      l.mesh.material.uniforms['alpha'].value = far;
    }

    const pos = this.dust!.geometry.getAttribute('position') as THREE.BufferAttribute;
    const seed = this.dust!.geometry.getAttribute('seed') as THREE.BufferAttribute;
    const glow = this.dust!.geometry.getAttribute('glow') as THREE.BufferAttribute;
    const wall = R * 3 * nose;
    for (let i = 0; i < GRAINS; i++) {
      const u = (((c.time * 0.07 * (this.speed / 400) + Math.abs(seed.getX(i))) % 1) + 1) % 1;
      const d = u * (len + R * 9);
      const near = d - len;
      let s = seed.getY(i) * (0.06 + 0.55 * u);
      let h = seed.getZ(i) * (0.04 + 0.3 * u);
      // It parts around the field and closes far behind it.
      const part = THREE.MathUtils.smoothstep(near, -wall * 1.6, 0) * (1 - THREE.MathUtils.smoothstep(near, R * 5, R * 9));
      const out = Math.hypot(s, h) || 0.001;
      const push = Math.max(0, wall * 1.1 - out) * part;
      s += (s / out) * push;
      h += (h / out) * push;
      tmp.copy(c.solarOrigin).addScaledVector(to, d).addScaledVector(side, s).addScaledVector(up, h);
      pos.setXYZ(i, tmp.x, tmp.y, tmp.z);
      glow.setX(i, THREE.MathUtils.smoothstep(u, 0.02, 0.2) * (1 - THREE.MathUtils.smoothstep(u, 0.75, 1)) * (0.35 + 0.65 * Math.abs(seed.getZ(i))));
    }
    pos.needsUpdate = glow.needsUpdate = true;
    this.dust!.material.uniforms['alpha'].value = far;
    this.dust!.material.uniforms['size'].value = 4.5 * Math.min(2, devicePixelRatio);

    tmp.copy(to).negate().transformDirection(c.camera.matrixWorldInverse);
    const q = c.camera.quaternion;
    this.shock!.position.copy(earth);
    this.shock!.quaternion.copy(q);
    this.shock!.scale.setScalar(R * 5.6 * nose);
    (this.shock!.material.uniforms['sun'].value as THREE.Vector2).set(tmp.x, tmp.y).normalize();
    this.ring!.position.copy(earth);
    this.ring!.quaternion.copy(q);
    this.ring!.scale.setScalar(R);
    for (const m of [this.shock!, this.ring!]) {
      m.material.uniforms['time'].value = c.time;
      m.material.uniforms['alpha'].value = far;
    }
  }

  legend(c: SkyContext): string | null {
    const kp = this.value(c, 'geomagnetic');
    const v = this.value(c, 'solar-wind');
    if (kp === null && v === null) return null;
    return c.i18n.t('sky.legend.magnetic', { kp: kp === null ? '–' : c.i18n.number(kp, 1), v: v === null ? '–' : Math.round(v) });
  }
}
