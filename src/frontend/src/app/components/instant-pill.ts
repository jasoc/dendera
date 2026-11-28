import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { Store } from '../core/store';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { I18n, TPipe } from '../core/i18n';
import { Icon } from './icon';

/**
 * The instant being looked at, shared by every page: any date and time (1945, 2088…), a day back or forward, and
 * "Adesso" to follow the clock. Says which sources cannot answer for the chosen date.
 */
@Component({
  selector: 'app-instant',
  imports: [TPipe, Icon, MatButtonModule, MatDatepickerModule, MatTooltipModule, MatMenuModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pill glass">
      <button matIconButton (click)="shift(-1)" [attr.aria-label]="'home.prevDay' | t" [matTooltip]="'home.prevDay' | t"><app-icon name="chevron_left" [size]="18" /></button>
      <input class="dp-anchor" [matDatepicker]="dp" [value]="store.instant()" (dateChange)="pickDate($event.value)" tabindex="-1" aria-hidden="true" />
      <button matButton class="date" (click)="dp.open()" [attr.aria-label]="'home.instant' | t">{{ dateLabel() }}</button>
      <mat-datepicker #dp />
      <input type="time" [value]="timeValue()" (change)="setTime($any($event.target).value)" [attr.aria-label]="'home.instantTime' | t" />
      <button matIconButton (click)="shift(1)" [attr.aria-label]="'home.nextDay' | t" [matTooltip]="'home.nextDay' | t"><app-icon name="chevron_right" [size]="18" /></button>
      <button matIconButton [class.playing]="playing()" (click)="toggle()" [attr.aria-label]="'home.play' | t" [matTooltip]="'home.play' | t"><app-icon [name]="playing() ? 'pause' : 'play_arrow'" [size]="18" /></button>
      <button type="button" class="speed" (click)="stepDays.set(stepDays() === 1 ? 7 : stepDays() === 7 ? 30 : 1)">{{ 'home.playStep' | t: { n: stepDays() } }}</button>
      <span class="sep"></span>
      <button [matButton]="store.at() ? 'text' : 'tonal'" class="now" (click)="store.at.set(null)">{{ 'home.now' | t }}</button>
      @if (store.momentLoading()) { <span class="spin" aria-hidden="true"></span> }
      @if (uncovered().length) {
        <button matIconButton class="warn" [matMenuTriggerFor]="cover" [attr.aria-label]="'home.uncovered' | t" [matTooltip]="'home.uncovered' | t"><app-icon name="warning" [size]="18" /></button>
      }
      <mat-menu #cover="matMenu" class="schools-menu">
        <div class="cover" (click)="$event.stopPropagation()">
          <b>{{ 'home.uncovered' | t }}</b>
          @for (name of uncovered(); track name) { <span>{{ name }}</span> }
        </div>
      </mat-menu>
    </div>
  `,
  styles: `
    :host { display: inline-grid; gap: 6px; justify-items: start; }
    .dp-anchor { width: 0; height: 0; padding: 0; border: 0; opacity: 0; position: absolute; }
    .date { font-family: var(--font-mono); }
    .pill { display: inline-flex; align-items: center; gap: 2px; padding: 4px; border-radius: 999px; box-shadow: none; }
    input { background: transparent; border: 0; padding: 6px 6px; font: 500 13px var(--font-mono); color: var(--text); width: auto; }
    input[type='time'] { width: 92px; }
    .step { display: inline-flex; background: transparent; border: 0; color: var(--muted); border-radius: 999px; padding: 6px; cursor: pointer; }
    .step:hover { color: var(--text); background: rgba(242, 232, 210, 0.08); }
    .sep { width: 1px; align-self: stretch; margin: 6px 4px; background: var(--line-strong); }
    .playing { color: var(--accent); }
    .speed { font: 11px var(--font-mono); color: var(--muted); background: transparent; border: 0; padding: 4px 6px; cursor: pointer; }
    .now { font: 600 12px var(--font-ui); color: var(--muted); background: transparent; border: 0; border-radius: 999px; padding: 6px 12px; cursor: pointer; }
    .now.on { color: var(--accent-ink); background: var(--accent); }
    .spin { width: 14px; height: 14px; margin: 0 8px; border-radius: 50%; border: 2px solid var(--line-strong); border-top-color: var(--accent); animation: spin 0.9s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .warn { color: var(--warn); }
    .cover { display: grid; gap: 5px; padding: 8px 12px; max-width: 280px; font: 13px var(--font-ui); color: var(--muted); }
    .cover b { color: var(--warn); font-weight: 600; }
  `,
})
export class InstantPill implements OnDestroy {
  protected readonly store = inject(Store);
  private readonly i18n = inject(I18n);
  protected readonly dateLabel = computed(() => this.i18n.date(this.store.instant(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }));

  protected pickDate(d: Date | null): void {
    if (!d) return;
    const t = new Date(this.store.instant());
    t.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    this.store.at.set(t);
  }
  /** Playback: the instant moves forward by itself, a step every ~0.7 s once the previous moment has arrived. */
  protected readonly playing = signal(false);
  protected readonly stepDays = signal(1);
  private timer = 0;

  protected toggle(): void {
    this.playing.set(!this.playing());
    clearInterval(this.timer);
    if (this.playing()) this.timer = window.setInterval(() => {
      if (!this.store.momentLoading()) this.store.at.set(new Date(this.store.instant().getTime() + this.stepDays() * 86400000));
    }, 700);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  protected readonly dateValue = computed(() => {
    const d = this.store.instant();
    return `${d.getFullYear().toString().padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  protected readonly timeValue = computed(() => {
    const d = this.store.instant();
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  protected readonly uncovered = computed(() =>
    (this.store.moment()?.coverage ?? []).filter((c) => c.status === 'none').map((c) => this.store.influenceById().get(c.influence)?.name ?? c.influence));

  protected shift(days: number): void {
    this.store.at.set(new Date(this.store.instant().getTime() + days * 86400000));
  }

  protected setDate(v: string): void {
    if (!v) return;
    const [y, m, d] = v.split('-').map(Number);
    const t = new Date(this.store.instant());
    t.setFullYear(y, m - 1, d);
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
