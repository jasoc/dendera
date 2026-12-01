import * as THREE from 'three';
import { ink } from '../../core/theme';
import { GroupLayer, SkyContext } from './layer';
import { SR } from './geometry';
import { line, sprite, textTexture } from './primitives';

/** The ground, the altitude circles, the meridian and the cardinal points. */
export class HorizonLayer extends GroupLayer {
  key = 'horizon' as const;

  protected draw(c: SkyContext): void {
    this.group.add(ground());
    for (const alt of [30, 60]) line(Array.from({ length: 129 }, (_, i) => c.sky.dir((i / 128) * 360, alt)), ink('accent'), 0.08, this.group);
    line(Array.from({ length: 129 }, (_, i) => c.sky.dir((i / 128) * 360, 0)), ink('accent'), 0.4, this.group);
    line(Array.from({ length: 65 }, (_, i) => c.sky.dir(0, -10 + (i / 64) * 200)), ink('accent'), 0.08, this.group);
    for (const [label, az] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]] as const) {
      const t = sprite(textTexture(label, ink('accent')), '#ffffff', 0.32, 0.9);
      t.position.copy(c.sky.dir(az, 3));
      this.group.add(t);
    }
  }
}

/** The ground: a translucent disc engraved with luminous rings and the 24 directions. */
function ground(): THREE.Group {
  const g = new THREE.Group();
  const stone = new THREE.Mesh(new THREE.CircleGeometry(SR, 96), new THREE.MeshBasicMaterial({ color: ink('bg-2'), transparent: true, opacity: 0.1, depthWrite: false }));
  stone.rotation.x = -Math.PI / 2;
  stone.renderOrder = -1;
  g.add(stone);
  const ring = (r: number, opacity: number) => {
    const pts = Array.from({ length: 129 }, (_, i) => new THREE.Vector3(Math.cos((i / 128) * Math.PI * 2) * r, 0.004, Math.sin((i / 128) * Math.PI * 2) * r));
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: ink('accent'), transparent: true, opacity })));
  };
  ring(0.55, 0.5);
  ring(0.62, 0.25);
  ring(SR * 0.6, 0.12);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r0 = i % 6 === 0 ? 0.45 : 0.62;
    const pts = [new THREE.Vector3(Math.sin(a) * r0, 0.004, -Math.cos(a) * r0), new THREE.Vector3(Math.sin(a) * 0.7, 0.004, -Math.cos(a) * 0.7)];
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: ink('accent'), transparent: true, opacity: i % 6 === 0 ? 0.8 : 0.35 })));
  }
  return g;
}
