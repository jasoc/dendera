import * as THREE from 'three';
import { ink } from '../../core/theme';
import { SR } from './geometry';
import { GroupLayer, SkyContext } from './layer';
import { line } from './primitives';

/** The day's light: the Sun's arc from rising to setting, the twilight band, and in the solar view the Earth's night side. */
export class LightLayer extends GroupLayer {
  key = 'light' as const;
  private night?: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;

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
    this.night = new THREE.Mesh(new THREE.CircleGeometry(1, 32, 0, Math.PI), new THREE.MeshBasicMaterial({ color: ink('bg'), transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
    this.night.renderOrder = 4;
    this.group.add(this.night);
  }

  frame(c: SkyContext): void {
    if (!this.night) return;
    const far = THREE.MathUtils.smoothstep(c.morph, 0.6, 1) * c.fade('light');
    const clear = 1 - THREE.MathUtils.smoothstep(c.morph, 0.05, 0.4);
    for (const ch of this.group.children) if (ch !== this.night) ch.visible = clear > 0.02;
    this.night.visible = far > 0.01;
    this.night.material.opacity = 0.65 * far;
    this.night.position.copy(c.earth.position);
    this.night.quaternion.copy(c.camera.quaternion);
    // The half away from the Sun, as it looks from here.
    const a = c.earth.position.clone().project(c.camera);
    const b = c.solarOrigin.clone().project(c.camera);
    this.night.rotateZ(Math.atan2(b.y - a.y, (b.x - a.x) * c.camera.aspect) + Math.PI / 2);
    this.night.scale.setScalar(c.earth.scale.x * 0.42 * c.earth.position.distanceTo(c.camera.position));
  }

  legend(c: SkyContext): string | null {
    const h = c.moment?.signals.find((s) => s.kind === 'photoperiod');
    const phase = c.moment?.signals.find((s) => s.kind === 'day-phase');
    return h ? [h.detail, phase?.detail].filter(Boolean).join(' · ') : null;
  }
}
