import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatTooltip } from '@angular/material/tooltip';
import * as THREE from 'three';
import { I18n, TPipe } from '../core/i18n';
import { DEvent, Moment, Relation } from '../core/models';
import { iconTexture, starTexture } from '../core/sky-icons';
import { Store } from '../core/store';
import { PLANET_COLORS, SIGNS, VALENCE_COLORS, glyph, schoolColor } from '../core/visuals';
import { Icon } from './icon';
import { STARS } from './sky-catalog';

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

/**
 * The compact solar system: true heliocentric directions, distances by rank (one ring per planet), so the whole system
 * fits a phone screen and Neptune stays where it is relative to Pluto.
 */
const RANK: Record<string, number> = { mercury: 1, venus: 2, earth: 3, mars: 4, jupiter: 5, saturn: 6, uranus: 7, neptune: 8, pluto: 9 };
const RING = 0.62;
/** Ecliptic latitudes are tiny: exaggerated so the tilt of Pluto's orbit reads. */
const LAT_GAIN = 3;

/** Something picked in the 3D: a body node, a planet, a star, a Human Design centre. */
export interface SkyPick { kind: 'node' | 'planet' | 'star' | 'hd'; id: string; name: string }

/** Layers of the scene that can be switched off; with all of them off only the body, Sun, Moon and planets remain. */
export type SkyOverlay = 'horizon' | 'ecliptic' | 'constellations' | 'stars' | 'equator' | 'hd' | 'influences' | 'nodes';
const OVERLAYS: { key: SkyOverlay; icon: string; sky: boolean }[] = [
  { key: 'nodes', icon: 'hub', sky: false },
  { key: 'influences', icon: 'airwave', sky: false },
  { key: 'horizon', icon: 'explore', sky: true },
  { key: 'ecliptic', icon: 'orbit', sky: true },
  { key: 'stars', icon: 'star', sky: true },
  { key: 'constellations', icon: 'auto_awesome', sky: true },
  { key: 'equator', icon: 'language', sky: true },
  { key: 'hd', icon: 'hexagon', sky: false },
];
const DEFAULT_OVERLAYS: SkyOverlay[] = ['nodes', 'influences', 'horizon', 'ecliptic', 'stars'];
const OVERLAY_KEY = 'dendera.sky.overlays';

const D = Math.PI / 180;
/** Radius of the celestial sphere around the person (the person is ~1.9 tall, standing at the origin). */
const SR = 4.2;
const CENTER = new THREE.Vector3(0, 1, 0);
/** Camera distances between which the sky turns into the solar system. */
const MORPH_FROM = 5.5;
const MORPH_TO = 13;

interface Pick { kind: 'node' | 'planet'; id: string; name: string; obj: THREE.Object3D }
interface SkyBody { sprite: THREE.Sprite; sky: THREE.Vector3; solar: THREE.Vector3; below: boolean; size: number; dim: boolean }
interface Ribbon { body: string; node: string; color: THREE.Color; width: number; mesh: THREE.Mesh; strong: boolean }

/**
 * The person inside the real sky, drawn as flat iconography in an orientable space. The figure is a flat silhouette
 * that always faces the camera, with the body nodes as small lights on it. Around it the celestial sphere: the Sun, the
 * Moon and the planets as the same icons as the timeline, **where they are now** for the person's place (azimuth and
 * altitude from the moment's frame). Zooming out turns the sky into a compact solar system in one continuous motion:
 * every body glides from its place in the sky to its place around the Sun (the person is the Earth), nothing is cut.
 *
 * Everything else is an overlay that can be switched off (horizon, ecliptic, stars, constellations, equator, Human
 * Design, influences, nodes). Influences are soft ribbons of light from the planets to the nodes they touch.
 *
 * Contract (`BodyView`): inputs moment / selected event / selected node / relations / layers, outputs node picks and
 * any pick.
 */
