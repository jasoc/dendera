import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, effect, inject, input, output, signal, viewChild } from '@angular/core';
import * as THREE from 'three';
import { DEvent, Moment, Relation } from '../core/models';
import { Store } from '../core/store';
import { PLANET_COLORS, SIGNS, VALENCE_COLORS, glyph, schoolColor } from '../core/visuals';

/**
 * The body inside its sky (the scaffold: plain shapes, everything visible). A particle figure with a light for every
 * body node; around it the zodiac ring with the planets at their real longitudes, the natal points, the Moon with its
 * phase, the Human Design mandala of 64 gates, an aurora for the Kp, mist for humid air. A selected event draws beams
 * from its planets to the nodes it lands on; a selected node draws threads to its relations.
 *
 * This component is the stable contract (`BodyView`): inputs moment / selected event / selected node, output picks.
 * The professional figure of the future replaces the drawing, not the contract.
 */
@Component({
  selector: 'app-body-sky',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <canvas #canvas (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (wheel)="wheel($event)"></canvas>
    <div class="labels">
      @for (l of labels(); track l.id) {
        <button type="button" class="label" [style.left.px]="l.x" [style.top.px]="l.y" [style.color]="l.color" (click)="nodePick.emit(l.id)">
          {{ l.text }}
        </button>
      }
    </div>
    @if (noGl()) { <p class="nogl">WebGL non disponibile su questo dispositivo.</p> }
  `,
  styles: `
    :host { position: absolute; inset: 0; display: block; overflow: hidden; }
    canvas { width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
    canvas:active { cursor: grabbing; }
    .labels { position: absolute; inset: 0; pointer-events: none; }
    .label { position: absolute; transform: translate(8px, -50%); pointer-events: auto; background: none; border: 0; padding: 2px 4px;
      font: 600 12px var(--font-ui); text-shadow: 0 0 6px #000, 0 0 2px #000; cursor: pointer; white-space: nowrap; }
    .nogl { position: absolute; inset: 0; display: grid; place-items: center; color: var(--muted); }
  `,
})
export class BodySky implements OnDestroy {
  readonly moment = input<Moment | null>(null);
  readonly selectedEvent = input<DEvent | null>(null);
  readonly selectedNode = input<string | null>(null);
  readonly relations = input<Relation[]>([]);
  /** Which layers of nodes to show (null = all): a group of `BodyNode.layer` ids. */
  readonly layers = input<string[] | null>(null);
  readonly nodePick = output<string>();

  private readonly store = inject(Store);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  protected readonly labels = signal<{ id: string; text: string; x: number; y: number; color: string }[]>([]);
  protected readonly noGl = signal(false);

  private renderer?: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(36, 1, 0.05, 80);
  private world = new THREE.Group();
  private skyRing = new THREE.Group();
  private dynamic = new THREE.Group();
  private nodeSprites = new Map<string, THREE.Sprite>();
  private beams: { curve: THREE.QuadraticBezierCurve3; spark: THREE.Sprite; off: number }[] = [];
  private mist?: THREE.Points;
  private aurora?: THREE.Mesh;
  private raf = 0;
  private observer?: ResizeObserver;
  private rotY = 0.4;
  private rotX = 0.1;
  private dist = 4.4;
  private dragging = false;
  private last = { x: 0, y: 0 };
  private idle = 0;
  private glow = this.glowTexture();

  constructor() {
    afterNextRender(() => this.init());
    effect(() => {
      const m = this.moment();
      const ev = this.selectedEvent();
      const node = this.selectedNode();
      this.relations();
      this.layers();
      if (this.renderer) this.rebuild(m, ev, node);
    });
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.raf);
    this.observer?.disconnect();
    this.renderer?.dispose();
  }

  // ---------- setup ----------

  private init(): void {
    const canvas = this.canvas().nativeElement;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      this.noGl.set(true);
      return;
    }
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.scene.add(this.world);
    this.world.add(this.body());
    this.world.add(this.skyRing);
    this.world.add(this.dynamic);
    this.scene.add(this.stars());
    for (const [id, pos] of Object.entries(ANCHORS)) {
      const s = this.sprite(this.glow, '#e8d9b5', 0.05, 0.25);
      s.position.set(...pos);
      this.world.add(s);
      this.nodeSprites.set(id, s);
    }
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement!);
    this.resize();
    this.rebuild(this.moment(), this.selectedEvent(), this.selectedNode());
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let lastT = performance.now();
    let time = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      if (!reduce) time += dt;
      this.idle += dt;
      if (!this.dragging && this.idle > 3 && !reduce) this.rotY += dt * 0.1;
      this.world.rotation.y = this.rotY;
      const cy = 1.0;
      this.camera.position.set(0, cy + Math.sin(this.rotX) * this.dist, Math.cos(this.rotX) * this.dist);
      this.camera.lookAt(0, cy, 0);
      for (const b of this.beams) {
        const u = (time * 0.35 + b.off) % 1;
        b.spark.position.copy(b.curve.getPoint(u));
        (b.spark.material as THREE.SpriteMaterial).opacity = Math.sin(u * Math.PI);
      }
      for (const [, s] of this.nodeSprites) {
        const lit = s.userData['light'] as number | undefined;
        if (lit) s.scale.setScalar(0.06 + lit * 0.16 + Math.sin(time * 3 + s.position.y * 9) * 0.015 * lit);
      }
      if (this.mist) this.mist.rotation.y += dt * 0.04;
      if (this.aurora) (this.aurora.material as THREE.MeshBasicMaterial).opacity = 0.18 + 0.08 * Math.sin(time * 1.3);
      this.renderer!.render(this.scene, this.camera);
      this.updateLabels();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  private resize(): void {
    const el = this.canvas().nativeElement.parentElement!;
    const w = el.clientWidth;
    const h = el.clientHeight;
    this.renderer?.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  // ---------- interaction ----------

  protected down(e: PointerEvent): void {
    this.dragging = true;
    this.last = { x: e.clientX, y: e.clientY };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }
  protected move(e: PointerEvent): void {
    if (!this.dragging) return;
    this.rotY += (e.clientX - this.last.x) * 0.008;
    this.rotX = Math.max(-0.4, Math.min(0.7, this.rotX + (e.clientY - this.last.y) * 0.004));
    this.last = { x: e.clientX, y: e.clientY };
    this.idle = 0;
  }
  protected up(_e: PointerEvent): void {
    this.dragging = false;
  }
  protected wheel(e: WheelEvent): void {
    e.preventDefault();
    this.dist = Math.max(2.2, Math.min(9, this.dist + e.deltaY * 0.003));
    this.idle = 0;
  }

  // ---------- content ----------

  private rebuild(m: Moment | null, ev: DEvent | null, node: string | null): void {
    this.clear(this.skyRing);
    this.clear(this.dynamic);
    this.beams = [];
    this.mist = undefined;
    this.aurora = undefined;
    this.asc = m?.angles?.asc ?? 180;
    this.drawZodiac();
    if (m) this.drawHorizon(m);
    if (m) {
      this.drawSky(m, ev);
      this.drawEnvironment(m);
      this.drawGates(m);
    }
    this.drawLights(m, ev, node);
    if (ev && m) this.drawBeams(m, ev, true);
    else if (m && !node) {
      // Nothing selected: a faint thread from each planet to the nodes of the strongest active readings.
      for (const r of m.events.filter((e) => e.family === 'reading').sort((a, b) => b.weight - a.weight).slice(0, 12)) this.drawBeams(m, r, false);
    }
    if (node) this.drawRelations(node);
  }

  private clear(g: THREE.Group): void {
    for (const c of [...g.children]) {
      g.remove(c);
      c.traverse((o) => {
        const any = o as THREE.Mesh;
        any.geometry?.dispose();
      });
    }
  }

  /**
   * The sky as a chart wheel standing behind the body: the current Ascendant on the left (east), the Midheaven on top,
   * longitude growing counter-clockwise. The upper half is the sky above the horizon, the lower half below it.
   */
  private readonly R = 1.65;
  private asc = 180;
  private at(lon: number, r = this.R, z = 0): THREE.Vector3 {
    const a = Math.PI + ((lon - this.asc) * Math.PI) / 180;
    return new THREE.Vector3(Math.cos(a) * r, 1.0 + Math.sin(a) * r, -0.35 + z);
  }
  private above(lon: number): boolean {
    return Math.sin(Math.PI + ((lon - this.asc) * Math.PI) / 180) > 0;
  }

  private drawZodiac(): void {
    const ring = (r: number, color: string, opacity: number) => {
      const pts = Array.from({ length: 257 }, (_, i) => this.at((i / 256) * 360, r));
      this.skyRing.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity })));
    };
    ring(this.R, '#5c5548', 0.8);
    ring(this.R * 0.9, '#d4b066', 0.25);
    SIGNS.forEach((sign, i) => {
      this.skyRing.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([this.at(i * 30, this.R * 0.96), this.at(i * 30, this.R * 1.06)]),
          new THREE.LineBasicMaterial({ color: '#5c5548' }),
        ),
      );
      const g = this.sprite(this.textTexture(glyph(sign), '#b9ab8c'), '#ffffff', 0.13, 0.9);
      g.position.copy(this.at(i * 30 + 15, this.R * 1.13));
      this.skyRing.add(g);
    });
  }

  private drawSky(m: Moment, ev: DEvent | null): void {
    const involved = new Set(Object.entries(ev?.subjects ?? {}).filter(([k]) => /body|transitBody|bodyA|bodyB/.test(k)).flatMap(([, v]) => v.split(',')));
    const phase = m.signals.find((s) => s.kind === 'lunar-phase')?.value ?? 0;
    for (const b of m.sky) {
      const color = PLANET_COLORS[b.id] ?? '#ffffff';
      const on = (involved.size === 0 || involved.has(b.id)) && (involved.has(b.id) || this.above(b.longitude));
      const pos = this.at(b.longitude);
      const tex = b.id === 'moon' ? this.moonTexture(phase) : this.glow;
      const glowS = this.sprite(tex, b.id === 'moon' ? '#ffffff' : color, b.id === 'sun' ? 0.26 : b.id === 'moon' ? 0.2 : 0.13, on ? 1 : 0.35);
      glowS.position.copy(pos);
      this.skyRing.add(glowS);
      const label = this.sprite(this.textTexture(glyph(b.id) + (b.retrograde ? 'ᴿ' : ''), b.retrograde ? '#e08a6e' : color), '#ffffff', 0.13, on ? 1 : 0.4);
      label.position.copy(this.at(b.longitude, this.R * 1.0, 0.12));
      this.skyRing.add(label);
    }
    const natalIds = new Set(Object.entries(ev?.subjects ?? {}).filter(([k]) => k === 'natalPoint').map(([, v]) => v));
    for (const n of m.natal) {
      const on = natalIds.has(n.id);
      const s = this.sprite(this.glow, '#d4b066', on ? 0.12 : 0.05, on ? 1 : 0.4);
      s.position.copy(this.at(n.longitude, this.R * 0.9));
      this.skyRing.add(s);
      if (on || ['sun', 'moon', 'asc', 'mc'].includes(n.id)) {
        const t = this.sprite(this.textTexture(glyph(n.id), '#d4b066'), '#ffffff', 0.09, on ? 1 : 0.6);
        t.position.copy(this.at(n.longitude, this.R * 0.84, -0.05));
        this.skyRing.add(t);
      }
    }
  }

  /** The 64 gates of the Human Design mandala as an outer ring: natal gates gold, transiting ones lit. */
  private drawGates(m: Moment): void {
    const transit = new Set(m.signals.filter((s) => s.kind === 'hd-gate').map((s) => Number(s.tags['gate'])));
    const natal = new Set(m.humanDesign.natalGates);
    MANDALA.forEach((gate, i) => {
      const lon = 302 + i * 5.625; // gate 41 starts at 302° (2° Aquarius), 5.625° each
      const color = transit.has(gate) ? '#8f86d6' : natal.has(gate) ? '#d4b066' : '#2e2b25';
      const a = this.at(lon, this.R * 1.24);
      const b = this.at(lon + 5.2, this.R * 1.24);
      this.skyRing.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color, transparent: true, opacity: transit.has(gate) ? 1 : 0.7 })));
    });
  }

  private drawEnvironment(m: Moment): void {
    const kp = m.signals.find((s) => s.kind === 'geomagnetic')?.value ?? 0;
    const height = 0.15 + Math.max(0, kp) * 0.12;
    const geo = new THREE.CylinderGeometry(this.R * 1.45, this.R * 1.45, height, 96, 1, true);
    this.aurora = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: kp >= 5 ? '#d0643f' : '#56b3a8', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.aurora.position.y = 2.6;
    this.dynamic.add(this.aurora);
    const humid = m.events.some((e) => e.rule === 'humid-air') || (m.signals.find((s) => s.kind === 'humidity')?.intensity ?? 0) > 0.6;
    if (humid) {
      const pts: number[] = [];
      for (let i = 0; i < 1200; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 0.35 + Math.random() * 0.8;
        pts.push(Math.cos(a) * r, Math.random() * 1.9, Math.sin(a) * r);
      }
      this.mist = new THREE.Points(
        new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
        new THREE.PointsMaterial({ color: '#6688d8', size: 0.02, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      this.dynamic.add(this.mist);
    }
  }

  private drawLights(m: Moment | null, ev: DEvent | null, node: string | null): void {
    const lights = new Map((m?.lights ?? []).map((l) => [l.node, l] as const));
    const evZones = new Set(ev?.zones ?? []);
    const layers = this.layers();
    for (const [id, s] of this.nodeSprites) {
      s.visible = !layers || layers.includes(this.store.node(id)?.layer ?? '');
      const l = lights.get(id);
      const focus = evZones.size > 0 ? evZones.has(id) : true;
      const color = evZones.has(id) && ev?.valence ? VALENCE_COLORS[ev.valence] : l ? VALENCE_COLORS[l.valence] : '#e8d9b5';
      const light = evZones.has(id) ? 1 : l && focus ? l.light : 0;
      (s.material as THREE.SpriteMaterial).color.set(color);
      (s.material as THREE.SpriteMaterial).opacity = id === node ? 1 : light > 0 ? 0.35 + 0.6 * light : 0.18;
      s.userData['light'] = id === node ? 1 : light;
      s.scale.setScalar(0.05 + light * 0.16);
    }
  }

  /** The horizon (a line through the body's middle) and the four angles. */
  private drawHorizon(m: Moment): void {
    const line = (a: THREE.Vector3, b: THREE.Vector3, color: string, opacity: number) =>
      this.skyRing.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color, transparent: true, opacity })));
    line(this.at(m.angles.asc, this.R * 1.25), this.at(m.angles.asc + 180, this.R * 1.25), '#d4b066', 0.55);
    line(this.at(m.angles.mc, this.R * 1.2), this.at(m.angles.mc + 180, this.R * 1.2), '#d4b066', 0.2);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(this.R * 2.5, this.R * 1.25),
      new THREE.MeshBasicMaterial({ color: '#0a0b0f', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
    ground.position.set(0, 1.0 - this.R * 0.625, -0.36);
    this.skyRing.add(ground);
    for (const [label, lon] of [['ASC', m.angles.asc], ['DSC', m.angles.asc + 180], ['MC', m.angles.mc], ['IC', m.angles.mc + 180]] as const) {
      const t = this.sprite(this.textTexture(label, '#d4b066'), '#ffffff', 0.12, 0.9);
      t.position.copy(this.at(lon, this.R * 1.32));
      this.skyRing.add(t);
    }
  }

  private drawBeams(m: Moment, ev: DEvent, strong: boolean): void {
    const bodies = Object.entries(ev.subjects).filter(([k]) => /^(body|transitBody|bodyA|bodyB)$/.test(k)).flatMap(([, v]) => v.split(','));
    const color = ev.valence ? VALENCE_COLORS[ev.valence] : '#d4b066';
    const targets = ev.zones.filter((z) => ANCHORS[z]).slice(0, 5);
    const natal = ev.subjects['natalPoint'] ? m.natal.find((n) => n.id === ev.subjects['natalPoint']) : undefined;
    for (const b of bodies) {
      const planet = m.sky.find((s) => s.id === b);
      if (!planet) continue;
      const from = this.at(planet.longitude);
      const ends = targets.map((z) => new THREE.Vector3(...ANCHORS[z]));
      if (natal) ends.push(this.at(natal.longitude, this.R * 0.9));
      ends.forEach((to, k) => {
        const mid = from.clone().lerp(to, 0.5);
        mid.y += 0.4;
        const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
        this.dynamic.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(40)),
          new THREE.LineBasicMaterial({ color, transparent: true, opacity: strong ? 0.5 : 0.12 + 0.2 * Math.min(1, ev.weight), blending: THREE.AdditiveBlending, depthWrite: false })));
        if (!strong) return;
        const spark = this.sprite(this.glow, color, 0.07, 1);
        this.dynamic.add(spark);
        this.beams.push({ curve, spark, off: k * 0.21 });
      });
    }
  }

  /** Threads from the selected node to its parent, its children and its relations, in the colour of the school. */
  private drawRelations(node: string): void {
    const links: { to: string; color: string }[] = [];
    const n = this.store.node(node);
    if (n?.parent) links.push({ to: n.parent, color: '#a49c8b' });
    for (const c of this.store.catalog()?.body ?? []) if (c.parent === node) links.push({ to: c.id, color: '#a49c8b' });
    for (const r of this.relations()) {
      if (r.from === node) links.push({ to: r.to, color: schoolColor(r.school) });
      if (r.to === node) links.push({ to: r.from, color: schoolColor(r.school) });
    }
    const a = ANCHORS[node];
    if (!a) return;
    for (const l of links) {
      const b = ANCHORS[l.to];
      if (!b) continue;
      const from = new THREE.Vector3(...a);
      const to = new THREE.Vector3(...b);
      const mid = from.clone().lerp(to, 0.5).add(new THREE.Vector3(0.25, 0.1, 0.25));
      const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
      this.dynamic.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(30)),
        new THREE.LineBasicMaterial({ color: l.color, transparent: true, opacity: 0.85 })));
      const spark = this.sprite(this.glow, l.color, 0.05, 1);
      this.dynamic.add(spark);
      this.beams.push({ curve, spark, off: Math.random() });
      const s = this.nodeSprites.get(l.to);
      if (s) {
        (s.material as THREE.SpriteMaterial).opacity = 0.9;
        s.userData['light'] = Math.max(0.5, (s.userData['light'] as number) ?? 0);
      }
    }
  }

  private updateLabels(): void {
    const m = this.moment();
    const ev = this.selectedEvent();
    const node = this.selectedNode();
    const wanted = new Set<string>([...(ev?.zones ?? []), ...(node ? [node] : [])]);
    if (node) {
      for (const r of this.relations()) {
        if (r.from === node) wanted.add(r.to);
        if (r.to === node) wanted.add(r.from);
      }
    }
    if (!ev && !node) for (const l of (m?.lights ?? []).slice(0, 6)) wanted.add(l.node);
    const el = this.canvas().nativeElement;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const lights = new Map((m?.lights ?? []).map((l) => [l.node, l] as const));
    const out: { id: string; text: string; x: number; y: number; color: string }[] = [];
    const v = new THREE.Vector3();
    for (const id of wanted) {
      const s = this.nodeSprites.get(id);
      if (!s) continue;
      s.getWorldPosition(v);
      v.project(this.camera);
      if (v.z > 1) continue;
      const valence = ev?.zones.includes(id) ? ev.valence : lights.get(id)?.valence;
      out.push({ id, text: this.store.nodeName(id), x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, color: valence ? VALENCE_COLORS[valence] : '#f1ebdf' });
    }
    const prev = this.labels();
    if (prev.length !== out.length || prev.some((p, i) => p.id !== out[i].id || Math.abs(p.x - out[i].x) > 0.5 || Math.abs(p.y - out[i].y) > 0.5)) this.labels.set(out);
  }

  // ---------- primitives ----------

  private body(): THREE.Points {
    const prims: (['e', number[], number[], number] | ['c', number[], number[], number, number])[] = [
      ['e', [0, 1.63, 0], [0.095, 0.118, 0.105], 1300],
      ['c', [0, 1.46, 0], [0, 1.54, 0], 0.045, 160],
      ['e', [0, 1.28, 0], [0.175, 0.165, 0.1], 1900],
      ['e', [0, 1.06, 0], [0.14, 0.15, 0.092], 1300],
      ['e', [0, 0.88, 0], [0.16, 0.1, 0.1], 900],
      ['c', [-0.17, 1.38, 0], [0.17, 1.38, 0], 0.05, 300],
      ['c', [-0.205, 1.37, 0], [-0.25, 1.1, 0.01], 0.045, 380],
      ['c', [0.205, 1.37, 0], [0.25, 1.1, 0.01], 0.045, 380],
      ['c', [-0.25, 1.1, 0.01], [-0.28, 0.86, 0.05], 0.037, 320],
      ['c', [0.25, 1.1, 0.01], [0.28, 0.86, 0.05], 0.037, 320],
      ['c', [-0.09, 0.86, 0], [-0.1, 0.48, 0.01], 0.072, 900],
      ['c', [0.09, 0.86, 0], [0.1, 0.48, 0.01], 0.072, 900],
      ['c', [-0.1, 0.48, 0.01], [-0.1, 0.1, -0.01], 0.05, 620],
      ['c', [0.1, 0.48, 0.01], [0.1, 0.1, -0.01], 0.05, 620],
      ['e', [-0.1, 0.04, 0.05], [0.04, 0.03, 0.09], 160],
      ['e', [0.1, 0.04, 0.05], [0.04, 0.03, 0.09], 160],
    ];
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const unit = () => {
      const u = rnd() * 2 - 1;
      const th = rnd() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      return [s * Math.cos(th), u, s * Math.sin(th)];
    };
    const pos: number[] = [];
    for (const p of prims) {
      if (p[0] === 'e') {
        const [, c, r, n] = p;
        for (let i = 0; i < n; i++) {
          const d = unit();
          pos.push(c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]);
        }
      } else {
        const [, a, b, r, n] = p;
        for (let i = 0; i < n; i++) {
          const u = rnd();
          const d = unit();
          pos.push(a[0] + (b[0] - a[0]) * u + d[0] * r, a[1] + (b[1] - a[1]) * u + d[1] * r * 0.35, a[2] + (b[2] - a[2]) * u + d[2] * r);
        }
      }
    }
    return new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)),
      new THREE.PointsMaterial({ color: '#e8d9b5', size: 0.012, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
  }

  private stars(): THREE.Points {
    const pts: number[] = [];
    for (let i = 0; i < 900; i++) {
      const u = Math.random() * 2 - 1;
      const t = Math.random() * Math.PI * 2;
      const r = 12 + Math.random() * 8;
      const s = Math.sqrt(1 - u * u);
      pts.push(s * Math.cos(t) * r, u * r * 0.7 + 1, s * Math.sin(t) * r);
    }
    return new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
      new THREE.PointsMaterial({ color: '#d8cdb4', size: 0.04, transparent: true, opacity: 0.55 }),
    );
  }

  private sprite(tex: THREE.Texture, color: string, size: number, opacity: number): THREE.Sprite {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.set(size, size, 1);
    return s;
  }

  private glowTexture(): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  private textCache = new Map<string, THREE.Texture>();
  private textTexture(text: string, color: string): THREE.Texture {
    const key = text + color;
    const hit = this.textCache.get(key);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = color;
    g.font = `${text.length > 3 ? 44 : 72}px "Segoe UI Symbol", "Noto Sans Symbols", "DejaVu Sans", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 64, 68);
    const t = new THREE.CanvasTexture(c);
    this.textCache.set(key, t);
    return t;
  }

  /** The Moon drawn with its phase (elongation from the Sun in degrees). */
  private moonTexture(phase: number): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#1b2236';
    g.beginPath();
    g.arc(64, 64, 40, 0, Math.PI * 2);
    g.fill();
    const k = Math.cos((phase * Math.PI) / 180); // 1 new, -1 full
    const waxing = phase % 360 < 180;
    g.fillStyle = '#f3f6ff';
    g.beginPath();
    g.arc(64, 64, 40, -Math.PI / 2, Math.PI / 2, !waxing);
    g.ellipse(64, 64, Math.abs(k) * 40, 40, 0, Math.PI / 2, -Math.PI / 2, (k > 0) === waxing ? true : false);
    g.fill();
    return new THREE.CanvasTexture(c);
  }
}

