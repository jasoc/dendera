import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { I18n, TPipe } from '../../core/i18n';
import { Freshness, GlanceVersion } from '../../core/models';

/** Which version of a text is shown, whether it still says what happens, and the button that writes a new one. */
@Component({
  selector: 'app-version-picker',
  imports: [TPipe, MatButtonModule, MatMenuModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (current(); as c) {
      <button type="button" class="vp-label" [matMenuTriggerFor]="menu" [disabled]="versions().length < 2">{{ label(c) }}</button>
      <mat-menu #menu="matMenu">
        @for (v of versions(); track v.number) { <button mat-menu-item type="button" (click)="choose.emit(v.number)">{{ label(v) }}</button> }
      </mat-menu>
    }
    @if (freshness()?.state === 'stale') {
      <span class="vp-stale">{{ (freshness()!.past ? 'version.different' : 'version.stale') | t }}</span>
    }
    @if (enabled()) {
      <button type="button" matButton="tonal" class="small" (click)="rewrite.emit()" [disabled]="busy()">
        {{ (busy() ? 'home.aiBusy' : current() ? 'version.redo' : 'home.aiAsk') | t }}
      </button>
    }
    @if (freshness()?.state === 'stale') {
      <ul class="vp-why">@for (r of freshness()!.reasons; track $index) { <li>{{ r }}</li> }</ul>
    }
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 10px; }
    .vp-label { background: none; border: 0; padding: 4px 0; min-height: 32px; color: var(--faint); font: 500 12px var(--font-ui); cursor: pointer; }
    .vp-label:not(:disabled) { text-decoration: underline dotted; text-underline-offset: 3px; }
    .vp-stale { color: var(--gold); font: 600 12px var(--font-ui); }
    .vp-why { flex-basis: 100%; margin: 0; padding-left: 18px; color: var(--muted); font-size: 12.5px; }
  `,
})
export class VersionPicker {
  private readonly i18n = inject(I18n);
  readonly versions = input<GlanceVersion[]>([]);
  readonly shown = input<number | null>(null);
  readonly freshness = input<Freshness | null>(null);
  readonly enabled = input(false);
  readonly busy = input(false);
  readonly choose = output<number>();
  readonly rewrite = output<void>();

  protected readonly current = computed(() => this.versions().find((v) => v.number === this.shown()) ?? null);

  protected label(v: GlanceVersion): string {
    const d = new Date(v.createdAt);
    const today = new Date().toDateString() === d.toDateString();
    const day = today ? this.i18n.t('version.today') : this.i18n.date(d, { day: 'numeric', month: 'short' });
    return `v${v.number} · ${day} ${this.i18n.date(d, { hour: '2-digit', minute: '2-digit' })}${v.trigger === 'mock' ? ' · ' + this.i18n.t('version.mock') : ''}`;
  }
}
