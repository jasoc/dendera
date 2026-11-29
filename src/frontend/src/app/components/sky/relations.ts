import * as THREE from 'three';
import { ink } from '../../core/theme';
import { GroupLayer, SkyContext } from './layer';
import { schoolColor } from '../../core/visuals';
import { glowTexture, line, sprite } from './primitives';

/** Threads from the selected node to its parent, its children and its relations, in the colour of the school. */
export class RelationsLayer extends GroupLayer {
  key = 'nodes' as const;
  override onFigure = true;
  private readonly glow = glowTexture();
  private sparks: { curve: THREE.QuadraticBezierCurve3; spark: THREE.Sprite; off: number }[] = [];

  protected draw(c: SkyContext): void {
    this.sparks = [];
    const node = c.node;
    if (!node) return;
    const links: { to: string; color: string }[] = [];
    const n = c.store.node(node);
    if (n?.parent) links.push({ to: n.parent, color: ink('muted') });
    for (const b of c.store.catalog()?.body ?? []) if (b.parent === node) links.push({ to: b.id, color: ink('muted') });
    for (const r of c.relations) {
      if (r.from === node) links.push({ to: r.to, color: schoolColor(r.school) });
      if (r.to === node) links.push({ to: r.from, color: schoolColor(r.school) });
    }
    const a = c.anchors[node];
    if (!a) return;
    for (const l of links) {
      const b = c.anchors[l.to];
      if (!b) continue;
      const from = new THREE.Vector3(a[0], a[1], 0.04);
      const to = new THREE.Vector3(b[0], b[1], 0.04);
      const mid = from.clone().lerp(to, 0.5).add(new THREE.Vector3(0.18, 0.06, 0));
      const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
      const ln = line(curve.getPoints(30), l.color, 0.85, this.group);
      (ln.material as THREE.LineBasicMaterial).depthTest = false;
      ln.renderOrder = 4;
      const spark = sprite(this.glow, l.color, 0.05, 1);
      spark.renderOrder = 6;
      (spark.material as THREE.SpriteMaterial).depthTest = false;
      this.group.add(spark);
      this.sparks.push({ curve, spark, off: Math.random() });
      const s = c.nodeSprites.get(l.to);
      if (s) s.userData['light'] = Math.max(0.5, (s.userData['light'] as number) ?? 0);
    }
  }

  frame(c: SkyContext): void {
    for (const sp of this.sparks) {
      const u = (c.time * 0.3 + sp.off) % 1;
      sp.spark.position.copy(sp.curve.getPoint(u));
      (sp.spark.material as THREE.SpriteMaterial).opacity = Math.sin(u * Math.PI) * c.fade('nodes');
    }
  }
}
