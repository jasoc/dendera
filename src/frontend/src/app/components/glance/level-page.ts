import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { I18n, TPipe } from '../../core/i18n';
import { GlanceDoc, ThemeView } from '../../core/models';
import { LEVELS, Nav } from '../../core/nav';
import { Icon } from '../icon';
import { levelLabel } from './board';
import { GlanceText } from './glance-text';
import { LevelIcon } from './level-icon';
import { MiniOrbit } from './mini-orbit';

/** One level (or one story) on its own: its text with the versions, the one before and after, the events it tells. */
@Component({
  selector: 'app-level-page',
  imports: [GlanceText, LevelIcon, MiniOrbit, Icon, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header>
      @if (kind() !== 'story') {
        <button type="button" [disabled]="!period()?.previous" (click)="step(period()?.previous)" [attr.aria-label]="'glance.previous' | t"><app-icon name="chevron_left" [size]="22" /></button>
        <app-level-icon [kind]="kind()" />
        <div><b>{{ 'glance.level.' + kind() | t }}</b><small>{{ label() }}</small></div>
        <button type="button" [disabled]="!period()?.next" (click)="step(period()?.next)" [attr.aria-label]="'glance.next' | t"><app-icon name="chevron_right" [size]="22" /></button>
      } @else if (story(); as s) {
        <div><b>{{ s.title }}</b><small>{{ i18n.date(s.start) }} → {{ i18n.date(s.end) }}</small></div>
      }
    </header>
    @if (story(); as s) { <app-mini-orbit class="lp-scene" [event]="s.members[0]" /> }
    <app-glance-text [kind]="kind()" [subject]="subject()" [version]="version()" [fallback]="story()?.title ?? ('glance.empty' | t)" (loaded)="doc.set($event)" (choose)="nav.adjust({ v: $event })" />
    @if (events().length) {
      <h4>{{ 'glance.cited' | t }}</h4>
      <div class="lp-events">
        @for (e of events(); track e.key) {
          <button type="button" (click)="nav.go(['eventi', e.key])"><b>{{ e.title }}</b><small>{{ i18n.date(e.start) }} → {{ i18n.date(e.end) }}</small></button>
        }
      </div>
    }
  `,
  styles: `
    :host { display: grid; gap: 14px; align-content: start; max-width: 760px; }
    header { display: flex; align-items: center; gap: 12px; }
    header div { display: grid; flex: 1; }
    header b { font-size: 17px; }
    button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; min-height: 44px; min-width: 44px; }
    button:disabled { opacity: 0.25; cursor: default; }
    b { color: var(--white); font-weight: 600; }
    small { color: var(--muted); font-size: 12.5px; }
    .lp-scene { max-width: 420px; }
    app-glance-text { font-size: 15.5px; line-height: 1.65; }
    app-glance-text ::ng-deep h3 { font: var(--title-weight) 22px/1.4 var(--font-title); }
    h4 { margin: 8px 0 0; font: var(--title-weight) 13px var(--font-title); color: var(--muted); }
    .lp-events { display: grid; }
    .lp-events button { display: grid; text-align: left; padding: 8px 4px; border-top: 1px solid var(--line); }
    .lp-events button:hover b { color: var(--accent); }
  `,
})
export class LevelPage {
  protected readonly nav = inject(Nav);
  protected readonly i18n = inject(I18n);
  readonly kind = input.required<string>();
  readonly subject = input.required<string>();
  readonly story = input<ThemeView | null>(null);
  protected readonly doc = signal<GlanceDoc | null>(null);
  protected readonly version = computed(() => Number(this.nav.place().query['v']) || null);
  protected readonly period = computed(() => { const d = this.doc(); return d?.kind === this.kind() ? d.period : null; });
  protected readonly label = computed(() => { const p = this.period(); return p ? levelLabel(p, this.i18n) : ''; });
  protected readonly events = computed(() => {
    const told = this.doc()?.events ?? [];
    return told.length ? told : (this.story()?.members ?? []);
  });

  protected step(subject: string | null | undefined): void {
    if (subject) this.nav.go(['oggi', LEVELS.find((l) => l.kind === this.kind())!.path, subject]);
  }
}
