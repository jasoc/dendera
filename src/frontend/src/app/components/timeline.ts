import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatMenuModule } from '@angular/material/menu';
import { I18n, TPipe } from '../core/i18n';
import { Icon } from './icon';
import { DEvent, JournalDaySummary, Timeline } from '../core/models';
import { toneColor } from '../core/journal-model';
import { fontOf, ink, inkA } from '../core/theme';
import { Store } from '../core/store';
import { glyphUrl } from '../core/glyphs';
import { drawSvg } from '../core/icon-paint';
import { drawMoon, drawPlanet } from '../core/sky-icons';
import { PLANET_COLORS, VALENCE_COLORS, glyph, schoolColor, visualOf } from '../core/visuals';

interface Hit { x: number; y: number; w: number; h: number; event: DEvent }
interface LaneHit { y: number; h: number; key: string; more: boolean }

/** Which rows the person closed or showed in full. The order is fixed, never saved. */
const STORE = 'dendera.timeline.rows.v2';
/** The glyph of each lane that is not a school or a curve. */
const LANE_GLYPHS: Record<string, string> = {
  ephemeris: 'influence:ephemeris', slow: 'kind:sky-aspect', retro: 'kind:retrograde', moon: 'kind:lunar-phase', earth: 'influence:open-meteo', calendar: 'influence:tcm-calendar', journal: 'kind:illness-day',
};

/** Facts sorted into lanes a person can read: what moves slowly in the sky, the Moon and the light, the air, the calendars. */
const FACT_LANES: { key: string; rules: string[] }[] = [
  { key: 'retro', rules: ['retrograde', 'retrograde-crowd', 'station'] },
  { key: 'slow', rules: ['stations-cluster', 'eclipse', 'transit', 'sky-aspect', 'ingress', 'fixed-star'] },
  { key: 'moon', rules: ['full-moon', 'new-moon', 'perigee', 'dawn-dusk'] },
  { key: 'earth', rules: ['geomagnetic-storm', 'pressure-swing', 'temperature-swing', 'humid-air', 'heat', 'cold', 'air-episode', 'schumann-high', 'fast-solar-wind', 'solar-flare'] },
  { key: 'calendar', rules: ['solar-term', 'hd-gate', 'profection-year', 'dasha-period', 'septennial', 'jing-cycle'] },
];

/** Curves shown by default (the others are in the observatory). */
/** Every curve: first what moves a day (the Moon, the field, the Earth's note, the air), then the rest, closed until opened. */
const CURVES = [
  'lunar-phase', 'geomagnetic', 'schumann', 'solar-wind', 'pressure-change', 'humidity', 'temperature',
  'xray-flare', 'imf-bz', 'photoperiod', 'lunar-distance', 'retrograde-count', 'pressure', 'temperature-swing', 'wind', 'air-quality', 'pollen', 'uv',
];
const OPEN_CURVES = 7;
const CLOSED_CURVES = new Set(CURVES.slice(OPEN_CURVES).map((k) => `curve:${k}`));

/**
 * The order of the chip rows, from the shortest to the tallest when shown in full: what counts is how many lines the
 * overlapping events need, not how many events there are (measured on a year, 1990 and 2025–2027).
 * Fixed on purpose: counting the loaded events would move the rows while panning. An unknown row goes before the heavy ones.
 */
const CHIP_ORDER = [
  'fact:moon', 'school:chronobiology', 'school:biometeorology', 'school:human-design', // 2–3 lines
  'fact:earth', 'school:tcm', 'fact:retro', 'fact:calendar', // 4–13
];
/** 50 lines or more (about 50, 55 and 150): last, and closed until the person opens them. */
const HEAVY_ROWS = ['school:tantric-yoga', 'fact:slow', 'school:traditional-astrology'];

const ROW = 30;
const ROWS_COLLAPSED = 3;
const FAST_BODIES = new Set(['sun', 'mercury', 'venus', 'mars']);

/**
 * The timeline: everything over time, from hours to decades.
 *
 * Reading it: first the rows with their own drawing (the sky as a graphical ephemeris, the lunar cycle, a few raw
 * curves, the journal); then the rows of chips (facts and each school's readings), from the least crowded to the most,
 * the most crowded closed by default. The order is fixed; a click on a row's name closes or opens it. Each chip row
 * shows its three most telling lines and +N shows them all. Moving the mouse magnifies time around the pointer like the macOS dock, so crowded events spread apart
 * and their labels appear. The wheel scrolls through the lanes, alt or ctrl/⌘ + wheel (or pinch) zooms time, alt + shift + wheel zooms the ephemeris vertically, shift + wheel or a
 * drag pans; click an event to open it, click empty space to move the instant.
 */
