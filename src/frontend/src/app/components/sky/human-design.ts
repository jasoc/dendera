import * as THREE from 'three';
import { ink } from '../../core/theme';
import { GroupLayer, SkyContext } from './layer';
import { iconTexture } from '../../core/sky-icons';
import { PLANET_COLORS } from '../../core/visuals';
import { onFigure } from '../../core/figures';
import { D } from './geometry';
import { line, sprite, textTexture } from './primitives';

/** Gates in mandala order from 302° (Dendera.Core HumanDesign.Mandala). */
const MANDALA = [41, 19, 13, 49, 30, 55, 37, 63, 22, 36, 25, 17, 21, 51, 42, 3, 27, 24, 2, 23, 8, 20, 16, 35, 45, 12, 15, 52, 39, 53, 62, 56, 31, 33, 7, 4, 29, 59, 40, 64, 47, 6, 46, 18, 48, 57, 32, 50, 28, 44, 1, 43, 14, 34, 9, 5, 26, 11, 10, 58, 38, 54, 60, 61];
/** The nine Human Design centres on the (flat) body, and the channels that join them (by centre pairs). */
const HD_CENTERS: Record<string, [number, number]> = {
  'hd-head': [0, 1.8], 'hd-ajna': [0, 1.66], 'hd-throat': [0, 1.47], 'hd-g': [0, 1.25], 'hd-ego': [0.1, 1.17],
  'hd-solar-plexus': [0.16, 1.0], 'hd-spleen': [-0.16, 1.0], 'hd-sacral': [0, 0.94], 'hd-root': [0, 0.8],
};
const HD_LINKS: [string, string][] = [['hd-head', 'hd-ajna'], ['hd-ajna', 'hd-throat'], ['hd-throat', 'hd-g'], ['hd-throat', 'hd-ego'], ['hd-throat', 'hd-solar-plexus'],
  ['hd-throat', 'hd-spleen'], ['hd-throat', 'hd-sacral'], ['hd-g', 'hd-sacral'], ['hd-g', 'hd-ego'], ['hd-g', 'hd-spleen'], ['hd-ego', 'hd-solar-plexus'], ['hd-ego', 'hd-spleen'],
  ['hd-sacral', 'hd-spleen'], ['hd-sacral', 'hd-solar-plexus'], ['hd-sacral', 'hd-root'], ['hd-root', 'hd-spleen'], ['hd-root', 'hd-solar-plexus']];


/** The 64-gate mandala as a ring around the body, the gates lit by the planets now and at birth. */
export class HdRingLayer extends GroupLayer {
  key = 'hd' as const;

  protected draw(c: SkyContext): void {
    const m = c.moment;
    if (!m) return;
    const R = 1.25;
    const ringY = 1.0;
    const at = (lon: number, r = R) => new THREE.Vector3(Math.cos(-lon * D) * r, ringY, Math.sin(-lon * D) * r);
    const transit = new Map<number, string>();
    for (const sig of m.signals.filter((x) => x.kind === 'hd-gate')) transit.set(Number(sig.tags['gate']), sig.tags['body']);
    const natal = new Set(m.humanDesign.natalGates);
    MANDALA.forEach((gate, i) => {
      const lon = 302 + i * 5.625;
      const on = transit.has(gate);
      const color = on ? (PLANET_COLORS[transit.get(gate)!] ?? ink('accent')) : natal.has(gate) ? ink('gold') : ink('surface-raised');
      line(Array.from({ length: 6 }, (_, k) => at(lon + 0.3 + k * 1)), color, on ? 1 : natal.has(gate) ? 0.8 : 0.5, this.group);
      if (on || natal.has(gate)) {
        const t = sprite(textTexture(String(gate), color), '#ffffff', on ? 0.14 : 0.1, on ? 1 : 0.7);
        t.position.copy(at(lon + 2.8, R + 0.12));
        this.group.add(t);
      }
      if (on) {
        const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(transit.get(gate)!), transparent: true, depthWrite: false, sizeAttenuation: false }));
        g.scale.setScalar(0.018);
        g.position.copy(at(lon + 2.8, R + 0.3));
        this.group.add(g);
      }
    });
  }
}

/** The nine centres on the body (defined = gold, open = outline) joined by their channels. */
export class HdCentresLayer extends GroupLayer {
  key = 'hd' as const;
  override onFigure = true;

  protected draw(c: SkyContext): void {
    const m = c.moment;
    if (!m) return;
    const defined = new Set(m.humanDesign.definedCenters);
    const at = (id: string) => new THREE.Vector3(...onFigure(c.spec, HD_CENTERS[id][0], HD_CENTERS[id][1]), 0.02);
    for (const [a, b] of HD_LINKS) line([at(a), at(b)], ink('accent'), 0.3, this.group);
    for (const id of Object.keys(HD_CENTERS)) {
      const on = defined.has(id);
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.032, 4), new THREE.MeshBasicMaterial({ color: on ? ink('gold') : ink('bg-2'), transparent: true, opacity: 0.95, depthTest: false }));
      mesh.position.copy(at(id)).setZ(0.025);
      mesh.renderOrder = 4;
      const rim = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 4 }, (_, k) => new THREE.Vector3(Math.cos((k * Math.PI) / 2) * 0.034, Math.sin((k * Math.PI) / 2) * 0.034, 0))),
        new THREE.LineBasicMaterial({ color: on ? ink('gold') : ink('accent'), transparent: true, opacity: 0.9, depthTest: false }));
      rim.renderOrder = 4;
      mesh.add(rim);
      this.group.add(mesh);
      this.list.push({ kind: 'planet', id, name: c.store.nodeName(id), obj: mesh });
    }
  }
}
