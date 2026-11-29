import * as THREE from 'three';
import { ink } from '../../core/theme';
import { GroupLayer, SkyContext } from './layer';
import { D, LAT_GAIN, ORBIT, RANK, RING } from './geometry';
import { line } from './primitives';

/** The orbit rings of the compact solar system (they fade in with the zoom-out). */
export class SolarLayer extends GroupLayer {
  key = null;

  protected draw(_: SkyContext): void {
    for (const [body, rank] of Object.entries(RANK)) {
      const r = rank * RING;
      // The same compression as the planets (`compact`), so each one rides its own line above or below the plane.
      const [incl, node] = ORBIT[body];
      const pts = Array.from({ length: 129 }, (_, i) => {
        const lon = (i / 128) * Math.PI * 2;
        const lat = Math.atan(Math.tan(incl * D) * Math.sin(lon - node * D)) * LAT_GAIN;
        return new THREE.Vector3(Math.cos(lon) * Math.cos(lat) * r, Math.sin(lat) * r, -Math.sin(lon) * Math.cos(lat) * r);
      });
      line(pts, ink('accent'), body === 'earth' ? 0.22 : body === 'pluto' ? 0.05 : 0.09, this.group);
    }
    // A faint disc of the plane, and the Earth's place glowing: that is the person.
    const disc = new THREE.Mesh(new THREE.RingGeometry(RING * 0.6, RING * 9.4, 96), new THREE.MeshBasicMaterial({ color: ink('accent'), transparent: true, opacity: 0.035, side: THREE.DoubleSide, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2;
    this.group.add(disc);
  }
}
