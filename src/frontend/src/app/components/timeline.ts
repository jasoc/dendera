import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { I18n, TPipe } from '../core/i18n';
import { DEvent, JournalDay, Timeline } from '../core/models';
import { Store } from '../core/store';
import { PLANET_COLORS, VALENCE_COLORS, glyph, schoolColor, visualOf } from '../core/visuals';

interface Hit { x: number; y: number; w: number; h: number; event: DEvent }
interface LaneHit { y: number; h: number; key: string; more: boolean }

const STORE = 'dendera.timeline.layout';

/** Facts sorted into lanes a person can read: what moves slowly in the sky, the Moon and the light, the air, the calendars. */
const FACT_LANES: { key: string; rules: string[] }[] = [
  { key: 'retro', rules: ['retrograde', 'retrograde-crowd', 'station'] },
  { key: 'sky', rules: ['stations-cluster', 'eclipse', 'transit', 'sky-aspect', 'ingress', 'fixed-star'] },
  { key: 'moon', rules: ['full-moon', 'new-moon', 'perigee', 'dawn-dusk'] },
  { key: 'earth', rules: ['geomagnetic-storm', 'pressure-swing', 'temperature-swing', 'humid-air', 'heat', 'cold', 'air-episode', 'fast-solar-wind', 'solar-flare'] },
  { key: 'calendar', rules: ['solar-term', 'hd-gate', 'profection-year', 'dasha-period', 'septennial'] },
];

/** Curves shown by default (the others are in the observatory). */
const CURVES = ['lunar-phase', 'geomagnetic', 'pressure-change', 'humidity', 'temperature'];

const ROW = 30;
const ROWS_COLLAPSED = 3;
const FAST_BODIES = new Set(['sun', 'mercury', 'venus', 'mars']);

/**
 * The timeline: everything over time, from hours to decades.
 *
 * Reading it: on top what lasts the whole window (background chips); then the sky as a graphical ephemeris; then the
 * facts in four lanes (slow sky, Moon and light, the air, calendars and times of life); then the readings of each
 * school; then a few raw curves and the journal. Each lane shows its three most telling rows and expands with a click
 * on its name. Moving the mouse magnifies time around the pointer like the macOS dock, so crowded events spread apart
 * and their labels appear. The wheel scrolls through the lanes, alt or ctrl/⌘ + wheel (or pinch) zooms time, alt + shift + wheel zooms the ephemeris vertically, shift + wheel or a
 * drag pans; click an event to open it, click empty space to move the instant.
 */
