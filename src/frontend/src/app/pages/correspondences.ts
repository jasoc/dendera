import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Glyph } from '../components/glyph';
import { Api } from '../core/api';
import { I18n, TPipe } from '../core/i18n';
import { CorrespondenceDetail, CorrespondenceItem, CorrespondenceReport } from '../core/models';
import { Nav } from '../core/nav';
import { Store } from '../core/store';
import { schoolColor } from '../core/visuals';

/** Chi ci azzecca: what happens to this person, then how the schools did, in sentences; the numbers on request. */
@Component({
  selector: 'app-correspondences',
  imports: [TPipe, Glyph, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      @if (detail(); as d) {
        <header class="d-etched"><p class="d-kicker">{{ d.item.levelName }}</p><h1 class="d-title">{{ d.item.sentence }}</h1></header>
        <details><summary>{{ 'corr.numbers' | t }}</summary><p class="num">{{ numbers(d.item) }}</p></details>
        <h2>{{ 'corr.episodes' | t }}</h2>
        @for (e of d.episodes; track e.from) {
          <article class="ep" [class.hit]="e.hit">
            <a [routerLink]="['/diario', e.from]"><b>{{ span(e.from, e.to) }}</b></a><span>{{ (e.hit ? 'corr.came' : 'corr.didNot') | t }}</span>
            @for (q of e.quotes; track $index) { <p><a [routerLink]="['/diario', q.date]">{{ i18n.date(q.date + 'T12:00:00', { day: 'numeric', month: 'short' }) }}</a> «{{ q.quote }}»</p> }
          </article>
        }
      } @else if (report(); as r) {
        <header class="d-etched"><p class="d-kicker">{{ 'nav.area.diario' | t }}</p><h1 class="d-title">{{ 'nav.chiCiAzzecca' | t }}</h1></header>
        @if (r.days < r.needed) { <p class="muted">{{ 'corr.tooFew' | t: { n: r.days, min: r.needed } }}</p> }
        @else {
          <label class="clean"><input type="checkbox" [checked]="clean()" (change)="toggle()" /> {{ 'corr.clean' | t: { n: r.confounded } }}</label>
          <h2>{{ 'corr.you' | t }}</h2>
          @for (c of shown(); track c.id) {
            <article class="it">
              <a [routerLink]="['/diario', 'chi-ci-azzecca', c.id]" [queryParams]="clean() ? { puliti: 1 } : {}">
                @if (c.school) { <app-glyph [key]="'school:' + c.school" [size]="26" /> } @else { <i class="dot"></i> }
                <span>{{ c.sentence }}</span><em [class]="c.level">{{ c.levelName }}</em>
              </a>
              <details><summary>{{ 'corr.numbers' | t }}</summary><p class="num">{{ numbers(c) }}</p></details>
            </article>
          } @empty { <p class="muted">{{ 'corr.nothing' | t }}</p> }
          @if (r.items.length > limit()) { <button type="button" class="d-btn" (click)="limit.set(99)">{{ 'corr.all' | t: { n: r.items.length } }}</button> }
          <h2>{{ 'corr.schools' | t }}</h2>
          @for (s of r.schools; track s.school) {
            <article class="sc" [style.--c]="color(s.school)"><app-glyph [key]="'school:' + s.school" [size]="34" /><span><b>{{ store.schoolName(s.school) }}</b>{{ s.sentence }}</span>
              <div class="bar"><i [style.width.%]="(s.hits / s.tests) * 100"></i><u [style.left.%]="s.lower * 100" [title]="'corr.lower' | t"></u></div></article>
          } @empty { <p class="muted">{{ 'corr.noSchools' | t }}</p> }
        }
      } @else { <p class="muted">{{ 'common.loading' | t }}</p> }
    </div>
  `,
  styles: `
    .page { max-width: 860px; }
    h2 { margin: 12px 0 0; font: var(--title-weight) 17px var(--font-title); }
    .clean { display: flex; gap: 10px; align-items: center; min-height: 44px; }
    .it { border-top: 1px solid var(--line); padding: 10px 0; display: grid; gap: 4px; }
    .it a { display: flex; gap: 12px; align-items: center; color: var(--text); text-decoration: none; min-height: 44px; line-height: 1.5; }
    .it a:hover span { color: var(--accent); }
    .it span { flex: 1; }
    .dot { width: 26px; height: 2px; background: var(--gold); flex: none; }
    em { font-style: normal; font-size: 12px; color: var(--muted); }
    em.solid { color: var(--gold); }
    em.match { color: var(--accent); }
    summary { cursor: pointer; color: var(--faint); font-size: 12.5px; min-height: 28px; }
    .num { font: 12px/1.7 var(--font-mono); color: var(--muted); margin: 0; }
    .sc { display: grid; grid-template-columns: auto 1fr 200px; gap: 14px; align-items: center; padding: 8px 0; }
    .sc span { display: grid; color: var(--muted); }
    b { color: var(--white); font-weight: 600; }
    .bar { position: relative; height: 8px; border-radius: 4px; background: var(--surface-raised); }
    .bar i { display: block; height: 100%; border-radius: 4px; background: var(--c); }
    .bar u { position: absolute; top: -3px; width: 2px; height: 14px; background: var(--white); }
    .ep { display: grid; gap: 4px; padding: 10px 0 10px 14px; border-left: 2px solid var(--line-strong); }
    .ep.hit { border-left-color: var(--gold); }
    .ep span { color: var(--muted); font-size: 13px; }
    .ep p { margin: 0; }
    @media (max-width: 820px) { .sc { grid-template-columns: auto 1fr; } .bar { grid-column: 1 / -1; } }
  `,
})
export class Correspondences {
  readonly id = input<string>();
  protected readonly store = inject(Store);
  protected readonly i18n = inject(I18n);
  private readonly api = inject(Api);
  private readonly nav = inject(Nav);
  protected readonly report = signal<CorrespondenceReport | null>(null);
  protected readonly detail = signal<CorrespondenceDetail | null>(null);
  protected readonly limit = signal(16);
  protected readonly clean = computed(() => this.nav.place().query['puliti'] === '1');
  protected readonly shown = computed(() => (this.report()?.items ?? []).slice(0, this.limit()));

  constructor() {
    effect(() => {
      const p = this.store.profile()?.id;
      const id = this.id();
      const clean = this.clean();
      untracked(() => {
        this.detail.set(null);
        if (!p) return;
        if (id) this.api.correspondence(p, id, clean).then((d) => { this.detail.set(d); this.nav.leaf.set(`${d.item.codeName} · ${d.item.title}`); }).catch(() => this.nav.go(['diario', 'chi-ci-azzecca']));
        else this.api.correspondences(p, clean).then((r) => this.report.set(r)).catch(() => undefined);
      });
    });
  }

  protected toggle(): void {
    this.nav.adjust({ puliti: this.clean() ? null : 1 });
  }
  protected color(s: string): string {
    return schoolColor(s);
  }
  protected span(a: string, b: string): string {
    const f = (d: string) => this.i18n.date(`${d}T12:00:00`, { day: 'numeric', month: 'short', year: 'numeric' });
    return a === b ? f(a) : `${f(a)} → ${f(b)}`;
  }
  protected numbers(c: CorrespondenceItem): string {
    return this.i18n.t('corr.line', { in: c.daysIn, hit: c.daysHit, out: c.daysOut, ep: c.episodes, eph: c.episodesHit, mi: c.meanIn, mo: c.meanOut, d: c.effect, p: c.p, q: c.q });
  }
}
