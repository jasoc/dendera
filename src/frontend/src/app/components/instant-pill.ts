import { ChangeDetectionStrategy, Component, ElementRef, HostListener, OnDestroy, computed, inject, input, signal } from '@angular/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { I18n, TPipe } from '../core/i18n';
import { Store } from '../core/store';
import { DayStrip } from './day-strip';
import { Icon } from './icon';

/**
 * The instant being looked at, shared by every page. The pill never changes width: the arrows stay where they are, loading
 * is a line inside it, missing sources a dot. Its panel holds the draggable strip of days, the calendar, the hour, playback.
 */
@Component({
  selector: 'app-instant',
  imports: [TPipe, Icon, DayStrip, MatDatepickerModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!inline()) {
      <div class="ip-pill">
        <button type="button" class="ip-arrow" (click)="shift(-1)" [attr.aria-label]="'home.prevDay' | t"><app-icon name="chevron_left" [size]="20" /></button>
        <button type="button" class="ip-date" (click)="open.set(!open())" [attr.aria-expanded]="open()" [attr.aria-label]="'home.instant' | t">
          <b>{{ dateLabel() }}</b><span>{{ store.at() ? timeValue() : ('home.now' | t) }}</span>
          @if (uncovered().length) { <i class="ip-dot" [title]="'home.uncovered' | t"></i> }
        </button>
        <button type="button" class="ip-arrow" (click)="shift(1)" [attr.aria-label]="'home.nextDay' | t"><app-icon name="chevron_right" [size]="20" /></button>
        <u class="ip-load" [class.on]="store.momentLoading()"></u>
      </div>
    }
    @if (inline() || open()) {
      <div class="ip-panel" [class.inline]="inline()">
        @if (inline()) { <p class="ip-title">{{ longLabel() }}</p> }
        <app-day-strip [date]="store.instant()" (pick)="pickDay($event)" />
        <div class="ip-row">
          <button type="button" (click)="shift(-1)" [attr.aria-label]="'home.prevDay' | t"><app-icon name="chevron_left" [size]="20" /></button>
          <input type="time" [value]="timeValue()" (change)="setTime($any($event.target).value)" [attr.aria-label]="'home.instantTime' | t" />
          <button type="button" [class.on]="playing()" (click)="toggle()" [attr.aria-label]="'home.play' | t"><app-icon [name]="playing() ? 'pause' : 'play_arrow'" [size]="20" /></button>
          <button type="button" class="ip-step" (click)="stepDays.set(stepDays() === 1 ? 7 : stepDays() === 7 ? 30 : 1)">{{ 'home.playStep' | t: { n: stepDays() } }}</button>
          <button type="button" class="ip-now" [class.on]="!store.at()" (click)="store.at.set(null)">{{ 'home.now' | t }}</button>
          <button type="button" [class.on]="calendar()" (click)="calendar.set(!calendar())" [attr.aria-label]="'instant.calendar' | t"><app-icon name="calendar_month" [size]="20" /></button>
          <button type="button" (click)="shift(1)" [attr.aria-label]="'home.nextDay' | t"><app-icon name="chevron_right" [size]="20" /></button>
        </div>
        @if (calendar()) { <mat-calendar [startAt]="store.instant()" [selected]="store.instant()" (selectedChange)="pickDay($event)" /> }
        @if (uncovered().length) { <p class="ip-miss"><b>{{ 'home.uncovered' | t }}:</b> {{ uncovered().join(', ') }}</p> }
      </div>
    }
  `,
  styles: `
    :host { display: block; position: relative; }
    button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
    .ip-pill { position: relative; display: grid; grid-template-columns: 36px 196px 36px; height: 40px; border: 1px solid var(--line-strong); border-radius: 999px; background: var(--surface-solid); overflow: hidden; }
    .ip-arrow { display: grid; place-items: center; color: var(--muted); }
    .ip-arrow:hover, .ip-date:hover { background: var(--accent-soft); color: var(--text); }
    .ip-date { position: relative; display: flex; align-items: center; justify-content: center; gap: 9px; white-space: nowrap; overflow: hidden; }
    .ip-date b { font: 500 13px var(--font-ui); color: var(--white); }
    .ip-date span { font: 500 12px var(--font-mono); color: var(--accent); }
    .ip-dot { position: absolute; right: 6px; top: 8px; width: 6px; height: 6px; border-radius: 50%; background: var(--warn); }
    .ip-load { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; overflow: hidden; pointer-events: none; }
    .ip-load.on::after { content: ''; position: absolute; inset: 0; background: linear-gradient(to right, transparent, var(--accent), transparent); animation: ip-run 1s linear infinite; }
    @keyframes ip-run { from { transform: translateX(-100%); } to { transform: translateX(100%); } }
    .ip-panel { position: absolute; top: calc(100% + 8px); right: 0; width: 400px; max-width: 94vw; z-index: 30; display: grid; gap: 12px; padding: 14px; background: var(--surface-solid); border: 1px solid var(--line-strong); border-radius: 20px; }
    .ip-panel.inline { position: static; width: 100%; max-width: none; padding: 0; border: 0; border-radius: 0; }
    .ip-title { margin: 0; text-align: center; font: 600 17px var(--font-ui); color: var(--white); }
    .ip-title::first-letter { text-transform: uppercase; }
    .ip-row { display: grid; grid-template-columns: 40px 96px 40px 48px 1fr 40px 40px; align-items: center; gap: 4px; }
    .ip-row button { display: grid; place-items: center; min-height: 44px; border-radius: 12px; color: var(--muted); font: 500 13px var(--font-ui); padding: 0; }
    .ip-row button:hover { background: var(--accent-soft); color: var(--text); }
    .ip-row button.on { color: var(--primary); background: var(--primary-soft); }
    .ip-row input { width: 100%; min-width: 0; padding: 8px 6px; font: 500 13px var(--font-mono); }
    .ip-step { font-family: var(--font-mono) !important; font-size: 12px !important; }
    mat-calendar { max-width: 340px; margin: 0 auto; }
    .ip-miss { margin: 0; font-size: 12.5px; color: var(--muted); line-height: 1.5; }
    .ip-miss b { color: var(--warn); font-weight: 600; }
    @media (max-width: 420px) { .ip-row { grid-template-columns: 36px 88px 36px 42px 1fr 36px 36px; gap: 2px; } }
  `,
})
export class InstantPill implements OnDestroy {
  /** The panel alone, in a phone's sheet. */
  readonly inline = input(false);
  protected readonly store = inject(Store);
  private readonly i18n = inject(I18n);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly open = signal(false);
  protected readonly calendar = signal(false);
  protected readonly dateLabel = computed(() => this.i18n.date(this.store.instant(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }));
  protected readonly longLabel = computed(() => this.i18n.date(this.store.instant(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  protected readonly timeValue = computed(() => {
    const d = this.store.instant();
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  protected readonly uncovered = computed(() =>
    (this.store.moment()?.coverage ?? []).filter((c) => c.status === 'none').map((c) => this.store.influenceById().get(c.influence)?.name ?? c.influence));
  /** Playback: the instant moves forward by itself, a step every ~0.7 s once the previous moment has arrived. */
  protected readonly playing = signal(false);
  protected readonly stepDays = signal(1);
  private timer = 0;

  @HostListener('document:pointerdown', ['$event'])
  protected outside(e: Event): void {
    if (this.open() && !e.composedPath().includes(this.host)) this.open.set(false);
  }
  @HostListener('document:keydown.escape')
  protected escape(): void {
    this.open.set(false);
  }

  protected pickDay(d: Date | null): void {
    if (!d) return;
    const t = new Date(this.store.instant());
    t.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    this.store.at.set(t);
  }

  protected toggle(): void {
    this.playing.set(!this.playing());
    clearInterval(this.timer);
    if (this.playing()) this.timer = window.setInterval(() => {
      if (!this.store.momentLoading()) this.shift(this.stepDays());
    }, 700);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  protected shift(days: number): void {
    const t = new Date(this.store.instant());
    t.setDate(t.getDate() + days);
    this.store.at.set(t);
  }

  protected setTime(v: string): void {
    if (!v) return;
    const [h, min] = v.split(':').map(Number);
    const t = new Date(this.store.instant());
    t.setHours(h, min, 0, 0);
    this.store.at.set(t);
  }
}

const pad = (x: number) => String(x).padStart(2, '0');