@Component({
  selector: 'app-body-sky',
  imports: [TPipe, MatButtonToggleModule, MatTooltip, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <canvas #canvas (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="up($event)" (pointerleave)="hoverOut()" (wheel)="wheel($event)"
      [class.pointer]="!!hover()"></canvas>
    <div class="labels">
      @for (l of labels(); track l.id) {
        <span [style.--lf.px]="labelSize()" class="label" [class.hot]="l.id === hover()?.id" [style.left.px]="l.x" [style.top.px]="l.y" [style.color]="l.color">{{ l.text }}</span>
      }
      @if (hover(); as h) { <span class="tip" [style.left.px]="h.x" [style.top.px]="h.y">{{ h.name }}</span> }
    </div>
    <mat-button-toggle-group class="sky-overlays" vertical multiple hideMultipleSelectionIndicator [value]="overlayList()" (change)="setOverlays($event.value)"
      [attr.aria-label]="'sky.overlays' | t">
      @for (o of overlayDefs; track o.key) {
        <mat-button-toggle [value]="o.key" [matTooltip]="'sky.overlay.' + o.key | t" matTooltipPosition="right"><app-icon [name]="o.icon" [size]="18" /></mat-button-toggle>
      }
    </mat-button-toggle-group>
    <div class="sky-views">
      <mat-button-toggle-group hideSingleSelectionIndicator [value]="solarView() ? 'solar' : 'sky'" (change)="view($event.value)">
        <mat-button-toggle value="sky">{{ 'sky.view.sky' | t }}</mat-button-toggle>
        <mat-button-toggle value="solar">{{ 'sky.view.solar' | t }}</mat-button-toggle>
      </mat-button-toggle-group>
      @for (v of views; track v) {
        <button type="button" class="sky-look" (click)="look(v)">{{ 'sky.view.' + v | t }}</button>
      }
    </div>
    @if (noGl()) { <p class="nogl">WebGL non disponibile su questo dispositivo.</p> }
  `,
  styles: `
    :host { position: absolute; inset: 0; display: block; overflow: hidden; }
    canvas { width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
    canvas.pointer { cursor: pointer; }
    canvas:active { cursor: grabbing; }
    .labels { position: absolute; inset: 0; pointer-events: none; }
    .label { position: absolute; transform: translate(9px, -50%); font: 600 var(--lf, 11px) var(--font-ui); transition: font-size 0.2s, opacity 0.2s; opacity: 0.4; text-shadow: 0 0 6px #000, 0 0 2px #000; white-space: nowrap; }
    .label.hot { opacity: 1; }
    .tip { position: absolute; transform: translate(14px, -130%); background: var(--surface-solid); border: 1px solid var(--line-strong); border-radius: 8px;
      padding: 4px 9px; font: 600 12.5px var(--font-ui); color: var(--text); white-space: nowrap; }
    .sky-overlays { position: absolute; left: 16px; top: 50%; transform: translateY(-50%); background: var(--surface); --mat-standard-button-toggle-height: 36px; }
    .sky-overlays mat-button-toggle { color: var(--muted); }
    .sky-views { position: absolute; left: 16px; bottom: 16px; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .sky-views mat-button-toggle-group { --mat-standard-button-toggle-height: 32px; background: var(--surface); font-size: 12px; }
    .sky-look { font: 700 8.5px var(--font-display); letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); background: var(--surface);
      border: 1px solid var(--line); border-radius: 999px; padding: 8px 11px; cursor: pointer; }
    .sky-look:hover { color: var(--accent); }
    .nogl { position: absolute; inset: 0; display: grid; place-items: center; color: var(--muted); }
    @media (max-width: 760px) {
      .sky-overlays { top: 12px; transform: none; left: 8px; --mat-standard-button-toggle-height: 32px; }
      .sky-views { left: 8px; bottom: 8px; }
    }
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
  /** Anything picked: nodes, planets, stars, Human Design centres. */
  readonly pick = output<SkyPick>();

  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  protected readonly labels = signal<{ id: string; text: string; x: number; y: number; color: string }[]>([]);
  protected readonly hover = signal<{ id: string; name: string; x: number; y: number } | null>(null);
  protected readonly noGl = signal(false);
  protected readonly labelSize = signal(11);
  protected readonly overlayDefs = OVERLAYS;
  protected readonly overlayList = signal<SkyOverlay[]>(this.loadOverlays());
  protected readonly solarView = signal(false);
  protected readonly views = ['body', 'south', 'zenith'];

  private renderer?: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.05, 3000);
  /** The flat person: it turns to face the camera. Holds the silhouette, the nodes, the HD centres, the relations. */
  private figure = new THREE.Group();
  private groups: Record<SkyOverlay, THREE.Group[]>;
  private horizon = new THREE.Group();
  private ecliptic = new THREE.Group();
  private stars = new THREE.Group();
  private constellations = new THREE.Group();
  private equator = new THREE.Group();
  private hdRing = new THREE.Group();
  private hdCentres = new THREE.Group();
  private nodes = new THREE.Group();
  private ribbonGroup = new THREE.Group();
  private relationsGroup = new THREE.Group();
  private solar = new THREE.Group();
  private skyData: { lines: [string, [number, number][][]][]; names: [string, string, number, number, number][]; stars: [number, number, number][] } | null = null;
  private bodies = new Map<string, SkyBody>();
  private ribbons: Ribbon[] = [];
  /** Where the Sun sits in the scene for the solar view (the Earth = the person at CENTER). */
  private solarOrigin = new THREE.Vector3(0, 1, -RING * RANK['earth']);
  /** Current fade of each overlay (0..1), eased toward on/off. */
  private fade = new Map<SkyOverlay, number>();
  private morph = 0;
  private nodeSprites = new Map<string, THREE.Sprite>();
  private picks: Pick[] = [];
  private sparks: { curve: THREE.QuadraticBezierCurve3; spark: THREE.Sprite; off: number }[] = [];
  private raf = 0;
  private observer?: ResizeObserver;
  /** Orbit camera around a target: yaw (0 = camera south of the person, looking north at the face), pitch, distance. */
  private orbit = { yaw: 0, pitch: 0.12, dist: 4.2, target: CENTER.clone() };
  private goal = { yaw: 0, pitch: 0.12, dist: 4.2, target: CENTER.clone() };
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private moved = false;
  private last = { x: 0, y: 0 };
  private dot = this.dotTexture();
  private glow = this.glowTexture();
  private frame: { lst: number; lat: number; eps: number } = { lst: 0, lat: 45, eps: 23.44 };
  private time = 0;

  constructor() {
    this.groups = {
      horizon: [this.horizon], ecliptic: [this.ecliptic], stars: [this.stars], constellations: [this.constellations], equator: [this.equator],
      hd: [this.hdRing, this.hdCentres], influences: [this.ribbonGroup], nodes: [this.nodes, this.relationsGroup],
    };
    for (const o of OVERLAYS) this.fade.set(o.key, this.overlayList().includes(o.key) ? 1 : 0);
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

  // ---------- overlays ----------

  private loadOverlays(): SkyOverlay[] {
    try {
      const raw = localStorage.getItem(OVERLAY_KEY);
      if (raw) return (JSON.parse(raw) as SkyOverlay[]).filter((k) => OVERLAYS.some((o) => o.key === k));
    } catch { /* storage unavailable: defaults */ }
    return DEFAULT_OVERLAYS;
  }

  protected setOverlays(list: SkyOverlay[]): void {
    this.overlayList.set(list);
    try { localStorage.setItem(OVERLAY_KEY, JSON.stringify(list)); } catch { /* not kept */ }
  }

  /** Sets a group's opacity (every material scaled from its own base opacity); skips when nothing changed. */
  private applyFade(g: THREE.Group, f: number): void {
    if (Math.abs((g.userData['f'] ?? -1) - f) < 0.004) return;
    g.userData['f'] = f;
    g.visible = f > 0.005;
    g.traverse((o) => {
      const mats = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!mats) return;
      for (const m of Array.isArray(mats) ? mats : [mats]) {
        if (m.userData['base'] === undefined) m.userData['base'] = m.opacity;
        m.opacity = m.userData['base'] * f;
      }
    });
  }

  private refade(g: THREE.Group): void {
    g.userData['f'] = -1;
  }

  // ---------- setup ----------

  private init(): void {
    const canvas = this.canvas().nativeElement;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    } catch {
      this.noGl.set(true);
      return;
    }
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.background = new THREE.Color('#04060a');
    this.scene.add(this.universe(), this.horizon, this.ecliptic, this.stars, this.constellations, this.equator, this.hdRing, this.solar, this.ribbonGroup, this.figure);
    this.figure.position.set(0, 0, 0);
    this.earth.position.copy(CENTER);
    this.earth.renderOrder = 10;
    this.earth.userData['id'] = 'earth';
    this.scene.add(this.earth);
    this.figure.add(this.silhouette(), this.nodes, this.hdCentres, this.relationsGroup);
    this.horizon.add(this.ground());
    fetch('sky/sky.json').then((r) => r.json()).then((d) => { this.skyData = d; this.drawConstellations(); }).catch(() => undefined);
    for (const [id, pos] of Object.entries(ANCHORS)) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dot, color: '#bfefff', transparent: true, opacity: 0.3, depthWrite: false, depthTest: false }));
      s.renderOrder = 5;
      s.position.set(pos[0], pos[1], 0.03);
      s.scale.setScalar(0.04);
      this.nodes.add(s);
      this.nodeSprites.set(id, s);
    }
    this.drawSolarRings();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement!);
    this.resize();
    this.rebuild(this.moment(), this.selectedEvent(), this.selectedNode());
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let lastT = performance.now();
    let first = true;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      if (!reduce) this.time += dt;
      this.frameStep(dt, reduce || first);
      first = false;
      this.renderer!.render(this.scene, this.camera);
      this.updateLabels();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private frameStep(dt: number, snap: boolean): void {
    // Ease the camera toward its goal (smooth zoom and view changes).
    const k = snap ? 1 : 1 - Math.pow(0.0015, dt);
    this.orbit.yaw += (this.goal.yaw - this.orbit.yaw) * k;
    this.orbit.pitch += (this.goal.pitch - this.orbit.pitch) * k;
    this.orbit.dist += (this.goal.dist - this.orbit.dist) * k;
    this.orbit.target.lerp(this.goal.target, k);
    // One parameter drives the sky → solar system motion: how far the camera is.
    const e = THREE.MathUtils.smoothstep(this.orbit.dist, MORPH_FROM, MORPH_TO);
    this.morph = e;
    const solar = e > 0.5;
    if (solar !== this.solarView()) this.solarView.set(solar);
    const o = this.orbit;
    const target = o.target.clone().lerp(this.solarOrigin, e);
    this.camera.position.set(
      target.x + Math.sin(o.yaw) * Math.cos(o.pitch) * o.dist,
      target.y + Math.sin(o.pitch) * o.dist,
      target.z + Math.cos(o.yaw) * Math.cos(o.pitch) * o.dist,
    );
    this.camera.lookAt(target);
    // The flat figure turns to face the camera.
    const face = Math.atan2(this.camera.position.x - this.figure.position.x, this.camera.position.z - this.figure.position.z);
    this.figure.rotation.y += (face - this.figure.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI;
    // Overlays fade in and out; the sky's own overlays also give way to the solar system.
    const step = snap ? 1 : dt / 0.3;
    for (const ov of OVERLAYS) {
      const want = this.overlayList().includes(ov.key) ? 1 : 0;
      const cur = this.fade.get(ov.key)!;
      const next = cur + Math.max(-step, Math.min(step, want - cur));
      this.fade.set(ov.key, next);
      const f = next * (ov.sky ? 1 - e : 1);
      for (const g of this.groups[ov.key]) this.applyFade(g, f);
    }
    this.applyFade(this.solar, e);
    // Every body glides between its place in the sky and its place around the Sun.
    const glide = snap ? 1 : 1 - Math.pow(0.002, dt);
    const tmp = new THREE.Vector3();
    for (const [, b] of this.bodies) {
      tmp.lerpVectors(b.sky, b.solar, e);
      b.sprite.position.lerp(tmp, glide);
      const m = b.sprite.material as THREE.SpriteMaterial;
      m.opacity = THREE.MathUtils.lerp(b.dim ? 0.4 : 1, 1, e);
      const hot = this.hover()?.id === b.sprite.userData['id'] ? 1.3 : 1;
      b.sprite.scale.setScalar(b.size * (0.6 + 0.55 * e) * hot);
    }
    // Far out the person becomes the Earth: the figure shrinks into it and the Earth's icon takes its place.
    const toEarth = THREE.MathUtils.smoothstep(e, 0.45, 0.85);
    const shrink = 1 - 0.92 * toEarth;
    this.figure.scale.setScalar(shrink);
    this.figure.position.y = CENTER.y * (1 - shrink);
    this.figure.visible = toEarth < 0.98;
    (this.earth.material as THREE.SpriteMaterial).opacity = toEarth;
    this.earth.visible = toEarth > 0.01;
    this.earth.scale.setScalar(0.09 * (0.6 + 0.55 * e) * (this.hover()?.id === 'earth' ? 1.3 : 1));
    this.updateRibbons(e);
    for (const sp of this.sparks) {
      const u = (this.time * 0.3 + sp.off) % 1;
      sp.spark.position.copy(sp.curve.getPoint(u));
      (sp.spark.material as THREE.SpriteMaterial).opacity = Math.sin(u * Math.PI) * (this.fade.get('nodes') ?? 1);
    }
    for (const [, s] of this.nodeSprites) {
      const lit = (s.userData['light'] as number | undefined) ?? 0;
      const hot = s.userData['hot'] ? 1.7 : 1;
      s.scale.setScalar((0.026 + lit * 0.03 + Math.sin(this.time * 2.4 + s.position.y * 9) * 0.004 * lit) * hot);
    }
    // The sky's colour follows the Sun by day, deep space in the solar view.
    const bg = (this.scene.background as THREE.Color);
    bg.copy(new THREE.Color('#04060a').lerp(new THREE.Color('#10303d'), (this.dayLight ?? 0) * 0.75 * (1 - e)));
    const ls = Math.round(Math.max(10, Math.min(18, 11 * (4.2 / Math.max(0.5, o.dist)) ** 0.6)));
    if (ls !== this.labelSize()) this.labelSize.set(ls);
  }

  private dayLight = 0;
  private earth = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture('earth'), transparent: true, opacity: 0, depthWrite: false, depthTest: false, sizeAttenuation: false }));

  private resize(): void {
    const el = this.canvas().nativeElement.parentElement!;
    const w = el.clientWidth;
    const h = el.clientHeight;
    this.renderer?.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    // On a narrow screen the camera backs off a little so the solar system fits.
    this.camera.fov = this.camera.aspect < 0.8 ? 52 : 42;
    this.camera.updateProjectionMatrix();
  }

  // ---------- sky geometry ----------

  /** Azimuth (from north, clockwise) and altitude in degrees → a point on the sphere. North is −z, east +x. */
  private dir(az: number, alt: number, r = SR): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(az * D) * Math.cos(alt * D) * r, Math.sin(alt * D) * r, -Math.cos(az * D) * Math.cos(alt * D) * r).add(CENTER);
  }

  /** Equatorial (RA, Dec in degrees) → azimuth/altitude for the moment's frame. */
  private equToHor(ra: number, dec: number): { az: number; alt: number } {
    const { lst, lat } = this.frame;
    const h = (lst - ra) * D;
    const phi = lat * D;
    const d = dec * D;
    const alt = Math.asin(Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(h));
    const az = Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(phi) - Math.tan(d) * Math.cos(phi)) + Math.PI;
    return { az: az / D, alt: alt / D };
  }

  /** Ecliptic (longitude, latitude) → equatorial → horizontal. */
  private eclToHor(lon: number, lat = 0): { az: number; alt: number } {
    const e = this.frame.eps * D;
    const l = lon * D;
    const b = lat * D;
    const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
    const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
    return this.equToHor(ra / D, dec / D);
  }

  private eclPoint(lon: number, lat = 0, r = SR): THREE.Vector3 {
    const h = this.eclToHor(lon, lat);
    return this.dir(h.az, h.alt, r);
  }

  /** A heliocentric ecliptic vector (AU) → the compact solar system: its true direction, its rank as distance. */
  private compact(body: string, x: number, y: number, z: number): THREE.Vector3 {
    const r = RING * (RANK[body] ?? 3);
    const lon = Math.atan2(y, x);
    const lat = Math.atan2(z, Math.hypot(x, y)) * LAT_GAIN;
    return new THREE.Vector3(Math.cos(lon) * Math.cos(lat) * r, Math.sin(lat) * r, -Math.sin(lon) * Math.cos(lat) * r);
  }

  // ---------- interaction ----------

  protected down(e: PointerEvent): void {
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.moved = false;
    this.last = { x: e.clientX, y: e.clientY };
    if (this.pointers.size === 2) this.pinch = this.pinchDist();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }

  private pinchDist(): number {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  protected move(e: PointerEvent): void {
    if (this.pointers.has(e.pointerId)) {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const d = this.pinchDist();
        if (this.pinch > 0 && d > 0) this.zoom(this.pinch / d);
        this.pinch = d;
        this.moved = true;
        return;
      }
      const dx = e.clientX - this.last.x;
      const dy = e.clientY - this.last.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) this.moved = true;
      this.goal.yaw -= dx * 0.006;
      this.goal.pitch = Math.max(-0.35, Math.min(1.45, this.goal.pitch + dy * 0.004));
      this.last = { x: e.clientX, y: e.clientY };
      return;
    }
    const hits = this.pickAt(e);
    const h = hits[0];
    for (const [, s] of this.nodeSprites) s.userData['hot'] = false;
    if (h?.kind === 'node') this.nodeSprites.get(h.id)!.userData['hot'] = true;
    const r = this.canvas().nativeElement.getBoundingClientRect();
    this.hover.set(h ? { id: h.id, name: hits.length > 1 ? `${h.name} +${hits.length - 1}` : h.name, x: e.clientX - r.left, y: e.clientY - r.top } : null);
  }

  protected up(e: PointerEvent): void {
    const wasPinch = this.pointers.size > 1;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = 0;
    if (this.moved || wasPinch || e.type === 'pointercancel') return;
    const hits = this.pickAt(e);
    if (!hits.length) return;
    if (hits.length > 1 && this.morph < 0.5) {
      // Several things under the pointer: fly closer to them so they separate.
      const c = new THREE.Vector3();
      for (const h of hits) c.add(h.obj.getWorldPosition(new THREE.Vector3()));
      c.divideScalar(hits.length);
      this.goal.target.copy(c);
      this.goal.dist = Math.max(0.8, this.goal.dist * 0.45);
      return;
    }
    const h = hits[0];
    if (h.kind === 'node') {
      this.nodePick.emit(h.id);
      this.pick.emit({ kind: 'node', id: h.id, name: h.name });
    } else if (h.id.startsWith('hd-')) this.pick.emit({ kind: 'hd', id: h.id, name: h.name });
    else if (h.id.startsWith('star:')) this.pick.emit({ kind: 'star', id: h.id.slice(5), name: h.name });
    else this.pick.emit({ kind: 'planet', id: h.id, name: h.name });
  }

  protected hoverOut(): void {
    this.hover.set(null);
    for (const [, s] of this.nodeSprites) s.userData['hot'] = false;
  }

  protected wheel(e: WheelEvent): void {
    e.preventDefault();
    this.zoom(Math.exp(e.deltaY * 0.0012));
  }

  private zoom(f: number): void {
    this.goal.dist = Math.max(0.8, Math.min(24, this.goal.dist * f));
    // Zooming out always comes back around the person (the solar view then centres on the Sun by itself).
    if (this.goal.dist > 2.5) this.goal.target.lerp(CENTER, 0.5);
  }

  /** Sky or solar system: the same scene, the camera backs off and every body glides to its other place. */
  protected view(v: 'sky' | 'solar'): void {
    if (v === 'solar') this.goal = { yaw: this.goal.yaw, pitch: 0.85, dist: 16, target: CENTER.clone() };
    else this.goal = { yaw: 0, pitch: 0.12, dist: 4.2, target: CENTER.clone() };
  }

  /** Preset views: the person, the southern sky from behind the head, the zenith. */
  protected look(key: string): void {
    const head = new THREE.Vector3(0, 1.7, 0);
    const v: Record<string, { yaw: number; pitch: number; dist: number; target: THREE.Vector3 }> = {
      body: { yaw: 0, pitch: 0.12, dist: 4.2, target: CENTER.clone() },
      south: { yaw: Math.PI, pitch: 0.18, dist: 1.4, target: head },
      zenith: { yaw: 0, pitch: -1.2, dist: 0.9, target: head },
    };
    const g = v[key];
    this.goal = { yaw: g.yaw, pitch: g.pitch, dist: g.dist, target: g.target.clone() };
  }

  /** What is under the pointer, nearest first; things within 16 px of each other count as overlapping. */
  private pickAt(e: MouseEvent): Pick[] {
    const el = this.canvas().nativeElement;
    const r = el.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    const v = new THREE.Vector3();
    const out: { p: Pick; d: number; z: number }[] = [];
    const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent));
    for (const p of this.picks) {
      if (!shown(p.obj)) continue;
      p.obj.getWorldPosition(v);
      v.project(this.camera);
      if (v.z > 1) continue;
      const sx = (v.x * 0.5 + 0.5) * r.width;
      const sy = (-v.y * 0.5 + 0.5) * r.height;
      const d = Math.hypot(sx - px, sy - py);
      if (d < 16) out.push({ p, d, z: v.z });
    }
    return out.sort((a, b) => a.d - b.d || a.z - b.z).map((o) => o.p);
  }

  // ---------- content ----------

  private rebuild(m: Moment | null, ev: DEvent | null, node: string | null): void {
    for (const g of [this.ecliptic, this.stars, this.equator, this.hdRing, this.hdCentres, this.relationsGroup]) this.clear(g);
    this.clear(this.horizon, 1);
    this.sparks = [];
    this.picks = [];
    if (m?.angles) this.frame = { lst: m.angles.lst, lat: m.angles.latitude, eps: m.angles.obliquity };
    this.drawSphere();
    this.drawStars();
    this.drawConstellations();
    if (m) {
      this.drawHumanDesign(m);
      this.drawEcliptic();
      this.drawBodies(m, ev);
      this.drawEnvironment(m);
      const sun = m.sky.find((b) => b.id === 'sun');
      const hs = sun ? this.eclToHor(sun.longitude) : { az: 0, alt: -30 };
      this.dayLight = THREE.MathUtils.clamp((hs.alt + 8) / 30, 0, 1);
    }
    this.drawLights(m, ev, node);
    for (const [id, s] of this.nodeSprites) if (s.visible) this.picks.push({ kind: 'node', id, name: this.store.nodeName(id), obj: s });
    this.drawRibbons(m, ev, node);
    if (node) this.drawRelations(node);
    for (const gs of Object.values(this.groups)) for (const g of gs) this.refade(g);
    this.refade(this.solar);
  }

  private clear(g: THREE.Group, keep = 0): void {
    for (const c of g.children.slice(keep)) {
      g.remove(c);
      c.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
  }

  private line(points: THREE.Vector3[], color: string, opacity: number, group: THREE.Group): THREE.Line {
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    group.add(l);
    return l;
  }

  /** Altitude circles, the meridian and the cardinal points (horizon overlay); the celestial equator (its own). */
  private drawSphere(): void {
    for (const alt of [30, 60]) this.line(Array.from({ length: 129 }, (_, i) => this.dir((i / 128) * 360, alt)), '#7fe3ea', 0.08, this.horizon);
    this.line(Array.from({ length: 129 }, (_, i) => this.dir((i / 128) * 360, 0)), '#7fe3ea', 0.4, this.horizon);
    this.line(Array.from({ length: 65 }, (_, i) => this.dir(0, -10 + (i / 64) * 200)), '#7fe3ea', 0.08, this.horizon);
    for (const [label, az] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]] as const) {
      const t = this.sprite(this.textTexture(label, '#7fe3ea'), '#ffffff', 0.32, 0.9);
      t.position.copy(this.dir(az, 3));
      this.horizon.add(t);
    }
    this.line(Array.from({ length: 129 }, (_, i) => { const h = this.equToHor((i / 128) * 360, 0); return this.dir(h.az, h.alt); }), '#6c8fe0', 0.35, this.equator);
  }

  /** The brightest stars as small flat sparks, sized by magnitude. */
  private drawStars(): void {
    const tex = starTexture();
    for (const s of STARS) {
      const h = this.equToHor(s.ra, s.dec);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: '#e8f4ff', transparent: true, opacity: h.alt < 0 ? 0.25 : 0.95, depthWrite: false, sizeAttenuation: false }));
      sp.scale.setScalar(Math.max(0.012, 0.03 - s.mag * 0.007));
      sp.position.copy(this.dir(h.az, h.alt, SR * 0.995));
      this.stars.add(sp);
      if (s.mag < 1.6) this.picks.push({ kind: 'planet', id: 'star:' + s.name, name: s.name, obj: sp });
    }
  }

  /** All 88 constellations (lines and names) and the stars to magnitude 5.5, from the d3-celestial catalogue. */
  private drawConstellations(): void {
    this.clear(this.constellations);
    const d = this.skyData;
    if (!d) return;
    const pos: number[] = [];
    for (const [ra, dec, mag] of d.stars) {
      if (mag < 1.6) continue;
      const h = this.equToHor(ra, dec);
      const p = this.dir(h.az, h.alt, SR * 1.01);
      pos.push(p.x, p.y, p.z);
    }
    this.constellations.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)),
      new THREE.PointsMaterial({ color: '#cfe3f0', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.6, depthWrite: false })));
    for (const [, segs] of d.lines) {
      for (const seg of segs) {
        const pts = seg.map(([ra, dec]) => { const h = this.equToHor(ra, dec); return this.dir(h.az, h.alt, SR * 1.005); });
        this.line(pts, '#7fe3ea', 0.3, this.constellations);
      }
    }
    for (const [, name, ra, dec, rank] of d.names) {
      if (rank > 2) continue;
      const h = this.equToHor(ra, dec);
      const t = this.sprite(this.wideText(name.toUpperCase(), '#7fe3ea'), '#ffffff', 0.9, rank === 1 ? 0.55 : 0.35);
      t.scale.set(0.9, 0.22, 1);
      t.position.copy(this.dir(h.az, h.alt, SR));
      this.constellations.add(t);
    }
    this.refade(this.constellations);
  }

  /** Human Design: the 64-gate mandala as a ring around the body, the gates lit by the planets now and at birth, the
   *  nine centres on the body (defined = gold, open = outline) joined by their channels. */
  private drawHumanDesign(m: Moment): void {
    const R = 1.25;
    const ringY = 1.0;
    const at = (lon: number, r = R) => new THREE.Vector3(Math.cos(-lon * D) * r, ringY, Math.sin(-lon * D) * r);
    const transit = new Map<number, string>();
    for (const sig of m.signals.filter((x) => x.kind === 'hd-gate')) transit.set(Number(sig.tags['gate']), sig.tags['body']);
    const natal = new Set(m.humanDesign.natalGates);
    MANDALA.forEach((gate, i) => {
      const lon = 302 + i * 5.625;
      const on = transit.has(gate);
      const color = on ? (PLANET_COLORS[transit.get(gate)!] ?? '#7fe3ea') : natal.has(gate) ? '#d9b56c' : '#2c3a40';
      this.line(Array.from({ length: 6 }, (_, k) => at(lon + 0.3 + k * 1)), color, on ? 1 : natal.has(gate) ? 0.8 : 0.5, this.hdRing);
      if (on || natal.has(gate)) {
        const t = this.sprite(this.textTexture(String(gate), color), '#ffffff', on ? 0.14 : 0.1, on ? 1 : 0.7);
        t.position.copy(at(lon + 2.8, R + 0.12));
        this.hdRing.add(t);
      }
      if (on) {
        const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(transit.get(gate)!), transparent: true, depthWrite: false, sizeAttenuation: false }));
        g.scale.setScalar(0.018);
        g.position.copy(at(lon + 2.8, R + 0.3));
        this.hdRing.add(g);
      }
    });
    const defined = new Set(m.humanDesign.definedCenters);
    const c = (id: string) => new THREE.Vector3(HD_CENTERS[id][0], HD_CENTERS[id][1], 0.02);
    for (const [a, b] of HD_LINKS) this.line([c(a), c(b)], '#7fe3ea', 0.3, this.hdCentres);
    for (const id of Object.keys(HD_CENTERS)) {
      const on = defined.has(id);
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.032, 4), new THREE.MeshBasicMaterial({ color: on ? '#d9b56c' : '#0b1a1e', transparent: true, opacity: 0.95, depthTest: false }));
      mesh.position.copy(c(id)).setZ(0.025);
      mesh.renderOrder = 4;
      const rim = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 4 }, (_, k) => new THREE.Vector3(Math.cos((k * Math.PI) / 2) * 0.034, Math.sin((k * Math.PI) / 2) * 0.034, 0))),
        new THREE.LineBasicMaterial({ color: on ? '#f3dca0' : '#7fe3ea', transparent: true, opacity: 0.9, depthTest: false }));
      rim.renderOrder = 4;
      mesh.add(rim);
      this.hdCentres.add(mesh);
      this.picks.push({ kind: 'planet', id, name: this.store.nodeName(id), obj: mesh });
    }
  }

  /** The orbit rings of the compact solar system (they fade in with the zoom-out). */
  private drawSolarRings(): void {
    for (const [body, rank] of Object.entries(RANK)) {
      const r = rank * RING;
      const pts = Array.from({ length: 129 }, (_, i) => new THREE.Vector3(Math.cos((i / 128) * Math.PI * 2) * r, 0, Math.sin((i / 128) * Math.PI * 2) * r));
      this.line(pts, body === 'earth' ? '#6c8fe0' : '#7fe3ea', body === 'earth' ? 0.55 : 0.22, this.solar);
    }
    // A faint disc of the plane, and the Earth's place glowing: that is the person.
    const disc = new THREE.Mesh(new THREE.RingGeometry(RING * 0.6, RING * 9.4, 96), new THREE.MeshBasicMaterial({ color: '#7fe3ea', transparent: true, opacity: 0.035, side: THREE.DoubleSide, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2;
    this.solar.add(disc);
  }

  /**
   * The Sun, the Moon and the planets as icons. Each knows two places: in the sky (alt/az on the sphere) and in the
   * compact solar system (around the Sun, the person = the Earth at the centre of the scene).
   */
  private drawBodies(m: Moment, ev: DEvent | null): void {
    const involved = new Set(Object.entries(ev?.subjects ?? {}).filter(([k]) => /body|transitBody|bodyA|bodyB/.test(k)).flatMap(([, v]) => v.split(',')));
    const phase = m.signals.find((s) => s.kind === 'lunar-phase')?.value ?? 180;
    const helio = new Map((m.helio ?? []).map((h) => [h.body, h] as const));
    const earth = helio.get('earth');
    const earthAt = earth ? this.compact('earth', earth.x, earth.y, earth.z) : new THREE.Vector3(0, 0, RING * RANK['earth']);
    this.solarOrigin = CENTER.clone().sub(earthAt);
    this.solar.position.copy(this.solarOrigin);
    const seen = new Set<string>();
    for (const b of m.sky) {
      if (b.id === 'north-node') continue;
      seen.add(b.id);
      const h = this.eclToHor(b.longitude, b.latitude ?? 0);
      const sky = this.dir(h.az, h.alt, SR * 0.96);
      let solar: THREE.Vector3;
      if (b.id === 'sun') solar = this.solarOrigin.clone();
      else if (b.id === 'moon') {
        const l = b.longitude * D;
        solar = CENTER.clone().add(new THREE.Vector3(Math.cos(l) * 0.42, 0.05, -Math.sin(l) * 0.42));
      } else {
        const p = helio.get(b.id);
        solar = p ? this.compact(b.id, p.x, p.y, p.z).add(this.solarOrigin) : sky.clone();
      }
      const size = b.id === 'sun' ? 0.12 : b.id === 'moon' ? 0.06 : b.id === 'jupiter' || b.id === 'saturn' ? 0.1 : 0.08;
      let body = this.bodies.get(b.id);
      const tex = iconTexture(b.id, phase);
      if (!body) {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, sizeAttenuation: false }));
        sprite.renderOrder = 10;
        sprite.userData['id'] = b.id;
        this.scene.add(sprite);
        body = { sprite, sky, solar, below: false, size, dim: false };
        sprite.position.copy(sky);
        this.bodies.set(b.id, body);
      }
      (body.sprite.material as THREE.SpriteMaterial).map = tex;
      body.sky = sky;
      body.solar = solar;
      body.below = h.alt < 0;
      body.dim = body.below || (involved.size > 0 && !involved.has(b.id));
      const retro = b.retrograde ? ' ℞' : '';
      this.picks.push({ kind: 'planet', id: b.id, name: `${b.name}${retro}${body.below ? ' ↓' : ''} · ${b.position}`, obj: body.sprite });
    }
    for (const [id, body] of this.bodies) if (!seen.has(id)) { this.scene.remove(body.sprite); this.bodies.delete(id); }
  }

  private drawEcliptic(): void {
    this.line(Array.from({ length: 181 }, (_, i) => this.eclPoint(i * 2)), '#d9b56c', 0.55, this.ecliptic);
    SIGNS.forEach((sign, i) => {
      this.line([this.eclPoint(i * 30, -2.5), this.eclPoint(i * 30, 2.5)], '#d9b56c', 0.45, this.ecliptic);
      const g = this.sprite(this.textTexture(glyph(sign), '#d9b56c'), '#ffffff', 0.3, 0.85);
      g.position.copy(this.eclPoint(i * 30 + 15, 4.5));
      this.ecliptic.add(g);
    });
  }

  private drawEnvironment(m: Moment): void {
    // Kp: a glowing veil low on the northern horizon (an aurora), red in a storm.
    const kp = m.signals.find((s) => s.kind === 'geomagnetic')?.value ?? 0;
    if (kp >= 3) {
      const pts = Array.from({ length: 41 }, (_, i) => this.dir(300 + i * 3, 4 + (kp - 3) * 4));
      const l = this.line(pts, kp >= 5 ? '#e0704c' : '#5fb48a', 0.7, this.horizon);
      (l.material as THREE.LineBasicMaterial).blending = THREE.AdditiveBlending;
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
      const color = evZones.has(id) && ev?.valence ? VALENCE_COLORS[ev.valence] : l ? VALENCE_COLORS[l.valence] : '#bfefff';
      const light = evZones.has(id) ? 1 : l && focus ? l.light : 0;
      const mat = s.material as THREE.SpriteMaterial;
      mat.color.set(color);
      mat.userData['base'] = id === node ? 1 : light > 0 ? 0.45 + 0.5 * light : 0.22;
      s.userData['light'] = id === node ? 1 : light;
    }
  }

  // ---------- influences ----------

  private static ribbonMaterial(color: THREE.Color): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: { color: { value: color }, time: { value: 0 }, alpha: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform vec3 color; uniform float time; uniform float alpha; varying vec2 vUv;
        void main() {
          float edge = pow(1.0 - abs(vUv.y * 2.0 - 1.0), 1.8);
          float along = smoothstep(0.0, 0.06, vUv.x) * (1.0 - 0.8 * smoothstep(0.55, 1.0, vUv.x));
          float flow = 0.6 + 0.4 * sin(vUv.x * 16.0 - time * 2.4);
          gl_FragColor = vec4(color * (0.8 + 0.4 * edge), edge * along * flow * alpha);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
  }

  /** Which planets reach which nodes: the selected event's, otherwise the strongest readings of the moment. */
  private drawRibbons(m: Moment | null, ev: DEvent | null, node: string | null): void {
    for (const r of this.ribbons) { this.ribbonGroup.remove(r.mesh); r.mesh.geometry.dispose(); (r.mesh.material as THREE.Material).dispose(); }
    this.ribbons = [];
    if (!m) return;
    const bodiesOf = (e: DEvent) => Object.entries(e.subjects).filter(([k]) => /^(body|transitBody|bodyA|bodyB)$/.test(k)).flatMap(([, v]) => v.split(','));
    const pairs: { body: string; node: string; weight: number; strong: boolean }[] = [];
    if (ev) for (const b of bodiesOf(ev)) for (const z of ev.zones.filter((z) => ANCHORS[z]).slice(0, 4)) pairs.push({ body: b, node: z, weight: 1, strong: true });
    else if (!node) {
      for (const r of m.events.filter((e) => e.family === 'reading').sort((a, b) => b.weight - a.weight)) {
        for (const b of bodiesOf(r)) for (const z of r.zones.filter((z) => ANCHORS[z]).slice(0, 2)) {
          if (!pairs.some((p) => p.body === b && p.node === z)) pairs.push({ body: b, node: z, weight: Math.min(1, r.weight), strong: false });
        }
        if (pairs.length >= 12) break;
      }
    }
    const N = 32;
    const index: number[] = [];
    for (let i = 0; i < N; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    for (const p of pairs.slice(0, 12)) {
      if (!this.bodies.has(p.body)) continue;
      const color = new THREE.Color(PLANET_COLORS[p.body] ?? '#d9b56c');
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((N + 1) * 6), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: N + 1 }, (_, i) => [i / N, 0, i / N, 1]).flat(), 2));
      g.setIndex(index);
      const mesh = new THREE.Mesh(g, BodySky.ribbonMaterial(color));
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      mesh.material.opacity = p.strong ? 1 : 0.35 + 0.5 * p.weight;
      this.ribbonGroup.add(mesh);
      this.ribbons.push({ body: p.body, node: p.node, color, width: p.strong ? 0.07 : 0.035 + 0.03 * p.weight, mesh, strong: p.strong });
    }
  }

  /** Each ribbon follows its planet and its node: a soft curved band facing the camera, wider at the planet. */
  private updateRibbons(e: number): void {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const mid = new THREE.Vector3();
    const p = new THREE.Vector3();
    const t = new THREE.Vector3();
    const side = new THREE.Vector3();
    const view = new THREE.Vector3();
    for (const r of this.ribbons) {
      const body = this.bodies.get(r.body);
      const node = this.nodeSprites.get(r.node);
      if (!body || !node) continue;
      a.copy(body.sprite.position);
      node.getWorldPosition(b);
      const len = a.distanceTo(b);
      mid.lerpVectors(a, b, 0.5).add(new THREE.Vector3(0, 0.18 * len, 0));
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const pos = r.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const N = pos.count / 2 - 1;
      const width = r.width * (1 + 1.6 * e);
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        curve.getPoint(u, p);
        curve.getTangent(u, t);
        view.subVectors(this.camera.position, p).normalize();
        side.crossVectors(t, view).normalize().multiplyScalar(width * (0.3 + 0.7 * (1 - u)));
        pos.setXYZ(2 * i, p.x + side.x, p.y + side.y, p.z + side.z);
        pos.setXYZ(2 * i + 1, p.x - side.x, p.y - side.y, p.z - side.z);
      }
      pos.needsUpdate = true;
      const mat = r.mesh.material as THREE.ShaderMaterial;
      mat.uniforms['time'].value = this.time;
      mat.uniforms['alpha'].value = mat.opacity * (0.75 + 0.5 * e);
    }
  }

  /** Threads from the selected node to its parent, its children and its relations, in the colour of the school. */
  private drawRelations(node: string): void {
    const links: { to: string; color: string }[] = [];
    const n = this.store.node(node);
    if (n?.parent) links.push({ to: n.parent, color: '#8d9ba1' });
    for (const c of this.store.catalog()?.body ?? []) if (c.parent === node) links.push({ to: c.id, color: '#8d9ba1' });
    for (const r of this.relations()) {
      if (r.from === node) links.push({ to: r.to, color: schoolColor(r.school) });
      if (r.to === node) links.push({ to: r.from, color: schoolColor(r.school) });
    }
    const a = ANCHORS[node];
    if (!a) return;
    for (const l of links) {
      const b = ANCHORS[l.to];
      if (!b) continue;
      const from = new THREE.Vector3(a[0], a[1], 0.04);
      const to = new THREE.Vector3(b[0], b[1], 0.04);
      const mid = from.clone().lerp(to, 0.5).add(new THREE.Vector3(0.18, 0.06, 0));
      const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
      const ln = this.line(curve.getPoints(30), l.color, 0.85, this.relationsGroup);
      (ln.material as THREE.LineBasicMaterial).depthTest = false;
      ln.renderOrder = 4;
      const spark = this.sprite(this.glow, l.color, 0.05, 1);
      spark.renderOrder = 6;
      (spark.material as THREE.SpriteMaterial).depthTest = false;
      this.relationsGroup.add(spark);
      this.sparks.push({ curve, spark, off: Math.random() });
      const s = this.nodeSprites.get(l.to);
      if (s) s.userData['light'] = Math.max(0.5, (s.userData['light'] as number) ?? 0);
    }
  }

  /** Names on screen: every visible node when a layer is chosen, otherwise the lit ones and the selection's. */
  private updateLabels(): void {
    const m = this.moment();
    const ev = this.selectedEvent();
    const node = this.selectedNode();
    const layers = this.layers();
    const wanted = new Set<string>();
    if ((this.fade.get('nodes') ?? 0) > 0.5) {
      for (const z of ev?.zones ?? []) wanted.add(z);
      if (node) wanted.add(node);
      if (node) for (const r of this.relations()) {
        if (r.from === node) wanted.add(r.to);
        if (r.to === node) wanted.add(r.from);
      }
      if (layers) for (const [id, s] of this.nodeSprites) { if (s.visible) wanted.add(id); }
      else if (!ev && !node) for (const l of (m?.lights ?? []).slice(0, 6)) wanted.add(l.node);
    }
    const el = this.canvas().nativeElement;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const lights = new Map((m?.lights ?? []).map((l) => [l.node, l] as const));
    const out: { id: string; text: string; x: number; y: number; color: string }[] = [];
    const v = new THREE.Vector3();
    for (const id of wanted) {
      const s = this.nodeSprites.get(id);
      if (!s?.visible) continue;
      s.getWorldPosition(v);
      v.project(this.camera);
      if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) continue;
      const valence = ev?.zones.includes(id) ? ev.valence : lights.get(id)?.valence;
      out.push({ id, text: this.store.nodeName(id), x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, color: valence ? VALENCE_COLORS[valence] : '#cfefff' });
      if (out.length >= 40) break;
    }
    const prev = this.labels();
    if (prev.length !== out.length || prev.some((p, i) => p.id !== out[i].id || Math.abs(p.x - out[i].x) > 0.5 || Math.abs(p.y - out[i].y) > 0.5)) this.labels.set(out);
  }

  // ---------- primitives ----------

  /**
   * The person as a flat silhouette (front view, ~1.82 m): a tonal fill lit from the upper left, a thin luminous
   * outline and a soft halo behind. It lives in the figure group, which always faces the camera.
   */
  private silhouette(): THREE.Group {
    const g = new THREE.Group();
    const right: [number, number][] = [
      [0.045, 1.53], [0.058, 1.465], [0.15, 1.425], [0.215, 1.392], [0.245, 1.33], [0.255, 1.2], [0.272, 1.06], [0.292, 0.9], [0.305, 0.8],
      [0.29, 0.74], [0.262, 0.762], [0.25, 0.88], [0.228, 1.04], [0.205, 1.17], [0.186, 1.08], [0.162, 1.0], [0.176, 0.9], [0.17, 0.78],
      [0.15, 0.6], [0.13, 0.45], [0.124, 0.3], [0.112, 0.12], [0.145, 0.04], [0.132, 0.0], [0.045, 0.0], [0.05, 0.1], [0.058, 0.3],
      [0.052, 0.5], [0.028, 0.74],
    ];
    const pts = [...right, [0, 0.765] as [number, number], ...[...right].reverse().map(([x, y]) => [-x, y] as [number, number])].map(([x, y]) => new THREE.Vector2(x, y));
    const body = new THREE.Shape();
    body.moveTo(pts[0].x, pts[0].y);
    body.splineThru(pts.slice(1));
    body.closePath();
    const head = new THREE.Shape();
    head.absellipse(0, 1.638, 0.092, 0.116, 0, Math.PI * 2, false, 0);
    const fill = new THREE.ShaderMaterial({
      uniforms: {},
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec2 vP;
        void main() {
          vec3 low = vec3(0.035, 0.11, 0.13);
          vec3 high = vec3(0.10, 0.30, 0.34);
          vec3 c = mix(low, high, smoothstep(0.0, 1.75, vP.y));
          float light = 1.0 - smoothstep(0.0, 0.75, distance(vP, vec2(-0.1, 1.42)));
          float shade = smoothstep(0.05, 0.3, vP.x) * 0.25;
          c += vec3(0.25, 0.55, 0.58) * light * 0.35;
          c *= 1.0 - shade;
          gl_FragColor = vec4(c, 0.94);
        }`,
      transparent: true, depthWrite: false,
    });
    for (const s of [body, head]) {
      const halo = new THREE.Mesh(new THREE.ShapeGeometry(s, 48), new THREE.MeshBasicMaterial({ color: '#7fe3ea', transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.set(1.08, 1.02, 1);
      halo.position.set(0, -0.01, -0.01);
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(s, 48), fill);
      mesh.renderOrder = 1;
      const outline = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(s.getSpacedPoints(220).map((p) => new THREE.Vector3(p.x, p.y, 0.005))),
        new THREE.LineBasicMaterial({ color: '#7fe3ea', transparent: true, opacity: 0.75 }));
      outline.renderOrder = 2;
      g.add(halo, mesh, outline);
    }
    // The spine of light: a faint central line where the chakras and the HD centres sit.
    this.line([new THREE.Vector3(0, 0.78, 0.006), new THREE.Vector3(0, 1.76, 0.006)], '#7fe3ea', 0.18, g);
    return g;
  }

  /** A faint universe far behind everything: stars and a soft band like the Milky Way. */
  private universe(): THREE.Points {
    const pos: number[] = [];
    const col: number[] = [];
    let seed = 23;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 6000; i++) {
      const band = i < 2500;
      const a = rnd() * Math.PI * 2;
      const y = band ? (rnd() - 0.5) * 0.25 : rnd() * 2 - 1;
      const r = 900 + rnd() * 300;
      const c = Math.sqrt(1 - y * y);
      const v = new THREE.Vector3(Math.cos(a) * c, y, Math.sin(a) * c).applyAxisAngle(new THREE.Vector3(1, 0, 0), 1.05).multiplyScalar(r);
      pos.push(v.x, v.y, v.z);
      const b = 0.35 + rnd() * 0.65;
      col.push(b * 0.8, b * 0.9, b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ size: 1.3, vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: false }));
  }

  /** The ground: a translucent disc engraved with luminous rings and the 24 directions (part of the horizon overlay). */
  private ground(): THREE.Group {
    const g = new THREE.Group();
    const stone = new THREE.Mesh(new THREE.CircleGeometry(SR, 96), new THREE.MeshBasicMaterial({ color: '#0b1216', transparent: true, opacity: 0.4, depthWrite: false }));
    stone.rotation.x = -Math.PI / 2;
    stone.renderOrder = -1;
    g.add(stone);
    const ring = (r: number, opacity: number) => {
      const pts = Array.from({ length: 129 }, (_, i) => new THREE.Vector3(Math.cos((i / 128) * Math.PI * 2) * r, 0.004, Math.sin((i / 128) * Math.PI * 2) * r));
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#7fe3ea', transparent: true, opacity })));
    };
    ring(0.55, 0.5);
    ring(0.62, 0.25);
    ring(SR * 0.6, 0.12);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r0 = i % 6 === 0 ? 0.45 : 0.62;
      const pts = [new THREE.Vector3(Math.sin(a) * r0, 0.004, -Math.cos(a) * r0), new THREE.Vector3(Math.sin(a) * 0.7, 0.004, -Math.cos(a) * 0.7)];
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#7fe3ea', transparent: true, opacity: i % 6 === 0 ? 0.8 : 0.35 })));
    }
    return g;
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
    r.addColorStop(0.22, 'rgba(255,255,255,.6)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  /** A body node: a flat disc with a darker rim and a soft halo, tinted by its valence. */
  private dotTexture(): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const h = g.createRadialGradient(32, 32, 10, 32, 32, 32);
    h.addColorStop(0, 'rgba(255,255,255,0.35)');
    h.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = h;
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(32, 32, 11, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(10,11,15,0.6)';
    g.lineWidth = 3;
    g.stroke();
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
    g.font = `${text.length > 2 ? 44 : 64}px "Segoe UI Symbol", "Noto Sans Symbols", "DejaVu Sans", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 64, 68);
    const t = new THREE.CanvasTexture(c);
    this.textCache.set(key, t);
    return t;
  }

  private wideText(text: string, color: string): THREE.Texture {
    const key = 'w' + text + color;
    const hit = this.textCache.get(key);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = color;
    g.font = '500 54px "Unbounded", "Space Grotesk", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 66, 500);
    const t = new THREE.CanvasTexture(c);
    this.textCache.set(key, t);
    return t;
  }
}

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
