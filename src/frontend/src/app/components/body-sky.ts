import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import * as THREE from 'three';
import { FigureSpec, WOMAN, figureFor } from '../core/figures';
import { I18n, TPipe } from '../core/i18n';
import { DEvent, Moment, Relation } from '../core/models';
import { discRadius, iconTexture, starTexture } from '../core/sky-icons';
import { ink } from '../core/theme';
import { Store } from '../core/store';
import { VALENCE_COLORS } from '../core/visuals';
import { AspectsLayer } from './sky/aspects';
import { AtmosphereLayer } from './sky/atmosphere';
import { ResonanceLayer } from './sky/resonance';
import { TrailsLayer } from './sky/trails';
import { ZodiacLayer } from './sky/zodiac';
import { anchorsOn } from './sky/anchors';
import { nebula, universe } from './sky/backdrop';
import { ClockLayer } from './sky/clock';
import { ConstellationsLayer } from './sky/constellations';
import { EclipticLayer } from './sky/ecliptic';
import { EquatorLayer } from './sky/equator';
import { CENTER, D, ORIGIN, RANK, RING, SR, SkyFrame, compact } from './sky/geometry';
import { globe } from './sky/globe';
import { HorizonLayer } from './sky/horizon';
import { HdCentresLayer, HdRingLayer } from './sky/human-design';
import { OVERLAYS, Pick, SkyBody, SkyContext, SkyLayer, SkyOverlay, SkyPick } from './sky/layer';
import { LightLayer } from './sky/light';
import { MagneticLayer } from './sky/magnetic';
import { RelationsLayer } from './sky/relations';
import { RibbonsLayer } from './sky/ribbons';
import { SolarLayer } from './sky/solar';
import { StarsLayer } from './sky/stars';
import { VisitorLayer } from './sky/visitor';
import { WeatherLayer } from './sky/weather';

export type { SkyPick } from './sky/layer';

const OVERLAY_KEY = 'dendera.sky.overlays.v3';

/** Moves `at` toward `to` along the circle around `centre`: direction and distance each ease, no cutting across. */
function arc(at: THREE.Vector3, to: THREE.Vector3, centre: THREE.Vector3, k: number): void {
  const a = at.clone().sub(centre);
  const b = to.clone().sub(centre);
  const r = THREE.MathUtils.lerp(a.length(), b.length(), k);
  at.copy(a.normalize().lerp(b.clone().normalize(), k).setLength(r || b.length())).add(centre);
}
/** Camera distances between which the sky turns into the solar system. */
const MORPH_FROM = 4.9;
const MORPH_TO = 7.2;
/** Farther than this the bodies keep their size in the scene and shrink with it; nearer, their size on screen. */
const LOCK = 21;
const FARTHEST = 26;
/** Around a body other than the Earth, nearer than this it grows as one comes close. */
const GROW = 7.5;
/** …up to this much, then it keeps its size on screen: coming closer only opens the space around it. */
const GROW_MAX = 1.45;
/** Where the camera stands when the Earth takes the centre: just outside the personal sky. */
const AT_EARTH = 8.2;
/** The Earth under the person's feet, in the sky. */
const GLOBE = 1.6;
/** How high over it the person floats, and where the sky's view looks so both are seen. */
const FLOAT = 0.6;
const AIM = new THREE.Vector3(0, 0.65, 0);
const SKY_DIST = 4.7;
/** Closer than this the view is on the body (the opening view is 4.2). */
const CLOSE_UP = 3.3;
const IDLE_MS = 7000;
/** The opening view: the whole solar system. */
const SOLAR = { pitch: 0.8, dist: 20 };

/** The depth of a disc without its picture: the picture keeps its soft edge, and what passes in front of it is still drawn over it. */
function depthOf(map: THREE.Texture): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, colorWrite: false, depthWrite: true, depthFunc: THREE.AlwaysDepth, alphaTest: 0.5, sizeAttenuation: false }));
  s.renderOrder = 2;
  return s;
}