/** Gates in mandala order from 302° (Dendera.Core HumanDesign.Mandala). */
const MANDALA = [41, 19, 13, 49, 30, 55, 37, 63, 22, 36, 25, 17, 21, 51, 42, 3, 27, 24, 2, 23, 8, 20, 16, 35, 45, 12, 15, 52, 39, 53, 62, 56, 31, 33, 7, 4, 29, 59, 40, 64, 47, 6, 46, 18, 48, 57, 32, 50, 28, 44, 1, 43, 14, 34, 9, 5, 26, 11, 10, 58, 38, 54, 60, 61];

/**
 * 3D anchors of the body nodes (the figure faces +z; the person's right is −x). Places are on the silhouette;
 * inner layers sit near their seat, a little out of the body so they can be told apart.
 */
const ANCHORS: Record<string, [number, number, number]> = {
  brain: [0, 1.68, 0.02], head: [0, 1.63, 0.1], eyes: [0, 1.65, 0.1], ears: [0.1, 1.62, 0], nose: [0, 1.6, 0.11], mouth: [0, 1.56, 0.1],
  throat: [0, 1.47, 0.05], shoulders: [0.24, 1.3, 0], lungs: [-0.08, 1.3, 0.07], heart: [0.045, 1.26, 0.09], stomach: [0.04, 1.12, 0.09],
  'solar-plexus': [0, 1.15, 0.1], liver: [-0.075, 1.1, 0.08], gut: [0, 0.98, 0.09], kidneys: [0.06, 1.02, -0.08], pelvis: [0, 0.86, 0.09],
  thighs: [-0.1, 0.72, 0.06], knees: [0.1, 0.48, 0.06], calves: [-0.1, 0.25, 0.04], feet: [0.1, 0.05, 0.11],
  'nervous-system': [0, 1.4, -0.12], circulation: [0.12, 1.2, 0.04], skeleton: [0, 0.95, -0.11], skin: [-0.2, 1.0, 0.05], sinews: [0.16, 0.62, 0.03],
  muscles: [-0.12, 0.64, 0.07], lymph: [-0.07, 1.42, 0.05], sleep: [0, 1.8, 0], vitality: [0, 1.2, 0.18], digestion: [0.12, 1.05, 0.1],
  breath: [0.1, 1.34, 0.08], fluids: [-0.12, 0.95, 0.05], legs: [0, 0.4, 0],
  sanguine: [0.2, 1.24, 0.12], choleric: [-0.2, 1.1, 0.12], melancholic: [0.2, 1.08, 0.12], phlegmatic: [-0.2, 1.32, 0.12],
  anger: [-0.25, 1.12, 0.05], joy: [0.25, 1.28, 0.05], worry: [-0.25, 1.36, 0.03], pensiveness: [0.25, 1.14, 0.03], grief: [-0.27, 1.3, -0.02],
  fear: [0.25, 1.0, -0.05], fright: [0.27, 1.25, -0.02],
  imagination: [0, 1.72, 0.08], reason: [0, 1.72, 0], memory: [0, 1.7, -0.08], mood: [0, 1.3, 0.2],
  'zf-liver': [-0.09, 1.08, 0.12], 'zf-gallbladder': [-0.12, 1.06, 0.1], 'zf-heart': [0.06, 1.24, 0.12], 'zf-small-intestine': [0.05, 0.96, 0.11],
  'zf-pericardium': [0.08, 1.28, 0.1], 'zf-triple-burner': [0, 1.15, 0.13], 'zf-spleen': [0.1, 1.08, 0.08], 'zf-stomach': [0.04, 1.13, 0.12],
  'zf-lung': [-0.1, 1.31, 0.09], 'zf-large-intestine': [-0.06, 0.95, 0.11], 'zf-kidney': [-0.06, 1.02, -0.1], 'zf-bladder': [0, 0.84, 0.11],
  shen: [0.04, 1.26, 0.16], hun: [-0.08, 1.1, 0.16], po: [-0.08, 1.31, 0.14], yi: [0.05, 1.12, 0.15], zhi: [-0.04, 1.02, -0.14],
  qi: [0, 1.0, 0.22], xue: [0.08, 1.22, 0.16], yin: [-0.3, 0.9, 0], yang: [0.3, 0.9, 0], jing: [0.04, 1.0, -0.14], jinye: [-0.12, 0.92, 0.12],
  muladhara: [0, 0.8, -0.06], svadhisthana: [0, 0.9, -0.08], manipura: [0, 1.08, -0.1], anahata: [0, 1.27, -0.1], vishuddha: [0, 1.47, -0.06],
  ajna: [0, 1.64, 0.06], sahasrara: [0, 1.76, 0],
  ida: [-0.05, 1.2, -0.12], pingala: [0.05, 1.2, -0.12], sushumna: [0, 1.2, -0.13],
  vata: [0, 0.96, 0.13], pitta: [0.03, 1.1, 0.14], kapha: [0, 1.3, 0.14],
  kether: [0, 1.82, 0], chokmah: [-0.12, 1.7, 0], binah: [0.12, 1.7, 0], chesed: [-0.32, 1.25, 0], geburah: [0.32, 1.25, 0],
  tiphereth: [0, 1.26, 0.14], netzach: [-0.16, 0.85, 0.06], hod: [0.16, 0.85, 0.06], yesod: [0, 0.82, 0.1], malkuth: [0, 0.02, 0.1],
  'physical-body': [0, 0.6, 0.15], 'etheric-body': [-0.35, 1.0, 0], 'astral-body': [0.35, 1.0, 0], ego: [0, 1.9, 0],
  'domain-1': [-0.5, 1.4, 0], 'domain-2': [-0.55, 1.2, 0], 'domain-3': [-0.55, 1.0, 0], 'domain-4': [-0.5, 0.8, 0], 'domain-5': [-0.45, 0.6, 0],
  'domain-6': [-0.4, 0.4, 0], 'domain-7': [0.5, 1.4, 0], 'domain-8': [0.55, 1.2, 0], 'domain-9': [0.55, 1.0, 0], 'domain-10': [0.5, 0.8, 0],
  'domain-11': [0.45, 0.6, 0], 'domain-12': [0.4, 0.4, 0],
};
