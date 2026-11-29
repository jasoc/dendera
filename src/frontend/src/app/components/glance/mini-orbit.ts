import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Api } from '../../core/api';
import { DEvent, PathPoint } from '../../core/models';
import { PLANET_COLORS, STORY_SCENES } from '../../core/visuals';
import { Store } from '../../core/store';
import { bodyUrl } from '../../core/sky-icons';

const ASPECTS: Record<string, number> = { conjunction: 0, sextile: 60, square: 90, trine: 120, opposition: 180 };
const W = 240;
const H = 120;

/** What a story does in the sky, as a small drawing from the real ephemeris. It moves only while it is on screen. */
@Component({
  selector: 'app-mini-orbit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg #svg viewBox="0 0 240 120" aria-hidden="true">
      @switch (scene()) {
        @case ('loop') {
          @if (natalY() !== null) { <line x1="0" x2="240" [attr.y1]="natalY()" [attr.y2]="natalY()" class="natal" /> }
          <polyline [attr.points]="line()" class="path" [style.stroke]="color()" />
          <image data-dot width="26" height="26" [attr.href]="icon()" />
        }
        @case ('orbit') {
          <circle cx="120" cy="60" r="7" class="sun" />
          <polyline [attr.points]="helio('earth')" class="thin" /><polyline [attr.points]="helio('helio')" class="path" [style.stroke]="color()" />
          <line data-sight class="natal" />
          <circle data-earth r="4" class="earth" /><image data-dot width="20" height="20" [attr.href]="icon()" />
        }
        @case ('pair') {
          <polyline [attr.points]="line()" class="path" [style.stroke]="color()" /><polyline [attr.points]="lineB()" class="path" [style.stroke]="colorB()" />
          <image data-dot width="22" height="22" [attr.href]="icon()" /><image data-dot2 width="22" height="22" [attr.href]="iconB()" />
        }
        @case ('eclipse') { <image x="85" y="25" width="70" height="70" [attr.href]="sunUrl" /><circle data-moon cy="60" r="29" class="dark" /> }
        @case ('phase') { <circle cx="120" cy="60" r="34" class="dark" /><path data-lit class="lit" /> }
        @case ('crowd') { @for (b of crowd(); track b; let i = $index) { <image [attr.x]="30 + i * (180 / crowd().length)" y="46" width="28" height="28" [attr.href]="url(b)" [attr.data-c]="i" /> } }
      }
    </svg>
  `,
  styles: `
    :host { display: block; }
    svg { display: block; width: 100%; height: auto; }
    .path { fill: none; stroke-width: 1.6; opacity: 0.75; }
    .thin { fill: none; stroke: var(--accent); opacity: 0.35; }
    .natal { stroke: var(--gold); stroke-dasharray: 4 5; opacity: 0.6; }
    .sun { fill: var(--gold); }
    .earth { fill: var(--accent); }
    .dark { fill: var(--bg-2); stroke: var(--line-strong); }
    .lit { fill: #e9e2d2; }
  `,
})
export class MiniOrbit implements OnDestroy {
  readonly event = input.required<DEvent>();
  private readonly api = inject(Api);
  private readonly store = inject(Store);
  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('svg');
  protected readonly scene = computed(() => STORY_SCENES[this.event().rule] ?? 'loop');
  private readonly body = computed(() => { const s = this.event().subjects; return s['transitBody'] ?? s['body']?.split(',')[0] ?? s['bodyA'] ?? 'sun'; });
  private readonly bodyB = computed(() => this.event().subjects['bodyB'] ?? 'sun');
  protected readonly crowd = computed(() => (this.event().subjects['body'] ?? 'mercury,venus,mars,jupiter,saturn').split(',').slice(0, 7));
  protected readonly sunUrl = bodyUrl('sun');
  protected readonly color = computed(() => PLANET_COLORS[this.body()] ?? '#fff');
  protected readonly colorB = computed(() => PLANET_COLORS[this.bodyB()] ?? '#fff');
  protected readonly icon = computed(() => bodyUrl(this.body()));
  protected readonly iconB = computed(() => bodyUrl(this.bodyB()));
  private readonly path = signal<PathPoint[]>([]);
  private readonly pathB = signal<PathPoint[]>([]);
  private raf = 0;
  private visible = false;
  private t = 0;
  private last = 0;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly watcher = new IntersectionObserver((list) => {
    this.visible = list[list.length - 1].isIntersecting;
    if (this.visible) this.start();
  });

  /** Longitudes unwrapped, with the latitude, fitted to the box. */
  private readonly fit = computed(() => {
    const a = unwrap(this.path());
    const b = this.scene() === 'pair' ? near(unwrap(this.pathB()), a) : [];
    const all = [...a, ...b, ...(this.natalLon() !== null && this.scene() === 'loop' ? [this.natalLon()!] : [])];
    const [lo, hi] = [Math.min(...all), Math.max(...all)];
    const y = (v: number) => 14 + (1 - (v - lo) / Math.max(0.001, hi - lo)) * (H - 28);
    const pts = (l: number[]) => l.map((v, i) => [12 + (i / Math.max(1, l.length - 1)) * (W - 24), y(v)] as [number, number]);
    return { a: pts(a), b: pts(b), y };
  });
  private readonly natalLon = computed(() => {
    const s = this.event().subjects;
    const natal = this.store.moment()?.natal.find((n) => n.id === s['natalPoint']);
    const a = unwrap(this.path());
    const angle = ASPECTS[s['aspect']];
    if (!natal || angle === undefined || !a.length) return null;
    // Where the body must be for the aspect: on one side or the other, the one it passes by.
    const mid = a[Math.floor(a.length / 2)];
    return [natal.longitude + angle, natal.longitude - angle].map((v) => near([v], a)[0]).sort((x, y) => Math.abs(x - mid) - Math.abs(y - mid))[0];
  });
  protected readonly natalY = computed(() => (this.natalLon() === null || !this.path().length ? null : this.fit().y(this.natalLon()!)));
  protected readonly line = computed(() => this.fit().a.map((p) => p.join(',')).join(' '));
  protected readonly lineB = computed(() => this.fit().b.map((p) => p.join(',')).join(' '));

  constructor() {
    effect(() => {
      const e = this.event();
      const scene = this.scene();
      untracked(() => {
        if (['eclipse', 'phase', 'crowd'].includes(scene)) return;
        const pad = Math.max(20 * 86400000, (+new Date(e.end) - +new Date(e.start)) * 0.15);
        const [from, to] = [new Date(+new Date(e.start) - pad).toISOString(), new Date(+new Date(e.end) + pad).toISOString()];
        this.api.path(this.body(), from, to, 80).then((p) => this.path.set(p)).catch(() => undefined);
        if (scene === 'pair') this.api.path(this.bodyB(), from, to, 80).then((p) => this.pathB.set(p)).catch(() => undefined);
      });
    });
    effect(() => {
      this.watcher.observe(this.svg().nativeElement);
      this.path();
      this.pathB();
      untracked(() => requestAnimationFrame(() => this.paint()));
    });
  }

  ngOnDestroy(): void {
    this.watcher.disconnect();
    cancelAnimationFrame(this.raf);
  }

  private start(): void {
    cancelAnimationFrame(this.raf);
    this.last = performance.now();
    const step = (now: number) => {
      this.t = (this.t + (now - this.last) / 9000) % 1;
      this.last = now;
      this.paint();
      if (this.visible && !this.still) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  protected url(b: string): string {
    return bodyUrl(b);
  }

  protected helio(k: 'helio' | 'earth'): string {
    return this.path().map((p) => this.flat(p[k]).join(',')).join(' ');
  }
  /** Around the Sun, distance by square root: the inner planets and Pluto fit the same box. */
  private flat(v: [number, number] | null): [number, number] {
    if (!v) return [W / 2, H / 2];
    const far = Math.max(1, ...this.path().map((p) => Math.hypot(...(p.helio ?? [1, 0]))));
    const r = Math.hypot(...v);
    const k = (Math.sqrt(r / far) * (H / 2 - 12)) / Math.max(1e-6, r);
    return [W / 2 + v[0] * k, H / 2 - v[1] * k];
  }

  private paint(): void {
    const el = this.svg().nativeElement;
    const set = (sel: string, attrs: Record<string, number | string>) => {
      const n = el.querySelector(sel);
      if (n) for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    };
    const put = (sel: string, p: [number, number] | undefined, half: number) => p && set(sel, { x: p[0] - half, y: p[1] - half });
    const u = this.still ? 0.5 : this.t;
    const at = <T>(l: T[]) => l[Math.min(l.length - 1, Math.floor(u * l.length))];
    switch (this.scene()) {
      case 'loop': put('[data-dot]', at(this.fit().a), 13); break;
      case 'pair': put('[data-dot]', at(this.fit().a), 11); put('[data-dot2]', at(this.fit().b), 11); break;
      case 'orbit': {
        const p = at(this.path());
        if (!p) return;
        const [a, b] = [this.flat(p.earth), this.flat(p.helio)];
        set('[data-earth]', { cx: a[0], cy: a[1] });
        put('[data-dot]', b, 10);
        set('[data-sight]', { x1: a[0], y1: a[1], x2: a[0] + (b[0] - a[0]) * 1.6, y2: a[1] + (b[1] - a[1]) * 1.6 });
        break;
      }
      case 'eclipse': set('[data-moon]', { cx: 120 + (u - 0.5) * 150 }); break;
      case 'phase': {
        const ph = this.event().rule === 'new-moon' ? u * 0.5 : u;
        const k = Math.cos(ph * 2 * Math.PI) * 34;
        const right = ph < 0.5;
        set('[data-lit]', { d: `M120 26 A34 34 0 0 ${right ? 1 : 0} 120 94 A${Math.abs(k)} 34 0 0 ${(k > 0) === right ? 0 : 1} 120 26` });
        break;
      }
      case 'crowd': el.querySelectorAll('[data-c]').forEach((n, i) => n.setAttribute('y', String(46 + Math.sin(u * 2 * Math.PI + i) * 8))); break;
    }
  }
}

function unwrap(path: PathPoint[]): number[] {
  const out: number[] = [];
  for (const p of path) {
    const prev = out[out.length - 1];
    out.push(prev === undefined ? p.lon : prev + ((((p.lon - prev + 540) % 360) + 360) % 360) - 180);
  }
  return out;
}
/** The same angles on the turn closest to others. */
function near(list: number[], to: number[]): number[] {
  if (!list.length || !to.length) return list;
  const k = Math.round((to[Math.floor(to.length / 2)] - list[Math.floor(list.length / 2)]) / 360) * 360;
  return list.map((v) => v + k);
}