@Component({
  selector: 'app-timeline',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tl-toolbar">
      <span class="d-label">{{ 'timeline.title' | t }}</span>
      <div class="d-seg" role="group" [attr.aria-label]="'timeline.zoomLabel' | t">
        @for (z of zooms; track z.days) {
          <button type="button" [class.on]="zoomOn(z.days)" (click)="zoomTo(z.days)">{{ z.key | t }}</button>
        }
      </div>
      <div class="d-seg" role="group" [attr.aria-label]="'timeline.fold' | t">
        @for (f of folds; track f) {
          <button type="button" [class.on]="fold() === f" (click)="fold.set(f)">{{ f }}°</button>
        }
      </div>
      <div class="d-seg" role="group">
        <button type="button" (click)="pan(-0.5)" [attr.aria-label]="'timeline.back' | t">‹</button>
        <button type="button" (click)="goToday()">{{ 'timeline.today' | t }}</button>
        <button type="button" (click)="pan(0.5)" [attr.aria-label]="'timeline.forward' | t">›</button>
      </div>
      <button type="button" class="d-btn tl-guide-btn" (click)="collapseAll(true)">{{ 'timeline.collapseAll' | t }}</button>
      <button type="button" class="d-btn tl-guide-btn" (click)="collapseAll(false)">{{ 'timeline.expandAll' | t }}</button>
      <button type="button" class="d-btn tl-guide-btn" (click)="resetLayout()">{{ 'timeline.reset' | t }}</button>
      <button type="button" class="d-btn tl-guide-btn" [class.on]="guide()" (click)="guide.set(!guide())">? {{ 'timeline.guide' | t }}</button>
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
      <canvas #canvas (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointerleave)="leave()" (wheel)="wheel($event)" (dblclick)="dbl($event)" (contextmenu)="$event.preventDefault()"></canvas>
      @if (tip(); as t) {
        <div class="tl-tip" [style.left.px]="t.x" [style.top.px]="t.y">
          <b>{{ t.title }}</b>
          @if (t.name) { <span class="name">{{ t.name }}</span> }
          <span>{{ t.sub }}</span>
          <span class="hint">{{ 'timeline.clickHint' | t }}</span>
        </div>
      }
    </div>
    @if (background().length) {
      <aside class="tl-background">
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
    .tl-toolbar { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 10px 14px; border-bottom: 1px solid var(--line); }
    .range { font: 12px var(--font-mono); color: var(--muted); }
    .loading { font: 12px var(--font-mono); color: var(--warn); }
    .tl-body { flex: 1; min-height: 0; display: flex; }
    .tl-body .tl-scroll { flex: 1; min-width: 0; }
    .tl-background { flex: 0 0 220px; display: flex; flex-direction: column; gap: 6px; align-items: stretch; padding: 10px 12px; border-left: 1px solid var(--line); overflow-y: auto; }
    .tl-background .tl-chip { white-space: normal; text-align: left; border-radius: 10px; }
    @media (max-width: 820px) { .tl-background { display: none; } }
    .tl-chip { flex: 0 0 auto; font: 500 12px var(--font-ui); color: var(--text); background: color-mix(in srgb, var(--c) 14%, transparent); border: 1px solid color-mix(in srgb, var(--c) 40%, transparent); border-radius: 999px; padding: 3px 10px; cursor: pointer; white-space: nowrap; }
    .tl-chip:hover, .tl-chip.on { border-color: var(--c); }
    .tl-guide-btn { padding: 4px 11px; font-size: 12px; }
    .tl-guide-btn.on { color: var(--accent); border-color: var(--accent); }
    .tl-guide { flex: 0 0 auto; margin: 0; padding: 10px 18px 10px 32px; border-bottom: 1px solid var(--line); display: grid; gap: 4px; font-size: 13px; color: var(--muted); columns: 2; }
    .tl-scroll { position: relative; flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; }
    canvas { display: block; width: 100%; touch-action: pan-y; cursor: default; }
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
  readonly journal = input<JournalDay[]>([]);
  readonly at = input<Date>(new Date());
  readonly selectedId = input<string | null>(null);
  readonly loadedYears = input<number[]>([]);
  readonly loadingYears = input<number[]>([]);
  readonly fetchYear = output<number>();
  readonly pick = output<DEvent>();
  /** Double click on an event: open it and leave full screen. */
  readonly focusEvent = output<DEvent>();
  readonly setAt = output<Date>();
  readonly windowChange = output<{ from: Date; to: Date }>();

  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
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
  /** The user's layout: block order and collapsed blocks, remembered in this browser. */
  private order: string[] = [];
  private collapsed = new Set<string>();
  private blockOrder: { id: string; y: number }[] = [];
  private reorder: { key: string; y0: number; y: number; moved: boolean } | null = null;
  private brush: { x0: number; x1: number } | null = null;
  private drag: { x: number; from: number; to: number; moved: boolean } | null = null;
  private pinch = new Map<number, number>();
  private pinchStart: { dist: number; from: number; to: number } | null = null;
  private emitTimer = 0;
  private observer?: ResizeObserver;
  private left = 132;
  /** Fisheye: where the pointer is (0..1 of the plot) and how strong the magnification is now (animated). */
  private focus: number | null = null;
  private magnify = 0;
  private magnifyTarget = 0;
  private anim = 0;
  private hoverId: string | null = null;
  private skyBottom = 0;

  protected readonly rangeLabel = computed(() => {
    const w = this.win();
    return `${this.i18n.date(new Date(w.from))} – ${this.i18n.date(new Date(w.to))}`;
  });

  constructor() {
    afterNextRender(() => {
      this.observer = new ResizeObserver(() => this.draw());
      this.observer.observe(this.scroll().nativeElement);
      this.draw();
      this.emitWindow(0);
    });
    window.addEventListener('keyup', this.altUp);
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null');
      if (saved) {
        this.order = saved.order ?? [];
        this.collapsed = new Set(saved.collapsed ?? []);
        this.expanded = new Set(saved.expanded ?? ['fact:retro']);
      }
    } catch {
      /* no storage: defaults */
    }
    // The view belongs to the timeline; it follows the instant only when the instant leaves it.
    effect(() => {
      const at = this.at().getTime();
      if (at < this.view.from || at > this.view.to) {
        const span = this.view.to - this.view.from;
        this.view = { from: at - span * 0.35, to: at + span * 0.65 };
        this.emitWindow(0);
      }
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
    cancelAnimationFrame(this.anim);
    cancelAnimationFrame(this.raf);
  }

  protected zoomOn(days: number): boolean {
    const span = (this.view.to - this.view.from) / 86400000;
    return span > days * 0.6 && span < days * 1.6;
  }

  protected zoomTo(days: number): void {
    const center = this.at().getTime();
    this.view = { from: center - days * 0.35 * 86400000, to: center + days * 0.65 * 86400000 };
    this.draw();
    this.emitWindow(0);
  }

  protected collapseAll(close: boolean): void {
    this.collapsed = close ? new Set(this.blockOrder.map((b) => b.id)) : new Set();
    if (!close) for (const b of this.blockOrder) if (b.id.startsWith('fact:') || b.id.startsWith('school:')) this.expanded.add(b.id);
    this.saveLayout();
    this.draw();
  }

  protected resetLayout(): void {
    this.order = [];
    this.collapsed = new Set();
    this.expanded = new Set(['fact:retro']);
    this.skyScale = 1;
    this.saveLayout();
    this.draw();
  }

  private saveLayout(): void {
    try {
      localStorage.setItem(STORE, JSON.stringify({ order: this.order, collapsed: [...this.collapsed], expanded: [...this.expanded] }));
    } catch {
      /* ignore */
    }
  }

  /** Drops a block where the pointer is: before the first block whose header is below it. */
  private moveBlock(key: string, y: number): void {
    const ids = this.blockOrder.map((b) => b.id).filter((id) => id !== key);
    const at = this.blockOrder.filter((b) => b.id !== key && b.y + 11 < y).length;
    ids.splice(at, 0, key);
    this.order = ids;
    this.saveLayout();
  }

  protected dbl(e: MouseEvent): void {
    const { x, y } = this.local(e);
    const hit = this.hitAt(x, y);
    if (hit) {
      this.focusEvent.emit(hit.event);
      return;
    }
    if (x < this.left) return;
    // Back to the starting view around the instant.
    const at = this.at().getTime();
    this.view = { from: at - 30 * 86400000, to: at + 60 * 86400000 };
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
    this.view = { from: Date.now() - span * 0.35, to: Date.now() + span * 0.65 };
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
      this.pinchStart = { dist: Math.abs(a - b), from: this.view.from, to: this.view.to };
      this.drag = null;
      this.brush = null;
      return;
    }
    const { x, y } = this.local(e);
    const head = this.laneHits.find((l) => x < this.left && y >= l.y && y <= l.y + l.h);
    if (head) {
      this.reorder = { key: head.key, y0: y, y, moved: false };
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
      const mid = (this.pinchStart.from + this.pinchStart.to) / 2;
      const half = ((this.pinchStart.to - this.pinchStart.from) / 2) * scale;
      this.view = { from: mid - half, to: mid + half };
      this.draw();
      return;
    }
    const { x, y } = this.local(e);
    if (this.reorder) {
      this.reorder.y = y;
      if (Math.abs(y - this.reorder.y0) > 4) this.reorder.moved = true;
      this.draw();
      return;
    }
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
        this.emitWindow(0);
      }
      return;
    }
    const { x, y } = this.local(e);
    const r = this.reorder;
    this.reorder = null;
    if (r) {
      if (r.moved) this.moveBlock(r.key, y);
      else {
        const head = this.laneHits.find((l) => l.key === r.key);
        const set = head?.more && x > this.left - 46 ? this.expanded : this.collapsed;
        if (set.has(r.key)) set.delete(r.key);
        else set.add(r.key);
        this.saveLayout();
      }
      this.draw();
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
    if (hit) this.pick.emit(hit.event);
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
      const { x } = this.local(e);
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

  private render(): void {
    let el: HTMLCanvasElement;
    try {
      el = this.canvas().nativeElement;
    } catch {
      return;
    }
    const data = this.data();
    const width = this.scroll().nativeElement.clientWidth;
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

    // Layout: blocks in the user's order, each with a header (collapse, expand rows, drag to reorder).
    const header = 22;
    const skyH = Math.round((width < 600 ? 380 : 560) * this.skyScale);
    const curveH = (k: string) => (k === 'lunar-phase' ? 84 : 56);
    const lanesAll = [...factLanes, ...schoolLanes].map((lane) => {
      const rows = this.pack(lane.events);
      const show = this.expanded.has(lane.key) ? rows : rows.slice(0, ROWS_COLLAPSED);
      return { key: lane.key, name: lane.name, y: 0, rows: show, total: rows.length, school: lane.school };
    });
    const blocks: { id: string; name: string; color: string; extra: string; h: number }[] = [
      { id: 'sky', name: this.i18n.t('timeline.lane.ephemeris'), color: '#d4b066', extra: '', h: skyH + 8 },
      ...lanesAll.map((l) => ({
        id: l.key, name: l.name, color: l.school ? schoolColor(l.school) : '#a49c8b',
        extra: l.total > ROWS_COLLAPSED ? (this.expanded.has(l.key) ? '▴' : `+${l.total - ROWS_COLLAPSED}`) : '',
        h: l.rows.length * ROW + 8,
      })),
      ...curves.map((l) => ({ id: `curve:${l[0].kind}`, name: l[0].label, color: '#a49c8b', extra: '', h: curveH(l[0].kind) - 8 })),
      { id: 'journal', name: this.i18n.t('timeline.lane.journal'), color: '#a49c8b', extra: '', h: 22 },
    ];
    const rank = (id: string) => {
      const i = this.order.indexOf(id);
      return i < 0 ? 1000 + blocks.findIndex((b) => b.id === id) : i;
    };
    const ordered = [...blocks].sort((a, b) => rank(a.id) - rank(b.id));
    const pos = new Map<string, number>();
    let y = 6;
    for (const b of ordered) {
      pos.set(b.id, y + header);
      y += header + (this.collapsed.has(b.id) ? 0 : b.h);
    }
    y = Math.max(y + 48, this.scroll().nativeElement.clientHeight);
    this.blockOrder = ordered.map((b) => ({ id: b.id, y: pos.get(b.id)! - header }));
    const sky = { y: pos.get('sky')!, h: skyH };
    this.skyBottom = sky.y + sky.h;
    const layout = lanesAll.map((l) => ({ ...l, y: pos.get(l.key)! - header }));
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
    const muted = '#a49c8b';
    const faint = '#6f695e';
    const text = '#f1ebdf';
    const gold = '#d4b066';

    // Time axis and grid
    g.textBaseline = 'top';
    g.font = `11px 'IBM Plex Mono', monospace`;
    for (const tick of this.ticks()) {
      const x = Math.round(this.X(tick.t)) + 0.5;
      if (x < this.left || x > right) continue;
      g.strokeStyle = tick.major ? 'rgba(242,232,210,0.12)' : 'rgba(242,232,210,0.045)';
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, y - 40);
      g.stroke();
    }

    const label = (name: string, yy: number, color = muted, extra = '') => {
      g.font = `600 10px Inter, sans-serif`;
      g.fillStyle = color;
      g.textBaseline = 'middle';
      g.fillText(this.ellipsis(g, name.toUpperCase(), this.left - 42), 14, yy);
      if (extra) {
        g.fillStyle = faint;
        g.fillText(extra, this.left - 32, yy);
      }
    };

    // --- the sky as a graphical ephemeris
    if (!this.collapsed.has('sky')) {
    const M = this.fold();
    const Y = (lon: number) => sky.y + sky.h - ((((lon % M) + M) % M) / M) * sky.h;
    g.strokeStyle = 'rgba(242,232,210,0.08)';
    g.strokeRect(this.left + 0.5, sky.y + 0.5, this.plotWidth(), sky.h);
    // The sign of the natal Sun, as a gold band across the whole time.
    const natalSun = data?.natal.find((n) => n.id === 'sun');
    if (natalSun) {
      const k = Math.floor((((natalSun.longitude % 360) + 360) % 360) / 30);
      const a0 = Y(k * 30 + 29.999 - (M < 360 ? 0 : 0));
      const a1 = Y(k * 30);
      if (M === 360) {
        g.fillStyle = 'rgba(212,176,102,0.09)';
        g.fillRect(this.left, a0, this.plotWidth(), a1 - a0);
        g.strokeStyle = 'rgba(212,176,102,0.3)';
        g.strokeRect(this.left + 0.5, a0 + 0.5, this.plotWidth() - 1, a1 - a0 - 1);
        g.font = '600 10px Inter, sans-serif';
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
        g.strokeStyle = 'rgba(242,232,210,0.05)';
        g.beginPath();
        g.moveTo(this.left, Math.round(yBot) + 0.5);
        g.lineTo(right, Math.round(yBot) + 0.5);
        g.stroke();
        g.font = '500 10.5px Inter, sans-serif';
        g.fillStyle = natalSun && Math.floor(natalSun.longitude / 30) % 12 === k ? gold : faint;
        g.textBaseline = 'middle';
        g.fillText(this.i18n.t(`sign.${k}`), 14, (yTop + yBot) / 2);
      }
    } else {
      g.font = `10px 'IBM Plex Mono', monospace`;
      g.fillStyle = faint;
      g.textBaseline = 'middle';
      for (let deg = 0; deg < M; deg += M / 6) g.fillText(`${deg}°`, 14, Y(deg));
    }
    const natalTaken: number[] = [];
    for (const n of [...(data?.natal ?? [])].sort((a, b) => Y(a.longitude) - Y(b.longitude))) {
      const yy = Math.round(Y(n.longitude)) + 0.5;
      const crowded = natalTaken.some((t) => Math.abs(t - yy) < 13);
      g.strokeStyle = 'rgba(212,176,102,0.22)';
      g.setLineDash([4, 5]);
      g.beginPath();
      g.moveTo(this.left, yy);
      g.lineTo(right, yy);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = 'rgba(212,176,102,0.75)';
      g.font = '500 10.5px Inter, sans-serif';
      g.textBaseline = 'bottom';
      if (!crowded) {
        g.fillText(`${n.name} ${this.i18n.t('timeline.natal')}`, this.left + 6, yy - 2);
        natalTaken.push(yy);
      }
    }
    const anchor = this.at().getTime() > this.view.from && this.at().getTime() < this.view.to ? this.at().getTime() : (this.view.from + this.view.to) / 2;
    const names: { x: number; y: number; body: string }[] = [];
    const crossings: { x: number; y: number }[] = [];
    const natalFolded = (data?.natal ?? []).map((n) => ((n.longitude % M) + M) % M);
    const retroStretches: { body: string; pts: { x: number; y: number }[] }[] = [];
    for (const t of (data?.tracks ?? []).filter((t) => t.kind === 'placement')) {
      const body = t.tags['body'];
      if (body === 'north-node' || body === 'moon') continue;
      const color = PLANET_COLORS[body] ?? '#ffffff';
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
        names.push({ x: ax, y: Y(at), body });
        this.planet(g, ax, Y(at), body, 11);
      }
      for (const tm of this.iconTimes()) {
        const x = this.X(tm);
        if (x < this.left + 8 || x > right - 8 || Math.abs(x - this.X(anchor)) < 50) continue;
        const v = interp(t.samples, tm);
        if (v !== null) this.planet(g, x, Y(v), body, 7);
      }
    }
    for (const r of retroStretches) {
      if (r.pts.length < 2 || r.pts[r.pts.length - 1].x - r.pts[0].x < 26) continue;
      const mid = r.pts[Math.floor(r.pts.length / 2)];
      if (mid.x < this.left || mid.x > right) continue;
      const c = PLANET_COLORS[r.body] ?? '#fff';
      const txt = `${this.i18n.t(`planet.${r.body}`)} ${this.i18n.t('timeline.retrograde')}`;
      g.font = '600 11.5px Inter, sans-serif';
      const tw = g.measureText(txt).width;
      const lx = Math.min(right - tw - 8, Math.max(this.left + 4, mid.x - tw / 2));
      const ly = Math.max(sky.y + 4, mid.y - 26);
      g.fillStyle = 'rgba(15,16,21,0.85)';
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
      g.font = '600 11.5px Inter, sans-serif';
      const tw = g.measureText(name).width;
      const lx = n.x + 22;
      if (Math.abs(ly - n.y) > 3) {
        g.strokeStyle = 'rgba(242,232,210,0.3)';
        g.beginPath();
        g.moveTo(n.x + 12, n.y);
        g.lineTo(lx - 3, ly);
        g.stroke();
      }
      g.fillStyle = 'rgba(15,16,21,0.85)';
      g.beginPath();
      g.roundRect(lx - 4, ly - 8.5, tw + 8, 17, 5);
      g.fill();
      g.fillStyle = PLANET_COLORS[n.body] ?? '#fff';
      g.textBaseline = 'middle';
      g.fillText(name, lx, ly + 0.5);
    }

    }

    // --- event lanes
    for (const lane of layout) {
      if (this.collapsed.has(lane.key)) continue;
      lane.rows.forEach((row, r) => {
        const yy = lane.y + header + r * ROW;
        for (const e of row) this.bar(g, e, yy, lane.school ? VALENCE_COLORS[e.valence ?? 'neutral'] : visualOf(e.kind).color, right);
      });
    }

    // --- curves
    curves.forEach((list, i) => {
      if (this.collapsed.has(`curve:${list[0].kind}`)) return;
      const top = pos.get(`curve:${list[0].kind}`)! - 6;
      const h = curveH(list[0].kind) - 14;
      const cov = data?.coverage.find((c) => c.influence === list[0].source);
      if (cov && cov.status === 'none') {
        g.fillStyle = faint;
        g.font = '11px Inter, sans-serif';
        g.fillText(this.i18n.t('coverage.none'), this.left + 8, top + 14);
        return;
      }
      const moon = list[0].kind === 'lunar-phase';
      for (const t of list) {
        const c = visualOf(t.kind).color;
        // The lunar phase is drawn as the lit fraction (new at the bottom, full on top), not as |cos|.
        const val = (sm: [number, number, number | null]) => (moon && sm[2] !== null ? (1 - Math.cos((sm[2] * Math.PI) / 180)) / 2 : sm[1]);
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
            g.font = `10px 'IBM Plex Mono', monospace`;
            g.textBaseline = 'bottom';
            g.fillText(`${Math.round(hi.sm[2]! * 10) / 10}${t.unit ? ' ' + t.unit : ''}`, Math.min(right - 60, hi.x + 4), hi.y - 2);
          }
        }
      }
    });

    // --- journal
    for (const d of this.collapsed.has('journal') ? [] : this.journal()) {
      const t0 = new Date(d.date + 'T00:00:00').getTime();
      const x0 = this.X(t0);
      const x1 = this.X(t0 + 86400000);
      if (x1 < this.left || x0 > right) continue;
      const mood = d.mood ?? d.energy;
      g.fillStyle = mood === null ? 'rgba(242,232,210,0.1)' : mood <= 2 ? '#d0643f' : mood >= 4 ? '#5aa883' : '#a49c8b';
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
      g.font = '600 10.5px Inter, sans-serif';
      const lbl = this.i18n.t('timeline.today');
      const tw = g.measureText(lbl).width;
      g.fillStyle = gold;
      g.beginPath();
      g.roundRect(nowX - tw / 2 - 6, this.scroll().nativeElement.scrollTop + 4, tw + 12, 16, 8);
      g.fill();
      g.fillStyle = '#0f1015';
      g.textBaseline = 'middle';
      g.fillText(lbl, nowX - tw / 2, this.scroll().nativeElement.scrollTop + 12.5);
    }
    const atX = this.X(this.at().getTime());
    if (atX > this.left && atX < right && Math.abs(atX - nowX) > 2) {
      // The chosen day (date picker), when it is not today: a dashed ivory line.
      g.strokeStyle = 'rgba(242,232,210,0.7)';
      g.setLineDash([4, 4]);
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(atX, 0);
      g.lineTo(atX, y - 8);
      g.stroke();
      g.setLineDash([]);
      g.lineWidth = 1;
    }

    // Block headers: ▾/▸ collapses, +N shows every row, drag the name to move the block.
    for (const b of ordered) {
      const hy = pos.get(b.id)! - header;
      g.strokeStyle = 'rgba(242,232,210,0.07)';
      g.beginPath();
      g.moveTo(0, hy + 0.5);
      g.lineTo(width, hy + 0.5);
      g.stroke();
      g.font = '600 10px Inter, sans-serif';
      g.textBaseline = 'middle';
      g.fillStyle = b.color;
      g.fillText(this.collapsed.has(b.id) ? '▸' : '▾', 4, hy + 12);
      g.fillText(this.ellipsis(g, b.name.toUpperCase(), this.left - (b.extra ? 66 : 40)), 16, hy + 12);
      g.fillStyle = faint;
      if (b.extra) g.fillText(b.extra, this.left - 46, hy + 12);
      g.fillText('⋮⋮', this.left - 18, hy + 12);
      this.laneHits.push({ y: hy, h: header, key: b.id, more: !!b.extra });
    }
    if (this.reorder?.moved) {
      const drop = this.blockOrder.filter((b) => b.id !== this.reorder!.key && b.y + 11 < this.reorder!.y);
      const ly = drop.length ? (this.blockOrder.find((b) => b.y > drop[drop.length - 1].y && b.id !== this.reorder!.key)?.y ?? y - 10) : 6;
      g.fillStyle = gold;
      g.fillRect(0, ly - 1, width, 2);
    }
    if (this.brush) {
      const a = Math.min(this.brush.x0, this.brush.x1);
      const w = Math.abs(this.brush.x1 - this.brush.x0);
      g.fillStyle = 'rgba(212,176,102,0.12)';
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
      g.fillStyle = 'rgba(10,11,15,0.6)';
      g.fillRect(a, 0, b - a, y);
      if (b - a < 46) continue;
      const txt = busy.has(yv) ? this.i18n.t('common.loading') : this.i18n.t('timeline.fetchYear', { year: String(yv) });
      g.font = '600 12px Inter, sans-serif';
      const w = Math.min(b - a - 8, g.measureText(txt).width + 22);
      const px = (a + b) / 2 - w / 2;
      const py = st + 10;
      g.fillStyle = busy.has(yv) ? 'rgba(212,176,102,0.12)' : 'rgba(212,176,102,0.2)';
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
    g.fillStyle = '#0f1015';
    g.fillRect(0, ab, width, 40);
    g.strokeStyle = 'rgba(242,232,210,0.14)';
    g.beginPath();
    g.moveTo(0, ab + 0.5);
    g.lineTo(width, ab + 0.5);
    g.stroke();
    g.textBaseline = 'top';
    g.font = `600 12px Inter, sans-serif`;
    g.fillStyle = gold;
    g.fillText(this.context(), 14, ab + 14);
    for (const tick of this.ticks()) {
      const x = Math.round(this.X(tick.t)) + 0.5;
      if (x < this.left || x > right) continue;
      g.strokeStyle = tick.major ? 'rgba(242,232,210,0.4)' : 'rgba(242,232,210,0.18)';
      g.beginPath();
      g.moveTo(x, ab);
      g.lineTo(x, ab + (tick.major ? 14 : 6));
      g.stroke();
      if (tick.major) {
        g.font = `600 12px Inter, sans-serif`;
        g.fillStyle = text;
        g.fillText(tick.label, x + 5, ab + 22);
      } else {
        g.font = `11px 'IBM Plex Mono', monospace`;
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
      g.strokeStyle = '#f1ebdf';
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
    }
    g.font = `${hov || sel ? 600 : 500} 12.5px Inter, sans-serif`;
    if (w - (tx - x0) > 40) g.fillText(this.ellipsis(g, name, w - (tx - x0) - 8), tx, yy + ROW / 2 + 0.5);
    else if (hov || sel) g.fillText(name, x1 + 8, yy + ROW / 2 + 0.5);
    this.hits.push({ x: x0, y: yy, w, h: ROW, event: e });
  }

  /** A planet on its ephemeris line, flat like the Moon: a disc of its colour, rings and bands as plain strokes. */
  private planet(g: CanvasRenderingContext2D, x: number, y: number, body: string, r: number): void {
    const c = PLANET_COLORS[body] ?? '#ffffff';
    const size: Record<string, number> = { sun: 1, mercury: 0.6, venus: 0.8, mars: 0.7, jupiter: 1.05, saturn: 0.85, uranus: 0.75, neptune: 0.75, pluto: 0.5 };
    const rr = r * (size[body] ?? 0.8);
    const ink = '#0f1015';
    g.save();
    g.lineCap = 'round';
    const disc = () => {
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.6)';
      g.shadowBlur = 6;
      g.shadowOffsetY = 1.5;
      g.fillStyle = c;
      g.beginPath();
      g.arc(x, y, rr, 0, Math.PI * 2);
      g.fill();
      g.restore();
      // a soft light from the upper left and a terminator shade on the lower right: depth, still flat colours
      const light = g.createRadialGradient(x - rr * 0.45, y - rr * 0.45, 0, x - rr * 0.2, y - rr * 0.2, rr * 1.3);
      light.addColorStop(0, 'rgba(255,255,255,0.45)');
      light.addColorStop(0.45, 'rgba(255,255,255,0)');
      light.addColorStop(0.8, 'rgba(10,11,15,0.15)');
      light.addColorStop(1, 'rgba(10,11,15,0.5)');
      g.fillStyle = light;
      g.beginPath();
      g.arc(x, y, rr, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = ink;
      g.lineWidth = 1.2;
      g.stroke();
    };
    const ring = (rx: number, ry: number, from: number, to: number) => {
      g.strokeStyle = ink;
      g.lineWidth = 3.4;
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0, from, to);
      g.stroke();
      g.strokeStyle = c;
      g.lineWidth = 1.6;
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0, from, to);
      g.stroke();
      g.strokeStyle = 'rgba(15,16,21,0.45)';
      g.stroke();
    };
    if (body === 'sun') {
      g.strokeStyle = c;
      g.lineWidth = 1.6;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        g.beginPath();
        g.moveTo(x + Math.cos(a) * (rr + 3), y + Math.sin(a) * (rr + 3));
        g.lineTo(x + Math.cos(a) * (rr + 6), y + Math.sin(a) * (rr + 6));
        g.stroke();
      }
    }
    if (body === 'saturn') ring(rr * 1.9, rr * 0.55, Math.PI, Math.PI * 2);
    if (body === 'uranus') ring(rr * 0.5, rr * 1.7, Math.PI / 2, Math.PI * 1.5);
    disc();
    g.save();
    g.beginPath();
    g.arc(x, y, rr - 0.8, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = 'rgba(15,16,21,0.28)';
    if (body === 'jupiter') {
      g.fillRect(x - rr, y - rr * 0.45, rr * 2, rr * 0.25);
      g.fillRect(x - rr, y + rr * 0.15, rr * 2, rr * 0.3);
    }
    if (body === 'neptune') g.fillRect(x - rr, y + rr * 0.1, rr * 2, rr * 0.25);
    if (body === 'mars') {
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.fillRect(x - rr, y - rr, rr * 2, rr * 0.4);
    }
    if (body === 'mercury' || body === 'pluto') {
      // the shaded half, like a phase
      g.fillStyle = 'rgba(15,16,21,0.35)';
      g.fillRect(x, y - rr, rr, rr * 2);
    }
    g.restore();
    if (body === 'saturn') ring(rr * 1.9, rr * 0.55, 0, Math.PI);
    if (body === 'uranus') ring(rr * 0.5, rr * 1.7, -Math.PI / 2, Math.PI / 2);
    g.restore();
  }

  /** The Moon as it looks at a phase angle (0 new, 180 full; waxing lit on the right). */
  private moon(g: CanvasRenderingContext2D, x: number, y: number, r: number, phase: number): void {
    const p = ((phase % 360) + 360) % 360;
    g.fillStyle = '#23242b';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    const k = Math.cos((p * Math.PI) / 180); // 1 new, -1 full: the terminator's horizontal radius
    const waxing = p < 180;
    g.fillStyle = '#efe6cf';
    g.beginPath();
    g.arc(x, y, r, -Math.PI / 2, Math.PI / 2, !waxing);
    g.ellipse(x, y, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, (k > 0) === waxing);
    g.fill();
    g.strokeStyle = 'rgba(239,230,207,0.35)';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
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

/** A track's value at a moment, interpolated (longitudes across 360° unwrapped). */
function interp(samples: [number, number, number | null][], t: number): number | null {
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
  const d = ((b - a + 540) % 360) - 180;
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
