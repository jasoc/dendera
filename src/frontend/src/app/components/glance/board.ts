import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api';
import { I18n, TPipe } from '../../core/i18n';
import { GlanceLevel, ThemeView } from '../../core/models';
import { LEVELS, Nav } from '../../core/nav';
import { Store } from '../../core/store';
import { GlanceText } from './glance-text';
import { LevelIcon } from './level-icon';
import { MiniOrbit } from './mini-orbit';

/** The levels around the instant: the day big, the wider ones small, then the long stories. */
@Component({
  selector: 'app-glance-board',
  imports: [GlanceText, LevelIcon, MiniOrbit, TPipe, MatButtonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (day(); as d) {
      <article class="gb-day d-corners">
        <p class="d-label">{{ 'glance.level.day' | t }} · {{ dayLabel() }}</p>
        <app-glance-text kind="day" [subject]="d.subject" [fallback]="fallback()" />
        <button type="button" class="gb-open" (click)="open(d)">{{ 'glance.open' | t }}</button>
        @if (!enabled()) { <a routerLink="/profilo" matButton="tonal">{{ 'home.aiSetup' | t }}</a> }
      </article>
    }
    <div class="gb-levels">
      @for (l of wider(); track l.kind) {
        <button type="button" class="gb-level" (click)="open(l)">
          <app-level-icon [kind]="l.kind" />
          <span><b>{{ 'glance.level.' + l.kind | t }}</b><small>{{ span(l) }}</small><em>{{ l.headline ?? ('glance.empty' | t) }}</em></span>
        </button>
      }
    </div>
    <div class="gb-stories">
      @for (s of stories(); track s.id) {
        <button type="button" class="gb-story" (click)="nav.go(['oggi', 'storia', s.id])">
          <app-mini-orbit [event]="s.members[0]" />
          <small>{{ 'glance.story' | t }} · {{ month(s.start) }} – {{ month(s.end) }}</small>
          <b>{{ s.narration?.headline ?? s.title }}</b>
        </button>
      }
    </div>
  `,
  styles: `
    :host { display: grid; gap: 16px; align-content: start; }
    button { font: inherit; color: inherit; text-align: left; cursor: pointer; }
    .gb-day { padding: 18px; background-color: var(--surface-raised); display: grid; gap: 6px; }
    .gb-day ::ng-deep h3 { font: 600 clamp(19px, 2vw, 24px)/1.35 var(--font-ui); text-wrap: balance; }
    .gb-open { border: 0; background: none; color: var(--accent); padding: 8px 0; min-height: 40px; justify-self: start; }
    .gb-levels { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 10px; }
    .gb-level { display: flex; gap: 12px; align-items: center; min-height: 84px; padding: 10px 14px; border: 1px solid var(--line); border-radius: var(--r-m); background: var(--surface); }
    .gb-level:hover, .gb-story:hover { border-color: var(--accent); }
    .gb-level span { display: grid; gap: 2px; min-width: 0; }
    b { color: var(--white); font-weight: 600; }
    small { color: var(--faint); font-size: 12px; }
    em { font-style: normal; color: var(--muted); font-size: 13px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .gb-stories { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; }
    .gb-story { display: grid; gap: 6px; align-content: start; padding: 8px 14px 14px; border: 1px solid var(--line); border-radius: var(--r-m); background: var(--surface); }
    .gb-story b { line-height: 1.4; }
  `,
})
export class GlanceBoard {
  private readonly api = inject(Api);
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);
  protected readonly nav = inject(Nav);
  readonly stories = input<ThemeView[]>([]);
  readonly fallback = input('');
  protected readonly levels = signal<GlanceLevel[]>([]);
  protected readonly enabled = signal(true);
  protected readonly day = computed(() => this.levels().find((l) => l.kind === 'day') ?? null);
  protected readonly wider = computed(() => this.levels().filter((l) => l.kind !== 'day'));
  protected readonly dayLabel = computed(() => this.i18n.date(`${this.day()?.subject}T12:00:00`, { weekday: 'long', day: 'numeric', month: 'long' }));
  private readonly date = computed(() => this.store.instant().toDateString());

  constructor() {
    effect(() => {
      const id = this.store.profile()?.id;
      this.date();
      this.nav.url();
      untracked(() => {
        if (id) this.api.glanceBoard(id, this.store.instant().toISOString()).then((b) => { this.levels.set(b.levels); this.enabled.set(b.enabled); }).catch(() => undefined);
      });
    });
  }

  protected open(l: GlanceLevel): void {
    this.nav.go(['oggi', LEVELS.find((x) => x.kind === l.kind)!.path, l.subject]);
  }
  protected month(d: string): string {
    return this.i18n.date(d, { month: 'short', year: 'numeric' });
  }
  protected span(l: GlanceLevel): string {
    return levelLabel(l, this.i18n);
  }
}

/** "24–30 nov", "novembre 2026", "2026", "2019–2026". */
export function levelLabel(l: { kind: string; from: string; to: string }, i18n: I18n): string {
  const from = new Date(`${l.from}T12:00:00`);
  const last = new Date(+new Date(`${l.to}T12:00:00`) - 86400000);
  switch (l.kind) {
    case 'day': return i18n.date(from, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    case 'week': return `${i18n.date(from, { day: 'numeric', month: 'short' })} – ${i18n.date(last, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    case 'month': return i18n.date(from, { month: 'long', year: 'numeric' });
    case 'year': return String(from.getFullYear());
    case 'chapter': return `${from.getFullYear()}–${last.getFullYear()}`;
    default: return '';
  }
}
