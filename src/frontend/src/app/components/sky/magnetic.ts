import * as THREE from 'three';
import { ink } from '../../core/theme';
import { GroupLayer, SkyContext } from './layer';

const PARTICLES = 160;

/** The geomagnetic field: an aurora by Kp on the polar horizon; in the solar view the wind and the Earth's magnetosphere. */
export class MagneticLayer extends GroupLayer {
  key = 'magnetic' as const;
  private aurora?: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private wind?: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private shield?: THREE.Line;
  private speed = 400;

  private value(c: SkyContext, kind: string): number | null {
    return c.moment?.signals.find((s) => s.kind === kind)?.value ?? null;
  }

  protected draw(c: SkyContext): void {
    this.aurora = this.wind = this.shield = undefined;
    const kp = this.value(c, 'geomagnetic');
    const v = this.value(c, 'solar-wind');
    if (kp !== null && kp >= 2) {
      // A curtain on the side of the nearer pole: higher and wider as Kp grows.
      const N = 72;
      const span = 60 + kp * 18;
      const pole = c.sky.lat >= 0 ? 0 : 180;
      const pos: number[] = [];
      const uv: number[] = [];
      const index: number[] = [];
      for (let i = 0; i <= N; i++) {
        const az = pole - span / 2 + (i / N) * span;
        const low = c.sky.dir(az, 2 + Math.sin(i * 0.7) * 1.2, 4.1);
        const high = c.sky.dir(az, 8 + kp * 4 + Math.sin(i * 0.45) * 3, 4.1);
        pos.push(low.x, low.y, low.z, high.x, high.y, high.z);
        uv.push(i / N, 0, i / N, 1);
        if (i < N) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(index);
      this.aurora = new THREE.Mesh(g, new THREE.ShaderMaterial({
        uniforms: { low: { value: new THREE.Color(ink('ok')) }, high: { value: new THREE.Color(kp >= 5 ? ink('danger') : ink('accent')) }, time: { value: 0 }, alpha: { value: 1 }, force: { value: Math.min(1, kp / 7) } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          uniform vec3 low; uniform vec3 high; uniform float time; uniform float alpha; uniform float force; varying vec2 vUv;
          void main() {
            float rays = 0.55 + 0.45 * sin(vUv.x * 70.0 + sin(vUv.x * 23.0 + time * 0.5) * 2.5);
            float ends = smoothstep(0.0, 0.2, vUv.x) * smoothstep(0.0, 0.2, 1.0 - vUv.x);
            float a = (1.0 - vUv.y) * smoothstep(0.0, 0.08, vUv.y) * ends * rays * (0.25 + 0.75 * force);
            gl_FragColor = vec4(mix(low, high, vUv.y), a * alpha);
          }`,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      }));
      this.group.add(this.aurora);
    }
    this.speed = v ?? 400;
    if (v !== null) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(PARTICLES * 3), 3));
      this.wind = new THREE.Points(g, new THREE.PointsMaterial({ color: ink('gold'), size: 2, sizeAttenuation: false, transparent: true, opacity: 0.8, depthWrite: false }));
      this.wind.frustumCulled = false;
      this.group.add(this.wind);
      // The magnetopause: its nose moves with the wind, as (v/400)^(−1/3).
      const nose = 0.2 * Math.pow(v / 400, -1 / 3);
      const pts = Array.from({ length: 61 }, (_, i) => {
        const a = -2.2 + (i / 60) * 4.4;
        const r = nose * Math.pow(2 / (1 + Math.cos(a)), 0.58);
        return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
      });
      this.shield = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: ink('accent'), transparent: true, opacity: 0.9, depthWrite: false }));
      this.group.add(this.shield);
    }
  }

  frame(c: SkyContext): void {
    const f = c.fade('magnetic');
    if (this.aurora) {
      this.aurora.material.uniforms['time'].value = c.time;
      this.aurora.material.uniforms['alpha'].value = f * (1 - THREE.MathUtils.smoothstep(c.morph, 0.05, 0.4));
      this.aurora.visible = c.morph < 0.4;
    }
    const far = THREE.MathUtils.smoothstep(c.morph, 0.6, 1) * f;
    if (!this.wind || !this.shield) return;
    this.wind.visible = this.shield.visible = far > 0.01;
    if (far <= 0.01) return;
    const earth = c.earth.position;
    const to = earth.clone().sub(c.solarOrigin);
    const len = to.length();
    to.normalize();
    const side = new THREE.Vector3(-to.z, 0, to.x);
    const pos = this.wind.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < PARTICLES; i++) {
      const seed = (i * 0.61803) % 1;
      const u = (c.time * 0.1 * (this.speed / 400) + seed) % 1;
      const spread = (((i * 0.377) % 1) - 0.5) * 0.9;
      let d = u * len * 1.25;
      let s = spread * (0.25 + u);
      // It parts around the shield.
      const near = d - len;
      if (near > -0.28 && Math.abs(s) < 0.3) s += Math.sign(s || 1) * (0.3 - Math.abs(s)) * THREE.MathUtils.smoothstep(near, -0.28, 0);
      d = Math.max(0.25, d);
      pos.setXYZ(i, c.solarOrigin.x + to.x * d + side.x * s, c.solarOrigin.y + to.y * d + (((i * 0.83) % 1) - 0.5) * 0.08, c.solarOrigin.z + to.z * d + side.z * s);
    }
    pos.needsUpdate = true;
    this.wind.material.opacity = 0.8 * far;
    (this.shield.material as THREE.LineBasicMaterial).opacity = 0.9 * far;
    this.shield.position.copy(earth);
    this.shield.rotation.y = Math.atan2(to.z, -to.x);
  }

  legend(c: SkyContext): string | null {
    const kp = this.value(c, 'geomagnetic');
    const v = this.value(c, 'solar-wind');
    if (kp === null && v === null) return null;
    return c.i18n.t('sky.legend.magnetic', { kp: kp === null ? '–' : c.i18n.number(kp, 1), v: v === null ? '–' : Math.round(v) });
  }
}