@Component({
  selector: 'app-timeline',
  imports: [TPipe, Icon, MatButtonModule, MatButtonToggleModule, MatMenuModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tl-toolbar" [class.sheet]="phone()" [hidden]="phone() && !tools()">
      <span class="d-label">{{ 'timeline.title' | t }}</span>
      <mat-button-toggle-group hideSingleSelectionIndicator [attr.aria-label]="'timeline.zoomLabel' | t">
        @for (z of zooms; track z.days) {
          <mat-button-toggle [checked]="zoomOn(z.days)" (change)="zoomTo(z.days)">{{ z.key | t }}</mat-button-toggle>
        }
      </mat-button-toggle-group>
      <mat-button-toggle-group hideSingleSelectionIndicator [value]="fold()" (change)="fold.set($event.value)" [attr.aria-label]="'timeline.fold' | t">
        @for (f of folds; track f) { <mat-button-toggle [value]="f">{{ f }}°</mat-button-toggle> }
      </mat-button-toggle-group>
      <span class="tl-nav">
        <button matIconButton (click)="pan(-0.5)" [attr.aria-label]="'timeline.back' | t"><app-icon name="chevron_left" [size]="18" /></button>
        <button matButton="tonal" (click)="goToday()">{{ 'timeline.today' | t }}</button>
        <button matIconButton (click)="pan(0.5)" [attr.aria-label]="'timeline.forward' | t"><app-icon name="chevron_right" [size]="18" /></button>
      </span>
      <button matIconButton (click)="reveal()" [attr.aria-label]="'timeline.reveal' | t" [title]="'timeline.reveal' | t"><app-icon name="my_location" [size]="18" /></button>
      <button matIconButton [matMenuTriggerFor]="more" [attr.aria-label]="'timeline.more' | t"><app-icon name="more_vert" [size]="18" /></button>
      <mat-menu #more="matMenu">
        <button mat-menu-item (click)="guide.set(!guide())">{{ 'timeline.guide' | t }}</button>
        <button mat-menu-item (click)="collapseAll(true)">{{ 'timeline.collapseAll' | t }}</button>
        <button mat-menu-item (click)="collapseAll(false)">{{ 'timeline.expandAll' | t }}</button>
        <button mat-menu-item (click)="resetLayout()">{{ 'timeline.reset' | t }}</button>
      </mat-menu>
      @if (background().length) {
        <button matIconButton [class.on]="listOpen()" [attr.aria-pressed]="listOpen()" [attr.aria-label]="'timeline.background' | t" [title]="'timeline.background' | t"
          (click)="listOpen.set(!listOpen())"><app-icon name="format_list_bulleted" [size]="18" /></button>
      }
      <span class="range">{{ rangeLabel() }}</span>
      @if (loadingYears().length) { <span class="loading">{{ 'common.loading' | t }}</span> }
      <ng-content />
    </div>
    @if (guide()) {
      <ul class="tl-guide">
        @for (g of guideItems(); track $index) { <li>{{ g }}</li> }
      </ul>
    }
    <div class="tl-body">
    <div class="tl-scroll" #scroll (scroll)="draw()">
      <canvas #canvas (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="cancel($event)" (pointerleave)="leave()" (wheel)="wheel($event)" (dblclick)="dbl($event)" (contextmenu)="$event.preventDefault()"></canvas>
      @if (tip(); as t) {
        <div class="tl-tip" [style.left.px]="t.x" [style.top.px]="t.y">
          <b>{{ t.title }}</b>
          @if (t.name) { <span class="name">{{ t.name }}</span> }
          <span>{{ t.sub }}</span>
          <span class="hint">{{ 'timeline.clickHint' | t }}</span>
        </div>
      }
    </div>
    <canvas #overlay class="tl-overlay" aria-hidden="true"></canvas>
    @if (centre(); as c) {
      <button type="button" class="tl-centre" [style.left.px]="c.x" (click)="setAt.emit(c.date)">
        <b>{{ c.label }}</b><span>{{ 'timeline.goDay' | t }}</span>
      </button>
    }
    @if (lost()) { <button type="button" class="tl-lost" (click)="reveal()">{{ 'timeline.reveal' | t }}</button> }
    @if (listOpen() && background().length) {
      <aside class="tl-background" (keydown.escape)="listOpen.set(false)">
        <span class="d-label">{{ 'timeline.background' | t }}</span>
        @for (e of background(); track e.id) {
          <button type="button" class="tl-chip" [class.on]="e.id === selectedId()" [style.--c]="colorOf(e)" (click)="pick.emit(e)">{{ e.title }}</button>
        }
      </aside>
    }
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 0; height: 100%; }
    .tl-nav { display: inline-flex; align-items: center; }
    mat-button-toggle-group { --mat-standard-button-toggle-height: 30px; font-size: 12px; }
    .tl-toolbar { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 6px 10px; border-bottom: 1px solid var(--line); }
    .tl-toolbar[hidden] { display: none; }
    .tl-toolbar.sheet { position: fixed; left: 0; right: 0; bottom: calc(56px + env(safe-area-inset-bottom)); z-index: 40; background: var(--surface-solid); padding: 18px 16px; border-radius: 20px 20px 0 0; }
    .range { font: 12px var(--font-mono); color: var(--muted); }
    .loading { font: 12px var(--font-mono); color: var(--warn); }
    .tl-body { flex: 1; min-height: 0; display: flex; position: relative; }
    .tl-body .tl-scroll { flex: 1; min-width: 0; }
    .tl-background { position: absolute; top: 8px; right: 8px; max-height: calc(100% - 16px); width: min(260px, 80%); z-index: 3; display: flex; flex-direction: column; gap: 6px; padding: 12px;
      background: var(--surface-solid); border: 1px solid var(--line-strong); border-radius: 18px; box-shadow: var(--shadow); overflow-y: auto; }
    .tl-background .tl-chip { white-space: normal; text-align: left; border-radius: 10px; }
    .tl-toolbar button.on { color: var(--accent); }
    .tl-chip { flex: 0 0 auto; font: 500 12px var(--font-ui); color: var(--text); background: color-mix(in srgb, var(--c) 14%, transparent); border: 1px solid color-mix(in srgb, var(--c) 40%, transparent); border-radius: 999px; padding: 3px 10px; cursor: pointer; white-space: nowrap; }
    .tl-chip:hover, .tl-chip.on { border-color: var(--c); }
    .tl-guide-btn { padding: 4px 11px; font-size: 12px; }
    .tl-guide-btn.on { color: var(--accent); border-color: var(--accent); }
    .tl-guide { flex: 0 0 auto; margin: 0; padding: 10px 18px 10px 32px; border-bottom: 1px solid var(--line); display: grid; gap: 4px; font-size: 13px; color: var(--muted); columns: 2; }
    .tl-scroll { position: relative; flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; }
    canvas { display: block; width: 100%; touch-action: pan-y; cursor: default; }
    .tl-overlay { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 1; }
    .tl-centre { position: absolute; top: 24px; transform: translateX(-50%); z-index: 2; display: flex; align-items: center; gap: 8px; min-height: 30px; padding: 0 12px; white-space: nowrap;
      background: var(--surface-solid); border: 1px solid var(--line-strong); border-radius: 999px; color: var(--text); cursor: pointer; font: 500 12px var(--font-ui); }
    .tl-centre span { color: var(--accent); }
    .tl-lost { position: absolute; left: 50%; bottom: 56px; transform: translateX(-50%); z-index: 2; min-height: 44px; padding: 0 18px; border: 0; border-radius: 999px;
      background: var(--accent); color: var(--bg); cursor: pointer; font: 600 13px var(--font-ui); white-space: nowrap; }
    .tl-tip { position: absolute; pointer-events: none; transform: translate(14px, 14px); background: var(--surface-solid); border: 1px solid var(--line-strong);
      border-radius: 12px; box-shadow: var(--shadow); padding: 9px 12px; display: grid; gap: 3px; font-size: 12.5px; max-width: 340px; z-index: 2; }
    .tl-tip b { font-weight: 600; font-size: 13.5px; }
    .tl-tip .name { color: var(--text); }
    .tl-tip span { color: var(--muted); }
    .tl-tip .hint { color: var(--accent); font-size: 11px; }
  `,
})
export class TimelineView implements OnDestroy {
  readonly data = input<Timeline | null>(null);
  readonly journal = input<JournalDaySummary[]>([]);
  /** The chosen instant; null = now. The view never follows it by itself. */
  readonly at = input<Date | null>(null);
  readonly phone = input(false);
  /** On a phone: the toolbar shows as a sheet. */
  readonly tools = input(false);
  /** The window asked for by a link. */
  readonly start = input<{ from: number; to: number } | null>(null);
  readonly selectedId = input<string | null>(null);
  readonly loadedYears = input<number[]>([]);
  readonly loadingYears = input<number[]>([]);
  readonly fetchYear = output<number>();
  readonly pick = output<DEvent>();
  readonly setAt = output<Date>();
  readonly windowChange = output<{ from: Date; to: Date }>();

  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly overlay = viewChild.required<ElementRef<HTMLCanvasElement>>('overlay');
  private readonly scroll = viewChild.required<ElementRef<HTMLElement>>('scroll');

  protected readonly folds = [360, 90, 30] as const;
  protected readonly fold = signal<360 | 90 | 30>(360);
  protected readonly zooms = [
    { days: 3, key: 'timeline.zoom.days' },
    { days: 30, key: 'timeline.zoom.month' },
    { days: 180, key: 'timeline.zoom.months' },
    { days: 730, key: 'timeline.zoom.years' },
    { days: 3650, key: 'timeline.zoom.decade' },
  ];
  protected readonly guide = signal(false);
  protected readonly listOpen = signal(false);
  protected readonly guideItems = computed(() => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => this.i18n.t(`timeline.guideItem.${i}`)));
  protected readonly tip = signal<{ x: number; y: number; title: string; name: string | null; sub: string } | null>(null);

  /** Events that cover most of the window: shown once as chips, not as endless bars. */
  protected readonly background = computed(() => {
    const d = this.data();
    const { from, to } = this.win();
    if (!d) return [];
    return d.events.filter((e) => e.family === 'fact' && isBackground(e, from, to)).slice(0, 24);
  });

  private view = { from: Date.now() - 30 * 86400000, to: Date.now() + 60 * 86400000 };
  /** The view as a signal, updated when it settles (chips, range label). */
  private readonly win = signal({ ...this.view });
  private fetchHits: { x: number; y: number; w: number; h: number; year: number }[] = [];
  private lensK = 3;
  private skyScale = 1;
  private hits: Hit[] = [];
  private laneHits: LaneHit[] = [];
  private expanded = new Set<string>(['fact:retro']);
  /** Rows the person closed (true) or opened (false); the others follow the default. */
  private closed = new Map<string, boolean>();
  private rowIds: string[] = [];
  /** The row header under the pointer when it was pressed. */
  private press: string | null = null;
  private brush: { x0: number; x1: number } | null = null;
  private drag: { x: number; from: number; to: number; moved: boolean } | null = null;
  private pinch = new Map<number, number>();
  private pinchStart: { dist: number; span: number; t: number } | null = null;
  private emitTimer = 0;
  private observer?: ResizeObserver;
  private left = 132;
  /** Fisheye: where the pointer is (0..1 of the plot) and how strong the magnification is now (animated). */
  private focus: number | null = null;
  private magnify = 0;
  private magnifyTarget = 0;
  private anim = 0;
  /** During a gesture the rows keep their heights; on settling the row under the pointer stays where it was. */
  private frozen: { id: string; h: number; rows: number }[] | null = null;
  private shape: { id: string; h: number; rows: number }[] = [];
  private lastPos = new Map<string, number>();
  private pointerY = 0;
  private clickTimer = 0;
  /** Curves at their place, for the values on the centre bar. */
  private marks: { kind: string; unit: string; color: string; y: (v: number, level: number) => number; samples: [number, number, number | null][] }[] = [];
  private skyBox: { y: number; h: number } | null = null;
  protected readonly centre = signal<{ x: number; label: string; date: Date } | null>(null);
  /** Nothing to see here: no loaded data, or the instant is out of view. */
  protected readonly lost = computed(() => {
    const w = this.win();
    const t = this.instant();
    if (t < w.from || t > w.to) return true;
    const years = this.loadedYears();
    for (let y = new Date(w.from).getFullYear(); y <= new Date(w.to).getFullYear(); y++) if (years.includes(y)) return false;
    return !this.loadingYears().length;
  });
  private hoverId: string | null = null;
  private skyBottom = 0;

  protected readonly rangeLabel = computed(() => {
    const w = this.win();
    return `${this.i18n.date(new Date(w.from))} – ${this.i18n.date(new Date(w.to))}`;
  });

  constructor() {
    afterNextRender(() => {
      const at = this.at();
      const s = this.start();
      if (s) this.view = { ...s };
      else if (at) this.view = { from: at.getTime() - 30 * 86400000, to: at.getTime() + 60 * 86400000 };
      this.observer = new ResizeObserver(() => this.draw());
      this.observer.observe(this.scroll().nativeElement);
      this.draw();
      this.emitWindow(0);
    });
    window.addEventListener('keyup', this.altUp);
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null');
      if (saved) {
        this.closed = new Map(Object.entries(saved.closed ?? {}));
        this.expanded = new Set(saved.expanded ?? ['fact:retro']);
      }
    } catch {
      /* no storage: defaults */
    }
    effect(() => {
      const s = this.start();
      if (!s || (Math.abs(s.from - this.view.from) < 60000 && Math.abs(s.to - this.view.to) < 60000)) return;
      this.view = { ...s };
      this.draw();
      this.emitWindow(0);
    });
    effect(() => {
      this.data();
      this.loadedYears();
      this.loadingYears();
      this.journal();
      this.at();
      this.selectedId();
      this.fold();
      this.draw();
    });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    window.removeEventListener('keyup', this.altUp);
    clearTimeout(this.emitTimer);
    clearTimeout(this.clickTimer);
    cancelAnimationFrame(this.anim);
    cancelAnimationFrame(this.raf);
  }

  protected zoomOn(days: number): boolean {
    const span = (this.view.to - this.view.from) / 86400000;
    return span > days * 0.6 && span < days * 1.6;
  }

  protected zoomTo(days: number): void {
    const center = (this.view.from + this.view.to) / 2;
    this.view = { from: center - days * 43200000, to: center + days * 43200000 };
    this.draw();
    this.emitWindow(0);
  }

  protected collapseAll(close: boolean): void {
    for (const id of this.rowIds) this.closed.set(id, close);
    if (!close) for (const id of this.rowIds) if (id.startsWith('fact:') || id.startsWith('school:')) this.expanded.add(id);
    this.saveLayout();
    this.draw();
  }

  protected resetLayout(): void {
    this.closed.clear();
    this.expanded = new Set(['fact:retro']);
    this.skyScale = 1;
    this.saveLayout();
    this.draw();
  }

  private saveLayout(): void {
    try {
      localStorage.setItem(STORE, JSON.stringify({ closed: Object.fromEntries(this.closed), expanded: [...this.expanded] }));
    } catch {
      /* ignore */
    }
  }

  private kindName(kind: string): string | undefined {
    return this.store.catalog()?.influences.flatMap((i) => i.kinds).find((k) => k.kind === kind)?.name;
  }

  private isClosed(id: string): boolean {
    return this.closed.get(id) ?? (HEAVY_ROWS.includes(id) || CLOSED_CURVES.has(id));
  }

  /** A click on a header: a closed row opens; on an open one +N shows every line, the rest closes it. */
  private clickHeader(key: string, x: number): void {
    const head = this.laneHits.find((l) => l.key === key);
    if (!this.isClosed(key) && head?.more && x > this.left - 32) {
      if (this.expanded.has(key)) this.expanded.delete(key);
      else this.expanded.add(key);
    } else this.closed.set(key, !this.isClosed(key));
    this.saveLayout();
    this.draw();
  }

  protected dbl(_: MouseEvent): void {
    clearTimeout(this.clickTimer);
    this.reveal();
  }

  private instant(): number {
    return this.at()?.getTime() ?? Date.now();
  }

  /** Back to something visible, at the same zoom: the selected event, else the instant, else the nearest loaded data. */
  protected reveal(): void {
    const id = this.selectedId();
    const e = id ? this.data()?.events.find((x) => x.id === id) : undefined;
    let t = this.instant();
    if (e) {
      const times = [...e.peaks, e.start].map((d) => new Date(d).getTime());
      t = times.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a));
    } else {
      const years = this.loadedYears();
      const y = new Date(t).getFullYear();
      if (years.length && !years.includes(y)) {
        const near = years.reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a));
        t = near < y ? new Date(near + 1, 0, 1).getTime() - 86400000 : new Date(near, 0, 2).getTime();
      }
    }
    const half = (this.view.to - this.view.from) / 2;
    this.view = { from: t - half, to: t + half };
    this.draw();
    this.emitWindow(0);
  }

  protected pan(k: number): void {
    const shift = (this.view.to - this.view.from) * k;
    this.view = { from: this.view.from + shift, to: this.view.to + shift };
    this.draw();
    this.emitWindow(0);
  }

  protected goToday(): void {
    const span = this.view.to - this.view.from;
    this.view = { from: Date.now() - span / 2, to: Date.now() + span / 2 };
    this.setAt.emit(new Date());
    this.draw();
    this.emitWindow(0);
  }

  private readonly altUp = (e: KeyboardEvent) => {
    if (e.key === 'Alt') this.setMagnify(0);
  };

  protected colorOf(e: DEvent): string {
    return visualOf(e.kind).color;
  }

  // ---------- interaction ----------

  protected down(e: PointerEvent): void {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    this.pinch.set(e.pointerId, e.clientX);
    if (this.pinch.size === 2) {
      const [a, b] = [...this.pinch.values()];
      this.freeze();
      const mid = (a + b) / 2 - this.canvas().nativeElement.getBoundingClientRect().left;
      this.pinchStart = { dist: Math.abs(a - b), span: this.view.to - this.view.from, t: this.timeAt(mid) };
      this.drag = null;
      this.brush = null;
      this.press = null;
      return;
    }
    const { x, y } = this.local(e);
    const head = this.laneHits.find((l) => x < this.left && y >= l.y && y <= l.y + l.h);
    if (head) {
      this.press = head.key;
      return;
    }
    // Mouse: left drag pans, right drag draws a span of time to zoom into. Touch: drag pans.
    if (e.pointerType === 'mouse' && e.button === 2 && x > this.left) {
      this.brush = { x0: x, x1: x };
      return;
    }
    this.drag = { x: e.clientX, from: this.view.from, to: this.view.to, moved: false };
  }

  protected move(e: PointerEvent): void {
    if (this.pinch.has(e.pointerId)) this.pinch.set(e.pointerId, e.clientX);
    if (this.pinchStart && this.pinch.size === 2) {
      const [a, b] = [...this.pinch.values()];
      const scale = this.pinchStart.dist / Math.max(20, Math.abs(a - b));
      // The time that was under the midpoint stays under it.
      const span = Math.min(30 * 365 * 86400000, Math.max(12 * 3600000, this.pinchStart.span * scale));
      const u = ((a + b) / 2 - this.canvas().nativeElement.getBoundingClientRect().left - this.left) / this.plotWidth();
      const from = this.pinchStart.t - span * u;
      this.view = { from, to: from + span };
      this.draw();
      return;
    }
    const { x, y } = this.local(e);
    this.pointerY = y;
    if (this.press) return;
    if (this.brush) {
      this.brush.x1 = Math.max(this.left, Math.min(this.left + this.plotWidth(), x));
      this.tip.set(null);
      this.draw();
      return;
    }
    if (this.drag) {
      const dx = e.clientX - this.drag.x;
      if (Math.abs(dx) > 4) {
        this.drag.moved = true;
        this.freeze();
        this.tip.set(null);
      }
      if (this.drag.moved) {
        const shift = (-dx / this.plotWidth()) * (this.drag.to - this.drag.from);
        this.view = { from: this.drag.from + shift, to: this.drag.to + shift };
        this.draw();
      }
      return;
    }
    this.hover(x, y);
  }

  protected up(e: PointerEvent): void {
    this.pinch.delete(e.pointerId);
    if (this.pinchStart) {
      if (this.pinch.size < 2) {
        this.pinchStart = null;
        // The finger still down goes on as a drag.
        const rest = [...this.pinch.values()][0];
        if (rest !== undefined) this.drag = { x: rest, from: this.view.from, to: this.view.to, moved: true };
        this.emitWindow(0);
      }
      return;
    }
    const { x, y } = this.local(e);
    const pressed = this.press;
    this.press = null;
    if (pressed) {
      if (this.laneHits.some((l) => l.key === pressed && y >= l.y && y <= l.y + l.h)) this.clickHeader(pressed, x);
      return;
    }
    const b = this.brush;
    this.brush = null;
    if (b && Math.abs(b.x1 - b.x0) > 6) {
      const t0 = this.timeAt(Math.min(b.x0, b.x1));
      const t1 = this.timeAt(Math.max(b.x0, b.x1));
      this.view = { from: t0, to: Math.max(t1, t0 + 6 * 3600000) };
      this.draw();
      this.emitWindow(0);
      return;
    }
    if (b) this.draw();
    const d = this.drag;
    this.drag = null;
    if (d?.moved) {
      this.emitWindow(0);
      return;
    }
    const fetch = this.fetchHits.find((f) => x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h);
    if (fetch) {
      this.fetchYear.emit(fetch.year);
      return;
    }
    const hit = this.hitAt(x, y);
    // A click on empty space does nothing: the day is chosen with the date picker in the top bar.
    if (hit) {
      clearTimeout(this.clickTimer);
      this.clickTimer = window.setTimeout(() => this.pick.emit(hit.event), 220);
    }
  }

  /** The browser took the gesture over (a vertical scroll): forget everything. */
  protected cancel(e: PointerEvent): void {
    this.pinch.delete(e.pointerId);
    this.pinchStart = null;
    this.drag = null;
    this.brush = null;
    this.press = null;
    this.draw();
    this.emitWindow(0);
  }

  private freeze(): void {
    this.frozen ??= this.shape;
  }

  /** The gesture is over: rows take their new heights and the one under the pointer stays in place. */
  private settle(): void {
    if (!this.frozen || this.drag || this.pinchStart) return;
    let under: string | null = null;
    let top = -1;
    for (const [id, y] of this.lastPos) if (y <= this.pointerY && y > top) [under, top] = [id, y];
    this.frozen = null;
    this.render();
    const now = under ? this.lastPos.get(under) : undefined;
    if (now !== undefined && now !== top) this.scroll().nativeElement.scrollTop += now - top;
  }

  protected leave(): void {
    this.tip.set(null);
    this.hoverId = null;
    this.setMagnify(0);
  }

  protected wheel(e: WheelEvent): void {
    // Plain wheel scrolls the lanes; ctrl/⌘ + wheel (and a trackpad pinch, which sends ctrl) zooms; shift + wheel pans.
    // Alt + Shift + wheel: vertical zoom of the ephemeris (taller lines, more room between planets).
    if (e.altKey && e.shiftKey) {
      e.preventDefault();
      const d = e.deltaY || e.deltaX;
      this.skyScale = Math.max(0.6, Math.min(5, this.skyScale * Math.exp(-d * 0.002)));
      this.draw();
      return;
    }
    const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !horizontal) return;
    e.preventDefault();
    if (!e.altKey && (e.shiftKey || horizontal)) {
      const delta = horizontal ? e.deltaX : e.deltaY || e.deltaX;
      const shift = (delta / this.plotWidth()) * (this.view.to - this.view.from);
      this.view = { from: this.view.from + shift, to: this.view.to + shift };
    } else {
      const { x, y } = this.local(e);
      this.pointerY = y;
      this.freeze();
      const t = this.timeAt(Math.max(this.left, x));
      const k = Math.exp(e.deltaY * 0.004);
      const span = Math.min(30 * 365 * 86400000, Math.max(12 * 3600000, (this.view.to - this.view.from) * k));
      const r = (t - this.view.from) / (this.view.to - this.view.from);
      this.view = { from: t - span * r, to: t + span * (1 - r) };
    }
    this.draw();
    this.emitWindow(350);
  }

  private setMagnify(target: number): void {
    this.magnifyTarget = target;
    if (this.anim) return;
    const step = () => {
      this.magnify += (this.magnifyTarget - this.magnify) * 0.22;
      if (Math.abs(this.magnifyTarget - this.magnify) < 0.01) this.magnify = this.magnifyTarget;
      this.draw();
      this.anim = this.magnify === this.magnifyTarget ? 0 : requestAnimationFrame(step);
    };
    this.anim = requestAnimationFrame(step);
  }

  private emitWindow(delay: number): void {
    clearTimeout(this.emitTimer);
    this.emitTimer = window.setTimeout(() => {
      this.settle();
      this.win.set({ ...this.view });
      this.windowChange.emit({ from: new Date(this.view.from), to: new Date(this.view.to) });
      // Zoomed in (about a year or less): load the years in view by themselves; wider, each year has its button.
      if (this.view.to - this.view.from > 400 * 86400000) return;
      const loaded = new Set([...this.loadedYears(), ...this.loadingYears()]);
      for (let y = new Date(this.view.from).getFullYear(); y <= new Date(this.view.to).getFullYear(); y++) if (!loaded.has(y)) this.fetchYear.emit(y);
    }, delay);
  }

  /** The nearest bar on the row under the pointer, so even a thin one is easy to catch. */
  private hitAt(x: number, y: number): Hit | undefined {
    let best: Hit | undefined;
    let dist = 10;
    for (const h of this.hits) {
      if (y < h.y || y > h.y + h.h) continue;
      const d = x < h.x ? h.x - x : x > h.x + h.w ? x - h.x - h.w : 0;
      if (d < dist) {
        dist = d;
        best = h;
      }
    }
    return best;
  }

  private hover(x: number, y: number): void {
    const hit = this.hitAt(x, y);
    const id = hit?.event.id ?? null;
    if (id !== this.hoverId) {
      this.hoverId = id;
      this.draw();
    }
    if (!hit) {
      this.tip.set(null);
      return;
    }
    const ev = hit.event;
    const sub = [
      `${this.i18n.date(ev.start)} → ${this.i18n.date(ev.end)}`,
      ev.passesLabel,
      ev.frequency?.label,
      ev.school ? this.store.schoolName(ev.school) : this.i18n.t('family.fact'),
    ].filter(Boolean).join(' · ');
    const w = this.scroll().nativeElement.clientWidth;
    this.tip.set({ x: Math.min(x, w - 360), y, title: ev.title, name: ev.family === 'reading' ? ev.name : null, sub });
  }

  private local(e: MouseEvent): { x: number; y: number } {
    const r = this.canvas().nativeElement.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private plotWidth(): number {
    return Math.max(50, this.canvas().nativeElement.clientWidth - this.left - 12);
  }

  /** Linear position 0..1 → fisheye (Sarkar–Brown) around the pointer. */
  private fish(u: number): number {
    const m = this.magnify * this.lensK;
    if (this.focus === null || m < 0.01) return u;
    const f = this.focus;
    if (u < f) {
      const d = (f - u) / Math.max(1e-6, f);
      return f - (((m + 1) * d) / (m * d + 1)) * f;
    }
    const d = (u - f) / Math.max(1e-6, 1 - f);
    return f + (((m + 1) * d) / (m * d + 1)) * (1 - f);
  }

  private unfish(v: number): number {
    const m = this.magnify * this.lensK;
    if (this.focus === null || m < 0.01) return v;
    const f = this.focus;
    if (v < f) {
      const g = (f - v) / Math.max(1e-6, f);
      return f - (g / (m + 1 - m * g)) * f;
    }
    const g = (v - f) / Math.max(1e-6, 1 - f);
    return f + (g / (m + 1 - m * g)) * (1 - f);
  }

  private X(t: number): number {
    return this.left + this.fish((t - this.view.from) / (this.view.to - this.view.from)) * this.plotWidth();
  }

  private timeAt(x: number): number {
    return this.view.from + this.unfish((x - this.left) / this.plotWidth()) * (this.view.to - this.view.from);
  }

  // ---------- drawing ----------

  private raf = 0;

  /** Drawing is coalesced to one frame: pointer, wheel and scroll events can ask as often as they like. */
  protected draw(): void {
    if (!this.raf) this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.render();
    });
  }

  /** Always the same function: many icons waiting for the same image ask for one repaint. */
  private readonly repaint = () => this.draw();

  /** One of Dendera's glyphs on the canvas; the first time it loads, the timeline repaints. */
  private glyphAt(g: CanvasRenderingContext2D, key: string, x: number, y: number, size: number): void {
    drawSvg(g, glyphUrl(key), x, y, size, this.repaint);
  }

  private render(): void {
    let el: HTMLCanvasElement;
    try {
      el = this.canvas().nativeElement;
    } catch {
      return;
    }
    const data = this.data();
    const width = this.scroll().nativeElement.clientWidth;
    if (!width) return; // its tab is not shown
    this.left = width < 600 ? 88 : 132;
    const span = this.view.to - this.view.from;
    const { from, to } = this.win();
    const events = (data?.events ?? []).filter((e) => !(e.family === 'fact' && isBackground(e, from, to)));

    // Facts into their lanes; the fast planets' transits only when zoomed in enough to read them.
    const factLanes = FACT_LANES.map((lane) => ({
      key: `fact:${lane.key}`,
      name: this.i18n.t(`timeline.lane.${lane.key}`),
      school: undefined as string | undefined,
      events: events.filter((e) => e.family === 'fact' && lane.rules.includes(e.rule)
        && !(e.rule === 'transit' && FAST_BODIES.has(e.subjects['transitBody']) && span > 120 * 86400000)),
    })).filter((l) => l.events.length);
    const bySchool = new Map<string, DEvent[]>();
    for (const r of events.filter((e) => e.family === 'reading')) bySchool.set(r.owner, [...(bySchool.get(r.owner) ?? []), r]);
    const schoolLanes = [...bySchool.entries()].map(([school, list]) => ({ key: `school:${school}`, name: this.store.schoolName(school), school: school as string | undefined, events: list }));
    const curves = CURVES.map((k) => (data?.tracks ?? []).filter((t) => t.kind === k)).filter((l) => l.length);

    // Layout: blocks in their fixed order, each with a header (close or open, show every line).
    const header = 22;
    const skyH = Math.round((width < 600 ? 380 : 560) * this.skyScale);
    const curveH = (k: string) => (k === 'lunar-phase' ? 84 : 56);
    const lanesAll = [...factLanes, ...schoolLanes].map((lane) => {
      const rows = this.pack(lane.events);
      const kept = this.frozen?.find((f) => f.id === lane.key);
      const show = this.frozen ? rows.slice(0, kept?.rows ?? 0) : this.expanded.has(lane.key) ? rows : rows.slice(0, ROWS_COLLAPSED);
      return { key: lane.key, name: lane.name, y: 0, rows: show, total: rows.length, school: lane.school };
    });
    const chipRank = (id: string) => {
      const heavy = HEAVY_ROWS.indexOf(id);
      if (heavy >= 0) return CHIP_ORDER.length + 1 + heavy;
      const i = CHIP_ORDER.indexOf(id);
      return i < 0 ? CHIP_ORDER.length : i;
    };
    // First the rows with their own drawing (ephemeris, lunar cycle, curves, journal), then the chips.
    const blocks: { id: string; name: string; color: string; extra: string; h: number }[] = [
      { id: 'ephemeris', name: this.i18n.t('timeline.lane.ephemeris'), color: ink('gold'), extra: '', h: skyH + 8 },
      ...curves.map((l) => ({ id: `curve:${l[0].kind}`, name: this.kindName(l[0].kind) ?? l[0].label, color: ink('muted'), extra: '', h: curveH(l[0].kind) - 8 })),
      { id: 'journal', name: this.i18n.t('timeline.lane.journal'), color: ink('muted'), extra: '', h: 22 },
      ...[...lanesAll].sort((a, b) => chipRank(a.key) - chipRank(b.key)).map((l) => ({
        id: l.key, name: l.name, color: l.school ? schoolColor(l.school) : ink('muted'),
        extra: !this.isClosed(l.key) && l.total > ROWS_COLLAPSED ? (this.expanded.has(l.key) ? '▴' : `+${l.total - ROWS_COLLAPSED}`) : '',
        h: l.rows.length * ROW + 8,
      })),
    ];
    // While a gesture lasts, the rows are those it began with, at the same heights.
    if (this.frozen) {
      const byId = new Map(blocks.map((b) => [b.id, b]));
      blocks.splice(0, blocks.length, ...this.frozen.map((f) => ({ ...(byId.get(f.id) ?? { name: '', color: ink('muted'), extra: '' }), id: f.id, h: f.h })));
    } else this.shape = blocks.map((b) => ({ id: b.id, h: b.h, rows: lanesAll.find((l) => l.key === b.id)?.rows.length ?? 0 }));
    this.rowIds = blocks.map((b) => b.id);
    const pos = new Map<string, number>();
    let y = 6;
    for (const b of blocks) {
      pos.set(b.id, y + header);
      y += header + (this.isClosed(b.id) ? 0 : b.h);
    }
    y = Math.max(y + 48, this.scroll().nativeElement.clientHeight);
    const sky = { y: pos.get('ephemeris')!, h: skyH };
    this.skyBottom = sky.y + sky.h;
    this.lastPos = pos;
    this.skyBox = this.isClosed('ephemeris') ? null : sky;
    this.marks = [];
    const layout = lanesAll.filter((l) => pos.has(l.key)).map((l) => ({ ...l, y: pos.get(l.key)! - header }));
    const journalY = pos.get('journal')!;

    const dpr = window.devicePixelRatio || 1;
    // Resizing a canvas reallocates it: only when the size really changes.
    const W = Math.round(width * dpr);
    const H = Math.round(y * dpr);
    if (el.width !== W || el.height !== H) {
      el.style.height = `${y}px`;
      el.width = W;
      el.height = H;
    }
    const g = el.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, y);
    this.hits = [];
    this.laneHits = [];
    const right = this.left + this.plotWidth();
    const muted = ink('muted');
    const faint = ink('faint');
    const text = ink('text');
    const gold = ink('gold');

    // Time axis and grid
    g.textBaseline = 'top';
    g.font = fontOf('mono', 11, 400);
    for (const tick of this.ticks()) {
      const x = Math.round(this.X(tick.t)) + 0.5;
      if (x < this.left || x > right) continue;
      g.strokeStyle = tick.major ? inkA('text', 0.12) : inkA('text', 0.045);
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, y - 40);
      g.stroke();
    }

    const label = (name: string, yy: number, color = muted, extra = '') => {
      g.font = fontOf('ui', 10, 600);
      g.fillStyle = color;
      g.textBaseline = 'middle';
      g.fillText(this.ellipsis(g, name.toUpperCase(), this.left - 42), 14, yy);
      if (extra) {
        g.fillStyle = faint;
        g.fillText(extra, this.left - 32, yy);
      }
    };

    // --- the sky as a graphical ephemeris
    if (!this.isClosed('ephemeris')) {
    const M = this.fold();
    const Y = (lon: number) => sky.y + sky.h - ((((lon % M) + M) % M) / M) * sky.h;
    g.strokeStyle = inkA('text', 0.08);
    g.strokeRect(this.left + 0.5, sky.y + 0.5, this.plotWidth(), sky.h);
    // The sign of the natal Sun, as a gold band across the whole time.
    const natalSun = data?.natal.find((n) => n.id === 'sun');
    if (natalSun) {
      const k = Math.floor((((natalSun.longitude % 360) + 360) % 360) / 30);
      const a0 = Y(k * 30 + 29.999 - (M < 360 ? 0 : 0));
      const a1 = Y(k * 30);
      if (M === 360) {
        g.fillStyle = inkA('gold', 0.09);
        g.fillRect(this.left, a0, this.plotWidth(), a1 - a0);
        g.strokeStyle = inkA('gold', 0.3);
        g.strokeRect(this.left + 0.5, a0 + 0.5, this.plotWidth() - 1, a1 - a0 - 1);
        g.font = fontOf('ui', 10, 600);
        g.fillStyle = gold;
        g.textBaseline = 'top';
        g.fillText(`☉ ${this.i18n.t('timeline.yourSign')}`, right - 90, a0 + 4);
      }
    }
    // Zodiac bands (360° scale): alternating stripes with the sign's name, so a line's height reads as "in Toro".
    if (M === 360) {
      for (let k = 0; k < 12; k++) {
        const yTop = Y(k * 30 + 29.999);
        const yBot = Y(k * 30);
        g.strokeStyle = inkA('text', 0.05);
        g.beginPath();
        g.moveTo(this.left, Math.round(yBot) + 0.5);
        g.lineTo(right, Math.round(yBot) + 0.5);
        g.stroke();
        g.font = fontOf('ui', 10.5, 500);
        g.fillStyle = natalSun && Math.floor(natalSun.longitude / 30) % 12 === k ? gold : faint;
        g.textBaseline = 'middle';
        g.fillText(this.i18n.t(`sign.${k}`), 14, (yTop + yBot) / 2);
      }
    } else {
      g.font = fontOf('mono', 10, 400);
      g.fillStyle = faint;
      g.textBaseline = 'middle';
      for (let deg = 0; deg < M; deg += M / 6) g.fillText(`${deg}°`, 14, Y(deg));
    }
    const natalTaken: number[] = [];
    for (const n of [...(data?.natal ?? [])].sort((a, b) => Y(a.longitude) - Y(b.longitude))) {
      const yy = Math.round(Y(n.longitude)) + 0.5;
      const crowded = natalTaken.some((t) => Math.abs(t - yy) < 13);
      g.strokeStyle = inkA('gold', 0.22);
      g.setLineDash([4, 5]);
      g.beginPath();
      g.moveTo(this.left, yy);
      g.lineTo(right, yy);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = inkA('gold', 0.75);
      g.font = fontOf('ui', 10.5, 500);
      g.textBaseline = 'bottom';
      if (!crowded) {
        g.fillText(`${n.name} ${this.i18n.t('timeline.natal')}`, this.left + 6, yy - 2);
        natalTaken.push(yy);
      }
    }
    // Planets named at the instant; the centre bar shows them where the view is, so copies near it fade.
    const anchor = this.instant();
    const cx = this.left + this.plotWidth() / 2;
    const fade = (x: number) => Math.min(1, Math.max(0, (Math.abs(x - cx) - 36) / 70));
    const names: { x: number; y: number; body: string }[] = [];
    const crossings: { x: number; y: number }[] = [];
    const natalFolded = (data?.natal ?? []).map((n) => ((n.longitude % M) + M) % M);
    const retroStretches: { body: string; pts: { x: number; y: number }[] }[] = [];
    for (const t of (data?.tracks ?? []).filter((t) => t.kind === 'placement')) {
      const body = t.tags['body'];
      if (body === 'north-node' || body === 'moon') continue;
      const color = PLANET_COLORS[body] ?? ink('white');
      const line = new Path2D();
      const halo = new Path2D();
      let prev: { x: number; y: number; v: number; raw: number } | null = null;
      let rStart: { x: number; pts: { x: number; y: number }[] } | null = null;
      const [i0, i1, stride] = visibleRange(t.samples, this.view.from, this.view.to, this.plotWidth());
      for (let i = i0; i <= i1; i += stride) {
        const [ms, , v] = t.samples[i];
        if (v === null || Number.isNaN(v)) continue;
        const x = this.X(ms);
        const yy = Y(v);
        const folded = ((v % M) + M) % M;
        const retro = !!prev && ((v - prev.raw + 540) % 360) - 180 < 0;
        if (prev && Math.abs(folded - prev.v) < M / 2) {
          line.moveTo(prev.x, prev.y);
          line.lineTo(x, yy);
          if (retro) {
            halo.moveTo(prev.x, prev.y);
            halo.lineTo(x, yy);
          }
        }
        if (retro && !rStart) rStart = { x, pts: [] };
        if (retro && rStart) rStart.pts.push({ x, y: yy });
        if (!retro && rStart) {
          retroStretches.push({ body, pts: rStart.pts });
          rStart = null;
        }
        if (prev) {
          for (const nl of natalFolded) {
            const d0 = ((prev.v - nl + M * 1.5) % M) - M / 2;
            const d1 = ((folded - nl + M * 1.5) % M) - M / 2;
            if (d0 !== 0 && Math.sign(d0) !== Math.sign(d1) && Math.abs(d0 - d1) < M / 4) crossings.push({ x: prev.x + ((x - prev.x) * d0) / (d0 - d1), y: Y(nl) });
          }
        }
        prev = { x, y: yy, v: folded, raw: v };
      }
      if (rStart) retroStretches.push({ body, pts: rStart.pts });
      // Retrograde: a soft halo of the planet's colour under the line. One stroke per path: cheap.
      g.strokeStyle = color;
      g.lineCap = 'round';
      g.globalAlpha = 0.22;
      g.lineWidth = 9;
      g.stroke(halo);
      g.globalAlpha = FAST_BODIES.has(body) ? 0.5 : 0.9;
      g.lineWidth = 1.4;
      g.stroke(line);
      g.lineCap = 'butt';
      g.globalAlpha = 1;
      g.lineWidth = 1;
      // The planet drawn at fixed moments (they stay put while panning), spaced by the zoom; bigger at the instant.
      const at = interp(t.samples, anchor);
      if (at !== null) {
        const ax = this.X(anchor);
        if (ax > this.left && ax < right && fade(ax) > 0) {
          names.push({ x: ax, y: Y(at), body });
          g.globalAlpha = fade(ax);
          this.planet(g, ax, Y(at), body, 11);
          g.globalAlpha = 1;
        }
      }
      for (const tm of this.iconTimes()) {
        const x = this.X(tm);
        if (x < this.left + 8 || x > right - 8 || Math.abs(x - this.X(anchor)) < 50) continue;
        const v = interp(t.samples, tm);
        g.globalAlpha = fade(x);
        if (v !== null && fade(x) > 0) this.planet(g, x, Y(v), body, 7);
        g.globalAlpha = 1;
      }
    }
    for (const r of retroStretches) {
      if (r.pts.length < 2 || r.pts[r.pts.length - 1].x - r.pts[0].x < 26) continue;
      const mid = r.pts[Math.floor(r.pts.length / 2)];
      if (mid.x < this.left || mid.x > right) continue;
      const c = PLANET_COLORS[r.body] ?? ink('white');
      const txt = `${this.i18n.t(`planet.${r.body}`)} ${this.i18n.t('timeline.retrograde')}`;
      g.font = fontOf('ui', 11.5, 600);
      const tw = g.measureText(txt).width;
      const lx = Math.min(right - tw - 8, Math.max(this.left + 4, mid.x - tw / 2));
      const ly = Math.max(sky.y + 4, mid.y - 26);
      g.fillStyle = inkA('surface-solid', 0.85);
      g.beginPath();
      g.roundRect(lx - 5, ly, tw + 10, 18, 5);
      g.fill();
      g.fillStyle = c;
      g.textBaseline = 'middle';
      g.fillText(txt, lx, ly + 9.5);
    }
    for (const c of crossings) {
      if (c.x < this.left || c.x > right) continue;
      g.strokeStyle = gold;
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(c.x, c.y, 6, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 1;
    }
    // One name per planet, beside it at the instant, pushed apart so they never overlap.
    names.sort((a, b) => a.y - b.y);
    let prevY = -1e9;
    for (const n of names) {
      const ly = Math.min(sky.y + sky.h - 8, Math.max(n.y, prevY + 17, sky.y + 8));
      prevY = ly;
      const name = this.i18n.t(`planet.${n.body}`);
      g.font = fontOf('ui', 11.5, 600);
      const tw = g.measureText(name).width;
      const lx = n.x + 22;
      if (Math.abs(ly - n.y) > 3) {
        g.strokeStyle = inkA('text', 0.3);
        g.beginPath();
        g.moveTo(n.x + 12, n.y);
        g.lineTo(lx - 3, ly);
        g.stroke();
      }
      g.fillStyle = inkA('surface-solid', 0.85);
      g.beginPath();
      g.roundRect(lx - 4, ly - 8.5, tw + 8, 17, 5);
      g.fill();
      g.fillStyle = PLANET_COLORS[n.body] ?? ink('white');
      g.textBaseline = 'middle';
      g.fillText(name, lx, ly + 0.5);
    }

    }

    // --- event lanes
    for (const lane of layout) {
      if (this.isClosed(lane.key)) continue;
      lane.rows.forEach((row, r) => {
        const yy = lane.y + header + r * ROW;
        for (const e of row) this.bar(g, e, yy, lane.school ? VALENCE_COLORS[e.valence ?? 'neutral'] : visualOf(e.kind).color, right);
      });
    }

    // --- curves
    curves.forEach((list, i) => {
      if (this.isClosed(`curve:${list[0].kind}`) || !pos.has(`curve:${list[0].kind}`)) return;
      const top = pos.get(`curve:${list[0].kind}`)! - 6;
      const h = curveH(list[0].kind) - 14;
      const cov = data?.coverage.find((c) => c.influence === list[0].source);
      if (cov && cov.status === 'none') {
        g.fillStyle = faint;
        g.font = fontOf('ui', 11, 500);
        g.fillText(this.i18n.t('coverage.none'), this.left + 8, top + 14);
        return;
      }
      const moon = list[0].kind === 'lunar-phase';
      for (const t of list) {
        const c = visualOf(t.kind).color;
        // The lunar phase is drawn as the lit fraction (new at the bottom, full on top), not as |cos|.
        const val = (sm: [number, number, number | null]) => (moon && sm[2] !== null ? (1 - Math.cos((sm[2] * Math.PI) / 180)) / 2 : sm[1]);
        this.marks.push({ kind: t.kind, unit: t.unit ?? '', color: c, samples: t.samples, y: (v, level) => top + 6 + h - val([0, level, v]) * h });
        const [c0, c1, cs] = visibleRange(t.samples, this.view.from, this.view.to, this.plotWidth());
        const pts: { x: number; y: number; sm: [number, number, number | null] }[] = [];
        for (let k = c0; k <= c1; k += cs) pts.push({ x: this.X(t.samples[k][0]), y: top + 6 + h - val(t.samples[k]) * h, sm: t.samples[k] });
        if (!pts.length) continue;
        const grad = g.createLinearGradient(0, top, 0, top + h + 6);
        grad.addColorStop(0, c + '55');
        grad.addColorStop(1, c + '05');
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(pts[0].x, top + 6 + h);
        for (const p of pts) g.lineTo(p.x, p.y);
        g.lineTo(pts[pts.length - 1].x, top + 6 + h);
        g.fill();
        g.strokeStyle = c;
        g.lineWidth = 1.6;
        g.beginPath();
        pts.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
        g.stroke();
        g.lineWidth = 1;
        if (moon) {
          // Moons riding the wave, lit as they are: they move with the view on purpose (the one animated thing).
          let last = -1e9;
          for (const p of pts) {
            if (p.x - last < 56 || p.x < this.left + 10 || p.x > right - 10 || p.sm[2] === null) continue;
            last = p.x;
            this.moon(g, p.x, Math.max(top + 9, p.y - 2), 8, p.sm[2]);
          }
        } else {
          // Value labels at the extremes of what is visible.
          const vals = pts.filter((p) => p.sm[2] !== null);
          if (vals.length) {
            const hi = vals.reduce((a, b) => (b.y < a.y ? b : a));
            g.fillStyle = muted;
            g.font = fontOf('mono', 10, 400);
            g.textBaseline = 'bottom';
            g.fillText(`${Math.round(hi.sm[2]! * 10) / 10}${t.unit ? ' ' + t.unit : ''}`, Math.min(right - 60, hi.x + 4), hi.y - 2);
          }
        }
      }
    });

    // --- journal
    for (const d of this.isClosed('journal') ? [] : this.journal()) {
      const t0 = new Date(d.date + 'T00:00:00').getTime();
      const x0 = this.X(t0);
      const x1 = this.X(t0 + 86400000);
      if (x1 < this.left || x0 > right) continue;
      g.fillStyle = toneColor(d.tone);
      g.beginPath();
      g.roundRect(Math.max(this.left, x0), journalY + 2, Math.max(3, x1 - x0 - 1), 14, 3);
      g.fill();
    }

    // Now and the chosen instant
    const nowX = this.X(Date.now());
    if (nowX > this.left && nowX < right) {
      // Today: a fixed solid line with its name.
      g.strokeStyle = gold;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(nowX, 0);
      g.lineTo(nowX, y - 8);
      g.stroke();
      g.lineWidth = 1;
      g.font = fontOf('ui', 10.5, 600);
      const lbl = this.i18n.t('timeline.today');
      const tw = g.measureText(lbl).width;
      g.fillStyle = gold;
      g.beginPath();
      g.roundRect(nowX - tw / 2 - 6, this.scroll().nativeElement.scrollTop + 4, tw + 12, 16, 8);
      g.fill();
      g.fillStyle = ink('surface-solid');
      g.textBaseline = 'middle';
      g.fillText(lbl, nowX - tw / 2, this.scroll().nativeElement.scrollTop + 12.5);
    }
    const atX = this.X(this.instant());
    if (atX > this.left && atX < right && Math.abs(atX - nowX) > 2) {
      // The chosen day (date picker), when it is not today: a dashed ivory line.
      g.strokeStyle = inkA('text', 0.7);
      g.setLineDash([4, 4]);
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(atX, 0);
      g.lineTo(atX, y - 8);
      g.stroke();
      g.setLineDash([]);
      g.lineWidth = 1;
    }

    // Block headers: ▾/▸ closes or opens, +N shows every line.
    for (const b of blocks) {
      const hy = pos.get(b.id)! - header;
      g.strokeStyle = inkA('text', 0.07);
      g.beginPath();
      g.moveTo(0, hy + 0.5);
      g.lineTo(width, hy + 0.5);
      g.stroke();
      g.font = fontOf('ui', 10, 600);
      g.textBaseline = 'middle';
      g.fillStyle = b.color;
      g.fillText(this.isClosed(b.id) ? '▸' : '▾', 4, hy + 12);
      const mark = b.id.startsWith('school:') ? b.id : b.id.startsWith('curve:') ? `kind:${b.id.slice(6)}` : LANE_GLYPHS[b.id.replace('fact:', '')];
      if (mark) this.glyphAt(g, mark, 14, hy + 2, 20);
      g.fillText(this.ellipsis(g, b.name.toUpperCase(), this.left - (b.extra ? 52 : 22) - (mark ? 22 : 0)), mark ? 38 : 16, hy + 12);
      g.fillStyle = faint;
      if (b.extra) g.fillText(b.extra, this.left - 28, hy + 12);
      this.laneHits.push({ y: hy, h: header, key: b.id, more: !!b.extra });
    }
    if (this.brush) {
      const a = Math.min(this.brush.x0, this.brush.x1);
      const w = Math.abs(this.brush.x1 - this.brush.x0);
      g.fillStyle = inkA('gold', 0.12);
      g.fillRect(a, 0, w, y);
      g.strokeStyle = gold;
      g.strokeRect(a + 0.5, 0.5, w, y - 1);
    }

    // Years not loaded yet: dimmed, with their fetch button.
    const st = this.scroll().nativeElement.scrollTop;
    const loaded = new Set(this.loadedYears());
    const busy = new Set(this.loadingYears());
    this.fetchHits = [];
    for (let yv = new Date(this.view.from).getFullYear(); yv <= new Date(this.view.to).getFullYear(); yv++) {
      if (loaded.has(yv)) continue;
      const a = Math.max(this.left, this.X(new Date(yv, 0, 1).getTime()));
      const b = Math.min(right, this.X(new Date(yv + 1, 0, 1).getTime()));
      if (b - a < 2) continue;
      g.fillStyle = inkA('surface-solid', 0.6);
      g.fillRect(a, 0, b - a, y);
      if (b - a < 46) continue;
      const txt = busy.has(yv) ? this.i18n.t('common.loading') : this.i18n.t('timeline.fetchYear', { year: String(yv) });
      g.font = fontOf('ui', 12, 600);
      const w = Math.min(b - a - 8, g.measureText(txt).width + 22);
      const px = (a + b) / 2 - w / 2;
      const py = st + 10;
      g.fillStyle = busy.has(yv) ? inkA('gold', 0.12) : inkA('gold', 0.2);
      g.strokeStyle = gold;
      g.beginPath();
      g.roundRect(px, py, w, 26, 13);
      g.fill();
      g.stroke();
      g.fillStyle = gold;
      g.textBaseline = 'middle';
      g.fillText(this.ellipsis(g, txt, w - 14) || String(yv), px + 11, py + 13.5);
      if (!busy.has(yv)) this.fetchHits.push({ x: px, y: py, w, h: 26, year: yv });
    }

    // The time axis, sticky at the bottom of the visible area: majors (months, years) and minor ticks.
    const ab = st + this.scroll().nativeElement.clientHeight - 40;
    g.fillStyle = ink('surface-solid');
    g.fillRect(0, ab, width, 40);
    g.strokeStyle = inkA('text', 0.14);
    g.beginPath();
    g.moveTo(0, ab + 0.5);
    g.lineTo(width, ab + 0.5);
    g.stroke();
    g.textBaseline = 'top';
    g.font = fontOf('ui', 12, 600);
    g.fillStyle = gold;
    g.fillText(this.context(), 14, ab + 14);
    for (const tick of this.ticks()) {
      const x = Math.round(this.X(tick.t)) + 0.5;
      if (x < this.left || x > right) continue;
      g.strokeStyle = tick.major ? inkA('text', 0.4) : inkA('text', 0.18);
      g.beginPath();
      g.moveTo(x, ab);
      g.lineTo(x, ab + (tick.major ? 14 : 6));
      g.stroke();
      if (tick.major) {
        g.font = fontOf('ui', 12, 600);
        g.fillStyle = text;
        g.fillText(tick.label, x + 5, ab + 22);
      } else {
        g.font = fontOf('mono', 11, 400);
        g.fillStyle = muted;
        g.fillText(tick.label, x + 4, ab + 7);
      }
    }
    if (atX > this.left && atX < right) {
      g.fillStyle = gold;
      g.beginPath();
      g.arc(atX, ab, 4, 0, Math.PI * 2);
      g.fill();
    }
    this.drawCentre(data);
  }

  /** The bar at the centre of the plot: every planet where it is at that time, on its line, following the scroll. */
  private drawCentre(data: Timeline | null): void {
    const el = this.overlay().nativeElement;
    const box = this.scroll().nativeElement;
    const [w, h] = [box.clientWidth, box.clientHeight];
    const dpr = window.devicePixelRatio || 1;
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
    }
    const g = el.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const x = this.left + this.plotWidth() / 2;
    const t = this.timeAt(x);
    const day = new Date(t);
    const hours = this.view.to - this.view.from < 8 * 86400000;
    const label = this.i18n.date(day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', ...(hours ? { hour: '2-digit', minute: '2-digit' } : {}) });
    const prev = this.centre();
    if (prev?.label !== label || prev.x !== x) this.centre.set({ x, label, date: day });
    const st = box.scrollTop;
    const floor = h - 40;
    g.save();
    g.beginPath();
    g.rect(this.left, 0, w - this.left, floor);
    g.clip();
    g.strokeStyle = inkA('text', 0.35);
    g.beginPath();
    g.moveTo(Math.round(x) + 0.5, 0);
    g.lineTo(Math.round(x) + 0.5, floor);
    g.stroke();

    const sky = this.skyBox;
    if (sky) {
      const M = this.fold();
      const Y = (lon: number) => sky.y - st + sky.h - ((((lon % M) + M) % M) / M) * sky.h;
      const order = ['moon', 'sun', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
      const list = (data?.tracks ?? []).filter((k) => k.kind === 'placement' && order.includes(k.tags['body'])).flatMap((k) => {
        const lon = interp(k.samples, t);
        if (lon === null) return [];
        const next = interp(k.samples, t + 43200000);
        const retro = next !== null && ((next - lon + 540) % 360) - 180 < 0;
        const natal = (data?.natal ?? []).some((n) => Math.abs(((n.longitude - lon + 540) % 360) - 180) < 0.6);
        return [{ body: k.tags['body'], y: Y(lon), retro, natal, dx: 0 }];
      }).sort((a, b) => a.y - b.y);
      // Close ones spread sideways, in planet order, with a lead to their true place.
      for (let i = 0; i < list.length;) {
        let j = i + 1;
        while (j < list.length && list[j].y - list[j - 1].y < 24) j++;
        const group = list.slice(i, j).sort((a, b) => order.indexOf(a.body) - order.indexOf(b.body));
        group.forEach((p, k) => (p.dx = (k - (group.length - 1) / 2) * 30));
        i = j;
      }
      const phase = this.marks.find((m) => m.kind === 'lunar-phase');
      for (const p of list) {
        const px = x + p.dx;
        const c = PLANET_COLORS[p.body] ?? ink('white');
        if (p.dx) {
          g.strokeStyle = c;
          g.globalAlpha = 0.5;
          g.beginPath();
          g.moveTo(x, p.y);
          g.lineTo(px, p.y);
          g.stroke();
          g.globalAlpha = 1;
        }
        if (p.retro) {
          g.fillStyle = c;
          g.globalAlpha = 0.28;
          g.beginPath();
          g.arc(px, p.y, 16, 0, Math.PI * 2);
          g.fill();
          g.globalAlpha = 1;
        }
        if (p.natal) {
          g.strokeStyle = ink('gold');
          g.lineWidth = 1.5;
          g.beginPath();
          for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4;
            g.moveTo(px + Math.cos(a) * 14, p.y + Math.sin(a) * 14);
            g.lineTo(px + Math.cos(a) * 19, p.y + Math.sin(a) * 19);
          }
          g.stroke();
          g.lineWidth = 1;
        }
        if (p.body === 'moon') this.moon(g, px, p.y, 11, (phase && interp(phase.samples, t)) ?? 180);
        else this.planet(g, px, p.y, p.body, 11);
        if (p.retro) {
          g.font = fontOf('ui', 11, 600);
          g.fillStyle = c;
          g.textBaseline = 'middle';
          g.fillText('℞', px + 11, p.y - 10);
        }
      }
    }
    for (const m of this.marks) {
      const v = interp(m.samples, t, false);
      const level = interp(m.samples.map((k) => [k[0], k[1], k[1]]), t, false);
      if (v === null || level === null) continue;
      const yy = m.y(m.kind === 'lunar-phase' ? (interp(m.samples, t) ?? v) : v, level) - st;
      g.fillStyle = m.color;
      g.beginPath();
      g.arc(x, yy, 4, 0, Math.PI * 2);
      g.fill();
      if (m.kind === 'lunar-phase') continue;
      const txt = `${Math.round(v * 10) / 10}${m.unit ? ' ' + m.unit : ''}`;
      g.font = fontOf('mono', 11, 400);
      const tw = g.measureText(txt).width;
      g.fillStyle = inkA('surface-solid', 0.85);
      g.beginPath();
      g.roundRect(x + 8, yy - 9, tw + 10, 18, 5);
      g.fill();
      g.fillStyle = ink('text');
      g.textBaseline = 'middle';
      g.fillText(txt, x + 13, yy + 0.5);
    }
    g.restore();
  }

  /** Moments where the planets are drawn: about every 300 px, rounded to calendar units so they never slide. */
  private iconTimes(): number[] {
    const day = 86400000;
    const per = ((this.view.to - this.view.from) / this.plotWidth()) * 300;
    const out: number[] = [];
    const s = new Date(this.view.from);
    if (per < 2 * day) {
      const step = per < 0.5 * day ? 6 : per < day ? 12 : 24;
      for (let t = new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime(); t < this.view.to; t += step * 3600000) out.push(t);
    } else if (per < 20 * day) {
      const step = per < 5 * day ? 1 : 7;
      const d0 = new Date(s.getFullYear(), s.getMonth(), s.getDate());
      for (let t = d0.getTime(); t < this.view.to; t += step * day) if (step === 1 || new Date(t).getDay() === 1) out.push(t);
    } else {
      const months = per < 45 * day ? 1 : per < 100 * day ? 3 : per < 200 * day ? 6 : per < 400 * day ? 12 : 60;
      for (let d = new Date(s.getFullYear(), 0, 1); d.getTime() < this.view.to; d = new Date(d.getFullYear(), d.getMonth() + months, 1)) out.push(d.getTime());
    }
    return out;
  }

  /** What the leftmost part of the axis is in (month and year, or the year), so the time is always readable. */
  private context(): string {
    const span = this.view.to - this.view.from;
    const d = new Date(this.view.from);
    if (span <= 75 * 86400000) return new Intl.DateTimeFormat(this.i18n.intlLocale(), { month: 'short', year: 'numeric' }).format(d);
    if (span <= 6 * 365 * 86400000) return String(d.getFullYear());
    return '';
  }

  /** One event: a rounded bar with diamonds on its peaks and its label when there is room. */
  private bar(g: CanvasRenderingContext2D, e: DEvent, yy: number, c: string, right: number): void {
    const x0raw = this.X(new Date(e.start).getTime());
    const x1raw = this.X(new Date(e.end).getTime());
    if (x1raw < this.left || x0raw > right) return;
    const x0 = Math.max(this.left, x0raw);
    const x1 = Math.min(right, x1raw);
    const w = Math.max(4, x1 - x0);
    const sel = e.id === this.selectedId();
    const hov = e.id === this.hoverId;
    const h = hov || sel ? ROW - 3 : ROW - 6;
    const top = yy + (ROW - h) / 2;
    g.globalAlpha = sel || hov ? 0.9 : 0.5;
    g.fillStyle = c;
    g.beginPath();
    g.roundRect(x0, top, w, h, h / 2);
    g.fill();
    g.globalAlpha = 1;
    if (sel) {
      g.strokeStyle = ink('text');
      g.lineWidth = 1.2;
      g.beginPath();
      g.roundRect(x0 - 1, top - 1, w + 2, h + 2, h / 2 + 1);
      g.stroke();
      g.lineWidth = 1;
    }
    for (const p of e.peaks) {
      const px = this.X(new Date(p).getTime());
      if (px < this.left || px > right) continue;
      const r = hov || sel ? 5 : 4;
      g.fillStyle = c;
      g.strokeStyle = '#0a0b0f';
      g.beginPath();
      g.moveTo(px, yy + ROW / 2 - r);
      g.lineTo(px + r, yy + ROW / 2);
      g.lineTo(px, yy + ROW / 2 + r);
      g.lineTo(px - r, yy + ROW / 2);
      g.closePath();
      g.fill();
      g.stroke();
    }
    const body = e.subjects['transitBody'] ?? e.subjects['body'] ?? e.subjects['planet'];
    const icon = body ? glyph(body) : '';
    const name = (e.frequency?.once ? '★ ' : '') + e.title;
    g.textBaseline = 'middle';
    g.fillStyle = '#fffaf0';
    let tx = x0 + 9;
    if (icon && w > 30) {
      g.font = '14px "Segoe UI Symbol", "Noto Sans Symbols", sans-serif';
      g.fillText(icon, tx, yy + ROW / 2 + 1);
      tx += 18;
    } else if (w > 30) {
      // a dark bed, so the icon stands out on a bar of its own colour
      g.fillStyle = 'rgba(7,8,12,0.6)';
      g.beginPath();
      g.arc(tx + 7, yy + ROW / 2, 11, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fffaf0';
      this.glyphAt(g, `kind:${e.kind}`, tx - 2, yy + ROW / 2 - 9, 18);
      tx += 23;
    }
    g.font = fontOf('ui', 12.5, hov || sel ? 600 : 500);
    if (w - (tx - x0) > 40) g.fillText(this.ellipsis(g, name, w - (tx - x0) - 8), tx, yy + ROW / 2 + 0.5);
    else if (hov || sel) g.fillText(name, x1 + 8, yy + ROW / 2 + 0.5);
    this.hits.push({ x: x0, y: yy, w, h: ROW, event: e });
  }

  private planet(g: CanvasRenderingContext2D, x: number, y: number, body: string, r: number): void {
    drawPlanet(g, x, y, body, r, this.repaint);
  }

  private moon(g: CanvasRenderingContext2D, x: number, y: number, r: number, phase: number): void {
    drawMoon(g, x, y, r, phase, this.repaint);
  }

  /** Greedy packing into rows (earliest first) with room for labels; the most telling rows first. */
  private pack(events: DEvent[]): DEvent[][] {
    const rows: { end: number; items: DEvent[] }[] = [];
    const sorted = [...events].sort((a, b) => +new Date(a.start) - +new Date(b.start) || b.weight - a.weight);
    const pad = (this.view.to - this.view.from) * 0.02;
    for (const e of sorted) {
      const s = new Date(e.start).getTime();
      let row = rows.find((r) => r.end + pad < s);
      if (!row) {
        row = { end: 0, items: [] };
        rows.push(row);
      }
      row.items.push(e);
      row.end = Math.max(row.end, new Date(e.end).getTime());
    }
    return rows.map((r) => r.items).sort((a, b) => score(b) - score(a));
  }

  private ticks(): { t: number; label: string; major: boolean }[] {
    const span = this.view.to - this.view.from;
    const day = 86400000;
    const out: { t: number; label: string; major: boolean }[] = [];
    const loc = this.i18n.intlLocale();
    const start = new Date(this.view.from);
    if (span <= 4 * day) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate(), start.getHours());
      for (let t = d.getTime(); t < this.view.to; t += 3600000) {
        const dt = new Date(t);
        if (dt.getHours() % 3) continue;
        out.push({ t, major: dt.getHours() === 0, label: dt.getHours() === 0 ? this.i18n.date(dt, { weekday: 'short', day: 'numeric' }) : `${dt.getHours()}:00` });
      }
    } else if (span <= 75 * day) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      const step = span > 30 * day ? 7 : span > 10 * day ? 2 : 1;
      for (let t = d.getTime(); t < this.view.to; t += day) {
        const dt = new Date(t);
        if (dt.getDate() !== 1 && (dt.getDate() - 1) % step) continue;
        out.push({ t, major: dt.getDate() === 1, label: dt.getDate() === 1 ? new Intl.DateTimeFormat(loc, { month: 'long' }).format(dt) : String(dt.getDate()) });
      }
    } else if (span <= 6 * 365 * day) {
      const every = span > 3 * 365 * day ? 6 : span > 365 * day ? 3 : 1;
      for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d.getTime() < this.view.to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
        if (d.getMonth() % every) continue;
        out.push({ t: d.getTime(), major: d.getMonth() === 0, label: d.getMonth() === 0 ? String(d.getFullYear()) : new Intl.DateTimeFormat(loc, { month: 'short' }).format(d) });
      }
    } else {
      const every = span > 15 * 365 * day ? 5 : 1;
      for (let yv = start.getFullYear(); yv <= new Date(this.view.to).getFullYear(); yv++) {
        if (yv % every) continue;
        out.push({ t: new Date(yv, 0, 1).getTime(), major: yv % 10 === 0, label: String(yv) });
      }
    }
    return out;
  }

  private ellipsis(g: CanvasRenderingContext2D, s: string, max: number): string {
    if (g.measureText(s).width <= max) return s;
    let lo = 0;
    let hi = s.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (g.measureText(s.slice(0, mid) + '…').width <= max) lo = mid;
      else hi = mid - 1;
    }
    return lo < 2 ? '' : s.slice(0, lo) + '…';
  }
}

function isBackground(e: DEvent, from: number, to: number): boolean {
  const s = Math.max(from, new Date(e.start).getTime());
  const en = Math.min(to, new Date(e.end).getTime());
  return en - s > (to - from) * 0.8 && e.peaks.length === 0;
}

function score(row: DEvent[]): number {
  return row.reduce((s, e) => s + (e.frequency?.once ? 10 : 0) + e.peaks.length + e.weight, 0);
}

/** A track's value at a moment, interpolated (angles across 360° unwrapped). */
function interp(samples: [number, number, number | null][], t: number, angle = true): number | null {
  let lo = 0;
  let hi = samples.length - 1;
  if (hi < 1 || t < samples[0][0] || t > samples[hi][0]) return null;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (samples[m][0] <= t) lo = m;
    else hi = m;
  }
  const [t0, , a] = samples[lo];
  const [t1, , b] = samples[hi];
  if (a === null || b === null) return a ?? b;
  const d = angle ? ((((b - a + 540) % 360) + 360) % 360) - 180 : b - a;
  return a + (d * (t - t0)) / Math.max(1, t1 - t0);
}

/** The samples inside the view (one beyond each side) and a stride so there are at most ~one per 1.5 px. */
function visibleRange(samples: [number, number, number | null][], from: number, to: number, width: number): [number, number, number] {
  const find = (t: number) => {
    let lo = 0;
    let hi = samples.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (samples[m][0] < t) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  const i0 = Math.max(0, find(from) - 1);
  const i1 = Math.min(samples.length - 1, find(to));
  return [i0, i1, Math.max(1, Math.floor((i1 - i0) / (width / 1.5)))];
}