/**
 * The person inside the real sky, drawn as flat iconography in an orientable space. The figure is a constellation
 * that always faces the camera: the body nodes are its stars, thin lines join them (and a few skeleton points) into
 * a human figure. Around it the celestial sphere: the Sun, the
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
  imports: [TPipe, MatButtonToggleModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <canvas #canvas (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="up($event)" (pointerleave)="hoverOut()" (wheel)="wheel($event)"
      [class.pointer]="!!hover()"></canvas>
    <div class="labels" [hidden]="!!mini()">
      @for (l of labels(); track l.id) {
        <span [style.--lf.px]="labelSize()" class="label" [class.hot]="l.id === hover()?.id" [style.left.px]="l.x" [style.top.px]="l.y" [style.color]="l.color">{{ l.text }}</span>
      }
      @if (hover(); as h) { <span class="tip" [style.left.px]="h.x" [style.top.px]="h.y">{{ h.name }}</span> }
    </div>
    @if (!phone() && !mini()) {
    <div class="sky-views">
      <mat-button-toggle-group hideSingleSelectionIndicator [value]="solarView() ? 'solar' : 'sky'" (change)="view($event.value)">
        <mat-button-toggle value="sky">{{ 'sky.view.sky' | t }}</mat-button-toggle>
        <mat-button-toggle value="solar">{{ 'sky.view.solar' | t }}</mat-button-toggle>
      </mat-button-toggle-group>
    </div>
    }
    @if (legends().length && !mini()) { <ul class="sky-legend">@for (l of legends(); track l) { <li>{{ l }}</li> }</ul> }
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
    .sky-views { position: absolute; left: 16px; bottom: 16px; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .sky-views mat-button-toggle-group { --mat-standard-button-toggle-height: 32px; background: var(--surface); font-size: 12px; }
    .sky-legend { position: absolute; left: 16px; bottom: 60px; margin: 0; padding: 0; list-style: none; display: grid; gap: 2px; font: 500 12px var(--font-ui); color: var(--muted); pointer-events: none; max-width: 70%; }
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
  /** Hidden: nothing is drawn. */
  readonly paused = input(false);
  /** Where the centre of the scene falls across the width (the rest lies behind the panels). */
  readonly focus = input(0.5);
  /** Small and silent: a turning solar system, or the body in a narrow column. */
  readonly mini = input<'solar' | 'body' | null>(null);
  private fx = 0.5;
  private size = { w: 0, h: 0 };
  /** An overlay asked for by a link (the observatory's "see it in the 3D"). */
  readonly show = input<string | null>(null);
  /** A phone: the buttons live in the page's sheet, and the screen's edges belong to the system's back gesture. */
  readonly phone = input(false);
  readonly nodePick = output<string>();
  /** True while the camera is close on the person: the page then offers the body's own controls. */
  readonly closeUp = output<boolean>();
  private near = false;
  /** Anything picked: nodes, planets, stars, Human Design centres. */
  readonly pick = output<SkyPick>();

  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  protected readonly labels = signal<{ id: string; text: string; x: number; y: number; color: string }[]>([]);
  protected readonly hover = signal<{ id: string; name: string; x: number; y: number } | null>(null);
  protected readonly noGl = signal(false);
  protected readonly labelSize = signal(11);
  readonly overlayDefs = OVERLAYS;
  /** What the person switched by hand; the rest is on. */
  private readonly choices = signal(this.loadChoices());
  readonly overlayList = computed<SkyOverlay[]>(() => OVERLAYS.filter((o) => o.key === this.show() || (this.choices()[o.key] ?? true)).map((o) => o.key));
  protected readonly legends = signal<string[]>([]);
  readonly solarView = signal(false);

  private renderer?: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.05, 3000);
  /** The flat person: it turns to face the camera. Holds the constellation, the nodes, the HD centres, the relations. */
  private figure = new THREE.Group();
  /** The painted figure: always shown, it fades as the person becomes the Earth. */
  /** Where the nodes stand until the profile tells which picture to show. */
  private spec = WOMAN;
  private shown: FigureSpec | null = null;
  private anchors = anchorsOn(this.spec);
  private outline = new THREE.Group();
  private readonly constellations = new ConstellationsLayer();
  private readonly solarRings = new SolarLayer();
  private readonly layersList: SkyLayer[] = [new HorizonLayer(), new EquatorLayer(), new EclipticLayer(), new StarsLayer(), this.constellations, new HdRingLayer(), new HdCentresLayer(),
    new RibbonsLayer(), new RelationsLayer(), new MagneticLayer(), new LightLayer(), new WeatherLayer(), new ClockLayer(), new AtmosphereLayer(), new TrailsLayer(), new AspectsLayer(), new ZodiacLayer(), new ResonanceLayer(), new VisitorLayer(), this.solarRings];
  private nodes = new THREE.Group();
  private bodies = new Map<string, SkyBody>();
  /** Where the Sun sits in the scene for the solar view (the Earth = the person at CENTER). */
  private solarOrigin = new THREE.Vector3(0, 1, -RING * RANK['earth']);
  private originGoal = this.solarOrigin.clone();
  /** Current fade of each overlay (0..1), eased toward on/off. */
  private fade = new Map<SkyOverlay, number>();
  private morph = 0;
  /** The body at the centre of the solar view; from the Earth one enters the personal sky. */
  private center = 'sun';
  private readonly solarAim = this.solarOrigin.clone();
  private grown = 1;
  private nodeSprites = new Map<string, THREE.Sprite>();
  private picks: Pick[] = [];
  private raf = 0;
  private observer?: ResizeObserver;
  /** Orbit camera around a target: yaw (0 = camera south of the person, looking north at the face), pitch, distance. */
  private orbit = { yaw: 0.5, pitch: SOLAR.pitch, dist: SOLAR.dist, target: CENTER.clone() };
  /** True when the target is a place on the figure: it then follows the figure, which stays still on screen. */
  private pinned = true;
  /** When the view was last touched. */
  private touched = performance.now();
  private goal = { yaw: 0.5, pitch: SOLAR.pitch, dist: SOLAR.dist, target: CENTER.clone() };
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private moved = false;
  private last = { x: 0, y: 0 };
  private frame = new SkyFrame();
  private time = 0;

  constructor() {
    effect(() => {
      const f = figureFor(this.store.profile()?.sex);
      untracked(() => this.switchFigure(f));
    });
    for (const o of OVERLAYS) this.fade.set(o.key, this.overlayList().includes(o.key) ? 1 : 0);
    afterNextRender(() => this.init());
    let before: 'solar' | 'body' | null = null;
    effect(() => {
      const mini = this.mini();
      untracked(() => {
        if (mini === 'solar') {
          this.pin(true);
          this.center = 'sun';
          this.goal = { yaw: this.goal.yaw, pitch: 0.36, dist: 13.4, target: CENTER.clone() };
        } else if (mini === 'body') this.view('sky');
        else if (before) this.view('solar');
        before = mini;
      });
    });
    effect(() => {
      const m = this.moment();
      const ev = this.selectedEvent();
      const node = this.selectedNode();
      this.relations();
      this.layers();
      this.overlayList();
      if (this.renderer) untracked(() => this.rebuild(m, ev, node));
    });
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.raf);
    this.observer?.disconnect();
    for (const l of this.layersList) l.dispose();
    this.renderer?.dispose();
  }

  // ---------- overlays ----------

  private loadChoices(): Partial<Record<SkyOverlay, boolean>> {
    try { return JSON.parse(localStorage.getItem(OVERLAY_KEY) ?? '{}') ?? {}; } catch { return {}; }
  }

  toggleOverlay(key: SkyOverlay): void {
    this.choices.update((c) => ({ ...c, [key]: !this.overlayList().includes(key) }));
    try { localStorage.setItem(OVERLAY_KEY, JSON.stringify(this.choices())); } catch { /* not kept */ }
  }

  /** Everything on, or everything off. */
  allOverlays(on: boolean): void {
    this.choices.set(Object.fromEntries(OVERLAYS.map((o) => [o.key, on])));
    try { localStorage.setItem(OVERLAY_KEY, JSON.stringify(this.choices())); } catch { /* not kept */ }
  }

  private context(): SkyContext {
    return {
      sky: this.frame, moment: this.moment(), event: this.selectedEvent(), node: this.selectedNode(), relations: this.relations(), store: this.store, i18n: this.i18n,
      spec: this.spec, anchors: this.anchors, bodies: this.bodies, nodeSprites: this.nodeSprites, earth: this.earth, solarOrigin: this.solarOrigin, camera: this.camera,
      time: this.time, morph: this.morph, fade: (k) => this.fade.get(k) ?? 0,
    };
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
    this.scene.background = new THREE.Color(ink('bg'));
    this.scene.add(nebula(), universe(), this.figure, ...this.layersList.filter((l) => !l.onFigure).map((l) => l.group));
    this.figure.position.set(0, 0, 0);
    this.earth.position.copy(CENTER);
    // Same order as the planets: they are sorted by distance, so the nearer one covers the other.
    this.earth.renderOrder = 2;
    this.earth.userData['id'] = 'earth';
    this.earth.add(depthOf(iconTexture('earth')));
    this.scene.add(this.earth, this.globe);
    this.drawFigure();
    this.figure.add(this.outline, this.nodes, ...this.layersList.filter((l) => l.onFigure).map((l) => l.group));
    fetch('sky/sky.json').then((r) => r.json()).then((d) => { this.constellations.data = d; this.constellations.build(this.context()); this.refade(this.constellations.group); }).catch(() => undefined);
    const star = starTexture();
    for (const [id, pos] of Object.entries(this.anchors)) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: star, color: ink('text'), transparent: true, opacity: 0.3, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
      s.renderOrder = 5;
      s.position.set(pos[0], pos[1], 0.03);
      s.scale.setScalar(0.04);
      this.nodes.add(s);
      this.nodeSprites.set(id, s);
    }
    this.solarRings.build(this.context());
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement!);
    this.resize();
    this.rebuild(this.moment(), this.selectedEvent(), this.selectedNode());
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let lastT = performance.now();
    let first = true;
    const loop = (now: number) => {
      // Away on another page: the scene waits, untouched.
      if (!canvas.isConnected || this.paused()) { lastT = now; this.raf = requestAnimationFrame(loop); return; }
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
    // Left alone for a while, the solar system turns slowly by itself.
    if (!snap && this.morph > 0.9 && !this.pointers.size && (this.mini() === 'solar' || performance.now() - this.touched > IDLE_MS)) this.goal.yaw += dt * 0.045;
    // Ease the camera toward its goal (smooth zoom and view changes).
    const k = snap ? 1 : 1 - Math.pow(0.0015, dt);
    this.orbit.yaw += (this.goal.yaw - this.orbit.yaw) * k;
    this.orbit.pitch += (this.goal.pitch - this.orbit.pitch) * k;
    this.orbit.dist += (this.goal.dist - this.orbit.dist) * k;
    this.orbit.target.lerp(this.goal.target, k);
    // One parameter drives the sky → solar system motion: how far the camera is.
    // Only around the Earth: any other body at the centre just comes closer.
    const want = this.center === 'earth' ? THREE.MathUtils.smoothstep(this.orbit.dist, MORPH_FROM, MORPH_TO) : 1;
    this.morph += (want - this.morph) * (snap ? 1 : 1 - Math.pow(0.00002, dt));
    if (Math.abs(want - this.morph) < 0.002) this.morph = want;
    const e = this.morph;
    const solar = e > 0.5;
    if (solar !== this.solarView()) this.solarView.set(solar);
    const near = this.orbit.dist < CLOSE_UP && e < 0.3;
    if (near !== this.near) {
      this.near = near;
      this.closeUp.emit(near);
    }
    this.fx += (this.focus() - this.fx) * k;
    if (this.size.w) this.camera.setViewOffset(this.size.w, this.size.h, this.size.w * (0.5 - this.fx), 0, this.size.w, this.size.h);
    const o = this.orbit;
    // The camera's orientation depends only on yaw and pitch. A target on the figure turns with it around CENTER, so
    // what is zoomed on stays put on screen while the sky turns behind.
    const facing = new THREE.Quaternion().setFromEuler(new THREE.Euler(-o.pitch, o.yaw, 0, 'YXZ'));
    const aim = this.pinned ? o.target.clone().sub(CENTER).applyQuaternion(facing).add(CENTER) : o.target.clone();
    const held = this.center === 'sun' ? this.solarOrigin : this.center === 'earth' ? CENTER : (this.bodies.get(this.center)?.sprite.position ?? this.solarOrigin);
    if (snap) this.solarAim.copy(held);
    else this.solarAim.lerp(held, k);
    const target = aim.lerp(this.solarAim, e);
    this.camera.position.set(
      target.x + Math.sin(o.yaw) * Math.cos(o.pitch) * o.dist,
      target.y + Math.sin(o.pitch) * o.dist,
      target.z + Math.cos(o.yaw) * Math.cos(o.pitch) * o.dist,
    );
    this.camera.lookAt(target);
    // The flat figure is a billboard turning around its middle: upright on screen, only the sky turns around it.
    this.figure.quaternion.copy(facing);
    const clear = 1 - THREE.MathUtils.smoothstep(e, 0.05, 0.4);
    // Overlays fade in and out; the sky's own overlays also give way to the solar system.
    const step = snap ? 1 : dt / 0.3;
    for (const ov of OVERLAYS) {
      const want = this.overlayList().includes(ov.key) ? 1 : 0;
      const cur = this.fade.get(ov.key)!;
      const next = cur + Math.max(-step, Math.min(step, want - cur));
      this.fade.set(ov.key, next);
      // Everything around the body (sky overlays, the HD mandala) is gone before the Earth shows among the planets.
      const f = next * (ov.sky || ov.key === 'hd' ? clear : ov.key === 'zodiac' ? THREE.MathUtils.smoothstep(e, 0.6, 1) : 1);
      if (ov.key === 'nodes') this.applyFade(this.nodes, f);
      for (const l of this.layersList) if (l.key === ov.key) this.applyFade(l.group, f);
    }
    this.applyFade(this.solarRings.group, e);
    const grow = this.center === 'earth' ? 1 : Math.min(GROW_MAX, Math.max(1, GROW / o.dist));
    this.grown += (grow - this.grown) * k;
    const lock = Math.min(1, LOCK / o.dist) * this.grown;
    // A new instant: every body travels to its new place, along the sphere in the sky and around the Sun in the system.
    const glide = snap ? 1 : 1 - Math.pow(0.015, dt);
    this.solarOrigin.lerp(this.originGoal, glide);
    this.solarRings.group.position.copy(this.solarOrigin);
    const tmp = new THREE.Vector3();
    for (const [, b] of this.bodies) {
      arc(b.skyAt, b.sky, CENTER, glide);
      arc(b.solarAt, b.solar, ORIGIN, glide);
      tmp.copy(b.solarAt).add(this.solarOrigin);
      b.sprite.position.lerpVectors(b.skyAt, tmp, e);
      const m = b.sprite.material as THREE.SpriteMaterial;
      m.opacity = THREE.MathUtils.lerp(b.dim ? 0.4 : 1, 1, e);
      const hot = this.hover()?.id === b.sprite.userData['id'] ? 1.3 : 1;
      // In the solar system the Moon is a small companion of the Earth; in the sky it keeps its apparent size.
      const companion = b.sprite.userData['id'] === 'moon' ? 1 - 0.6 * e : 1;
      b.sprite.scale.setScalar(b.size * companion * (0.6 + 0.55 * e) * hot * lock);
    }
    // Far out the person becomes the Earth: the painted figure fades, the node stars converge into one point and the
    // Earth's icon takes their place.
    // The figure gathers and is gone (e ≈ 0.5) before the Earth fades in (0.5 → 0.85).
    const gather = THREE.MathUtils.smoothstep(e, 0.15, 0.5);
    const shrink = 1 - 0.985 * gather;
    this.figure.scale.setScalar(shrink);
    this.figure.position.copy(CENTER).sub(CENTER.clone().multiplyScalar(shrink).applyQuaternion(facing));
    this.figure.visible = gather < 0.99;
    this.applyFade(this.outline, 1 - THREE.MathUtils.smoothstep(gather, 0, 0.5));
    // The stars keep a readable size while they gather (the group's scale would make them vanish first).
    const keep = 1 / Math.max(0.3, shrink);
    // In the sky the person stands on it; going out it rises to where they were and takes its place among the planets.
    const globe = this.globe;
    const rise = THREE.MathUtils.smoothstep(e, 0.05, 0.75);
    this.earth.position.set(0, -FLOAT - GLOBE, 0).lerp(CENTER, rise);
    this.camera.updateMatrixWorld();
    const depth = Math.max(0.1, -this.earth.position.clone().applyMatrix4(this.camera.matrixWorldInverse).z);
    const small = 0.078 * (0.6 + 0.55 * e) * (this.hover()?.id === 'earth' ? 1.3 : 1) * lock;
    this.earth.scale.setScalar(THREE.MathUtils.lerp(GLOBE / (discRadius('earth') * depth), small, rise));
    // Among the planets an icon like them; coming down, a ball that belongs to the world and turns with the sky.
    const flat = THREE.MathUtils.smoothstep(rise, 0.82, 1);
    (this.earth.material as THREE.SpriteMaterial).opacity = flat;
    this.earth.children[0].visible = flat > 0.5;
    globe.visible = flat < 1;
    globe.material.uniforms['alpha'].value = 1 - flat;
    globe.position.copy(this.earth.position);
    globe.scale.setScalar(this.earth.scale.x * discRadius('earth') * depth);
    const c = this.context();
    for (const l of this.layersList) if (l.group.visible) l.frame?.(c);
    // Node stars: sized by their light; a lit one twinkles softly (size and brightness, each at its own phase).
    const nodesFade = Math.max(0, (this.nodes.userData['f'] as number | undefined) ?? 1);
    for (const [, s] of this.nodeSprites) {
      const lit = (s.userData['light'] as number | undefined) ?? 0;
      const hot = s.userData['hot'] ? 1.7 : 1;
      const phase = this.time * 2.1 + s.position.y * 9 + s.position.x * 13;
      const tw = Math.sin(phase) * 0.6 + Math.sin(phase * 1.7 + 1.3) * 0.4;
      s.scale.setScalar((0.025 + lit * 0.028 + tw * 0.004 * lit) * hot * keep);
      const mat = s.material as THREE.SpriteMaterial;
      if (mat.userData['base'] !== undefined) mat.opacity = Math.min(1, mat.userData['base'] * (1 + 0.22 * lit * tw)) * nodesFade * (1 - gather);
    }
    // The sky's colour follows the Sun by day, deep space in the solar view.
    const bg = (this.scene.background as THREE.Color);
    bg.copy(new THREE.Color(ink('bg')).lerp(new THREE.Color(ink('sky-day')), (this.dayLight ?? 0) * 0.75 * (1 - e)));
    const ls = Math.round(Math.max(10, Math.min(18, 11 * (4.2 / Math.max(0.5, o.dist)) ** 0.6)));
    if (ls !== this.labelSize()) this.labelSize.set(ls);
  }

  private dayLight = 0;
  private readonly globe = globe();
  private earth = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture('earth'), transparent: true, opacity: 0, depthWrite: false, depthFunc: THREE.AlwaysDepth, sizeAttenuation: false }));

  private resize(): void {
    const el = this.canvas().nativeElement.parentElement!;
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (!w || !h) return; // the page is not on screen
    this.size = { w, h };
    this.renderer?.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    // On a narrow screen the camera backs off a little so the solar system fits.
    this.camera.fov = this.camera.aspect < 0.8 ? 52 : 42;
    this.camera.updateProjectionMatrix();
    // Resizing clears the canvas: draw again at once, so it never blinks.
    this.renderer?.render(this.scene, this.camera);
  }

  // ---------- sky geometry ----------

  // ---------- interaction ----------

  protected down(e: PointerEvent): void {
    if (this.phone() && e.pointerType === 'touch' && (e.clientX < 16 || e.clientX > innerWidth - 16)) return;
    this.touched = performance.now();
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
    this.touched = performance.now();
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
    this.touched = performance.now();
    const wasPinch = this.pointers.size > 1;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = 0;
    if (this.moved || wasPinch || e.type === 'pointercancel') return;
    const hits = this.pickAt(e);
    if (!hits.length) return;
    if (hits.length > 1 && this.morph < 0.5) {
      // Several things under the pointer: the nearest one opens, and the camera flies closer so they separate.
      const c = new THREE.Vector3();
      for (const h of hits) c.add(h.obj.getWorldPosition(new THREE.Vector3()));
      c.divideScalar(hits.length);
      // A cluster on the body is kept in the figure's own frame; one in the sky stays in the world.
      this.pin(hits.some((x) => x.kind === 'node'));
      if (this.pinned) c.sub(CENTER).applyQuaternion(this.figure.quaternion.clone().invert()).add(CENTER);
      this.goal.target.copy(c);
      this.goal.dist = Math.max(0.8, this.goal.dist * 0.45);
    }
    const h = hits[0];
    if (this.morph > 0.5 && h.kind === 'planet' && (h.id === 'earth' || this.bodies.has(h.id))) this.centerOn(h.id);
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
    this.touched = performance.now();
    this.zoom(Math.exp(e.deltaY * 0.0012));
  }

  private zoom(f: number): void {
    this.goal.dist = Math.max(this.center === 'earth' ? 0.8 : 1.5, Math.min(FARTHEST, this.goal.dist * f));
    // Zooming out always comes back around the person (the solar view then centres on the Sun by itself).
    if (this.goal.dist > 2.5) this.goal.target.lerp(AIM, 0.5);
  }

  /** Switches the frame of the camera's target, converting the current one so nothing jumps. */
  private pin(on: boolean): void {
    if (on === this.pinned) return;
    const q = this.figure.quaternion.clone();
    if (on) q.invert();
    for (const t of [this.orbit.target, this.goal.target]) t.sub(CENTER).applyQuaternion(q).add(CENTER);
    this.pinned = on;
  }

  /** Puts a body at the centre of the solar view. */
  private centerOn(id: string): void {
    this.center = id;
    this.pin(true);
    this.goal.target.copy(AIM);
    // Arriving at the Earth from close by must not fall into the sky by itself.
    if (id === 'earth') this.orbit.dist = this.goal.dist = Math.max(this.goal.dist, AT_EARTH);
  }

  /** Sky or solar system: the same scene, the camera backs off and every body glides to its other place. */
  view(v: 'sky' | 'solar'): void {
    this.touched = performance.now();
    this.pin(true);
    this.center = v === 'solar' ? 'sun' : 'earth';
    if (v === 'solar') this.goal = { yaw: this.goal.yaw, pitch: SOLAR.pitch, dist: SOLAR.dist, target: CENTER.clone() };
    else this.goal = { yaw: 0, pitch: 0.16, dist: SKY_DIST, target: AIM.clone() };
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
    if (m?.angles) Object.assign(this.frame, { lst: m.angles.lst, lat: m.angles.latitude, eps: m.angles.obliquity });
    this.picks = [];
    if (m) {
      this.drawBodies(m, ev);
      const sun = m.sky.find((b) => b.id === 'sun');
      const hs = sun ? this.frame.eclToHor(sun.longitude) : { az: 0, alt: -30 };
      this.dayLight = THREE.MathUtils.clamp((hs.alt + 8) / 30, 0, 1);
    }
    this.drawLights(m, ev, node);
    const c = this.context();
    for (const l of this.layersList) if (l !== this.solarRings) l.build(c);
    this.picks.push({ kind: 'planet', id: 'earth', name: this.i18n.t('planet.earth'), obj: this.earth });
    for (const [id, s] of this.nodeSprites) if (s.visible) this.picks.push({ kind: 'node', id, name: this.store.nodeName(id), obj: s });
    for (const l of this.layersList) this.picks.push(...(l.picks?.() ?? []));
    for (const l of this.layersList) this.refade(l.group);
    this.refade(this.nodes);
    this.legends.set(this.layersList.filter((l) => l.key && this.overlayList().includes(l.key)).flatMap((l) => l.legend?.(c) ?? []));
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
    const earthAt = earth ? compact('earth', earth.x, earth.y, earth.z) : new THREE.Vector3(0, 0, RING * RANK['earth']);
    const first = !this.bodies.size;
    this.originGoal.copy(CENTER).sub(earthAt);
    if (first) this.solarOrigin.copy(this.originGoal);
    const seen = new Set<string>();
    for (const b of m.sky) {
      if (b.id === 'north-node') continue;
      seen.add(b.id);
      const h = this.frame.eclToHor(b.longitude, b.latitude ?? 0);
      const sky = this.frame.dir(h.az, h.alt, SR * 0.96);
      let solar: THREE.Vector3;
      if (b.id === 'sun') solar = new THREE.Vector3();
      else if (b.id === 'moon') {
        const l = b.longitude * D;
        solar = CENTER.clone().add(new THREE.Vector3(Math.cos(l) * 0.42, 0.05, -Math.sin(l) * 0.42)).sub(this.originGoal);
      } else {
        const p = helio.get(b.id);
        solar = p ? compact(b.id, p.x, p.y, p.z) : sky.clone().sub(this.originGoal);
      }
      const size = b.id === 'sun' ? 0.105 : b.id === 'moon' ? 0.053 : b.id === 'jupiter' || b.id === 'saturn' ? 0.087 : 0.07;
      let body = this.bodies.get(b.id);
      const tex = iconTexture(b.id, phase);
      if (!body) {
        // Drawn before the ribbons and writing depth: an influence passing in front of a planet is drawn over it.
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthFunc: THREE.AlwaysDepth, sizeAttenuation: false }));
        sprite.renderOrder = 2;
        sprite.add(depthOf(tex));
        sprite.userData['id'] = b.id;
        this.scene.add(sprite);
        body = { sprite, sky, solar, skyAt: sky.clone(), solarAt: solar.clone(), below: false, size, dim: false };
        sprite.position.copy(sky);
        this.bodies.set(b.id, body);
      }
      (body.sprite.material as THREE.SpriteMaterial).map = tex;
      ((body.sprite.children[0] as THREE.Sprite).material as THREE.SpriteMaterial).map = tex;
      body.sky = sky;
      body.solar = solar;
      body.below = h.alt < 0;
      body.dim = body.below || (involved.size > 0 && !involved.has(b.id));
      const retro = b.retrograde ? ' ℞' : '';
      this.picks.push({ kind: 'planet', id: b.id, name: `${b.name}${retro}${body.below ? ' ↓' : ''} · ${b.position}`, obj: body.sprite });
    }
    for (const [id, body] of this.bodies) if (!seen.has(id)) { this.scene.remove(body.sprite); this.bodies.delete(id); }
  }

  private drawLights(m: Moment | null, ev: DEvent | null, node: string | null): void {
    const lights = new Map((m?.lights ?? []).map((l) => [l.node, l] as const));
    const evZones = new Set(ev?.zones ?? []);
    const layers = this.layers();
    for (const [id, s] of this.nodeSprites) {
      s.visible = !layers || layers.includes(this.store.node(id)?.layer ?? '');
      const l = lights.get(id);
      const focus = evZones.size > 0 ? evZones.has(id) : true;
      const color = evZones.has(id) && ev?.valence ? VALENCE_COLORS[ev.valence] : l ? VALENCE_COLORS[l.valence] : ink('text');
      const light = evZones.has(id) ? 1 : l && focus ? l.light : 0;
      const mat = s.material as THREE.SpriteMaterial;
      mat.color.set(color);
      mat.userData['base'] = id === node ? 1 : light > 0 ? 0.45 + 0.5 * light : 0.22;
      s.userData['light'] = id === node ? 1 : light;
    }
  }

  // ---------- influences ----------

  /** Names on screen: every visible node when a layer is chosen, otherwise the lit ones and the selection's. */
  private updateLabels(): void {
    const m = this.moment();
    const ev = this.selectedEvent();
    const node = this.selectedNode();
    const layers = this.layers();
    const wanted = new Set<string>();
    // No body names once the person has started turning into the Earth.
    if ((this.fade.get('nodes') ?? 0) > 0.5 && this.morph < 0.15) {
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
      out.push({ id, text: this.store.nodeName(id), x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, color: valence ? VALENCE_COLORS[valence] : ink('text') });
      if (out.length >= 40) break;
    }
    const prev = this.labels();
    if (prev.length !== out.length || prev.some((p, i) => p.id !== out[i].id || Math.abs(p.x - out[i].x) > 0.5 || Math.abs(p.y - out[i].y) > 0.5)) this.labels.set(out);
  }

  // ---------- primitives ----------

  /** The person: a flat picture (`core/figures.ts` says which and where it stands); the body nodes are points of light on it. */
  private drawFigure(): void {
    const f = this.shown;
    for (const old of [...this.outline.children]) {
      this.outline.remove(old);
      const mesh = old as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
    }
    if (!f) return;
    const material = new THREE.MeshBasicMaterial({ color: '#d9d4c8', transparent: true, opacity: 0, depthWrite: false });
    // The picture is solid: paper and ink are never see-through, only its outline is soft.
    material.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', 'diffuseColor.a = opacity * smoothstep(0.2, 0.6, diffuseColor.a / max(opacity, 0.001));');
    };
    // And it hides what is behind it: haloes and lights do not wash over it.
    const solid = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, opacity: 0, alphaTest: 0.5, depthWrite: true });
    const w = f.width / f.ppm;
    const h = f.height / f.ppm;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    plane.position.set(w / 2 - f.axis / f.ppm, f.ground / f.ppm - h / 2, 0);
    plane.renderOrder = 1;
    const mask = new THREE.Mesh(plane.geometry, solid);
    mask.position.copy(plane.position);
    mask.renderOrder = 1;
    this.outline.add(plane, mask);
    new THREE.TextureLoader().load(f.file, (tex) => {
      if (this.shown !== f) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      material.map = tex;
      for (const m of [material, solid]) {
        m.map = tex;
        m.userData['base'] = 1;
        m.opacity = 1;
        m.needsUpdate = true;
      }
      this.refade(this.outline);
    });
  }

  /** Another profile, or its sex was set: the picture changes and the nodes move onto it. */
  private switchFigure(f: FigureSpec | null): void {
    if (f === this.shown) return;
    this.shown = f;
    this.spec = f ?? WOMAN;
    this.anchors = anchorsOn(this.spec);
    if (!this.renderer) return;
    this.drawFigure();
    for (const [id, s] of this.nodeSprites) s.position.set(this.anchors[id][0], this.anchors[id][1], 0.03);
    this.rebuild(this.moment(), this.selectedEvent(), this.selectedNode());
  }

}
