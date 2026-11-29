import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { I18n, TPipe } from '../core/i18n';

const DAY_W = 40;
const DAY = 86400000;
/** Local days counted from a fixed noon, so summer time never moves a day. */
const ORIGIN = new Date(2000, 0, 1, 12);
const indexOf = (d: Date) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime() - ORIGIN.getTime()) / DAY);
const dayAt = (i: number) => new Date(ORIGIN.getFullYear(), ORIGIN.getMonth(), ORIGIN.getDate() + i, 12);

/** A ribbon of days: drag it and the date changes day by day; a click goes to a day; arrows and wheel too. */
@Component({
  selector: 'app-day-strip',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #box class="ds" tabindex="0" role="slider" [attr.aria-label]="'instant.strip' | t" [attr.aria-valuenow]="center()" [attr.aria-valuetext]="label()"
      (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="up($event)" (wheel)="wheel($event)"
      (keydown.arrowLeft)="step(-1, $event)" (keydown.arrowRight)="step(1, $event)" (keydown.pageUp)="step(-30, $event)" (keydown.pageDown)="step(30, $event)">
      @for (d of days(); track d.i) {
        <span class="ds-day" [class.on]="d.i === center()" [class.today]="d.today" [class.rest]="d.rest" [class.first]="d.first" [style.transform]="'translateX(' + d.x + 'px)'">
          <i>{{ d.month }}</i><b>{{ d.n }}</b><small>{{ d.w }}</small>
        </span>
      }
      <u class="ds-mark"></u>
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .ds { position: relative; height: 74px; overflow: hidden; touch-action: none; cursor: grab; user-select: none; border-radius: 14px; background: var(--bg-2);
      -webkit-mask-image: linear-gradient(to right, transparent, #000 14%, #000 86%, transparent); mask-image: linear-gradient(to right, transparent, #000 14%, #000 86%, transparent); }
    .ds:active { cursor: grabbing; }
    .ds-day { position: absolute; left: 50%; top: 0; width: 40px; margin-left: -20px; height: 100%; display: grid; grid-template-rows: 20px 28px 18px; justify-items: center; align-items: center; padding: 4px 0; color: var(--muted); }
    .ds-day i { font: 500 11px var(--font-ui); color: var(--gold); white-space: nowrap; }
    .ds-day b { font: 500 16px var(--font-mono); }
    .ds-day small { font: 500 11px var(--font-ui); color: var(--faint); }
    .ds-day.rest b { color: var(--faint); }
    .ds-day.today b { color: var(--gold); }
    .ds-day.on b { color: var(--white); font-weight: 600; }
    .ds-day.first::before { content: ''; position: absolute; left: 0; top: 24px; bottom: 10px; width: 1px; background: var(--line-strong); }
    .ds-mark { position: absolute; left: 50%; top: 23px; width: 38px; height: 30px; margin-left: -19px; border: 1.5px solid var(--primary); border-radius: 9px; pointer-events: none; }
  `,
})
export class DayStrip implements OnDestroy {
  private readonly i18n = inject(I18n);
  readonly date = input.required<Date>();
  /** A new day, while dragging. The hour is the caller's. */
  readonly pick = output<Date>();
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  /** The day under the mark, with its fraction. */
  private readonly pos = signal(indexOf(new Date()));
  protected readonly center = computed(() => Math.round(this.pos()));
  protected readonly label = computed(() => this.i18n.date(dayAt(this.center()), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  protected readonly days = computed(() => {
    const p = this.pos();
    const c = Math.round(p);
    const now = indexOf(new Date());
    return Array.from({ length: 31 }, (_, k) => {
      const i = c - 15 + k;
      const d = dayAt(i);
      const first = d.getDate() === 1;
      return {
        i, x: (i - p) * DAY_W, n: d.getDate(), w: this.i18n.date(d, { weekday: 'short' }).slice(0, 3), first, today: i === now, rest: d.getDay() % 6 === 0,
        month: first ? this.i18n.date(d, d.getMonth() === 0 ? { month: 'short', year: 'numeric' } : { month: 'short' }) : '',
      };
    });
  });
  private drag: { x: number; pos: number; moved: boolean; last: number; t: number; v: number } | null = null;
  private raf = 0;
  private told = indexOf(new Date());

  constructor() {
    effect(() => {
      const i = indexOf(this.date());
      untracked(() => {
        // Ours coming back (perhaps late, while still dragging) changes nothing.
        if (this.drag || this.raf || i === this.told) return;
        this.told = i;
        this.pos.set(i);
      });
    });
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.raf);
  }

  private set(pos: number): void {
    this.pos.set(pos);
    const i = Math.round(pos);
    if (i === this.told) return;
    this.told = i;
    this.pick.emit(dayAt(i));
  }

  protected down(e: PointerEvent): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.box().nativeElement.setPointerCapture(e.pointerId);
    this.drag = { x: e.clientX, pos: this.pos(), moved: false, last: e.clientX, t: e.timeStamp, v: 0 };
  }

  protected move(e: PointerEvent): void {
    const d = this.drag;
    if (!d) return;
    if (Math.abs(e.clientX - d.x) > 4) d.moved = true;
    const dt = Math.max(1, e.timeStamp - d.t);
    d.v = d.v * 0.6 + ((d.last - e.clientX) / dt) * 0.4;
    d.last = e.clientX;
    d.t = e.timeStamp;
    if (d.moved) this.set(d.pos + (d.x - e.clientX) / DAY_W);
  }

  protected up(e: PointerEvent): void {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    let to = this.pos();
    if (!d.moved && e.type === 'pointerup') {
      const r = this.box().nativeElement.getBoundingClientRect();
      to = this.pos() + (e.clientX - r.left - r.width / 2) / DAY_W;
    } else if (e.timeStamp - d.t < 80) to += Math.max(-12, Math.min(12, (d.v * 180) / DAY_W));
    this.glide(Math.round(to));
  }

  /** Rests on a whole day. */
  private glide(to: number): void {
    const go = () => {
      const left = to - this.pos();
      if (Math.abs(left) < 0.02) {
        this.raf = 0;
        this.set(to);
        return;
      }
      this.set(this.pos() + left * 0.22);
      this.raf = requestAnimationFrame(go);
    };
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(go);
  }

  protected wheel(e: WheelEvent): void {
    e.preventDefault();
    this.glide(Math.round(this.pos() + Math.sign(Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY)));
  }

  protected step(n: number, e: Event): void {
    e.preventDefault();
    this.glide(Math.round(this.pos()) + n);
  }
}
