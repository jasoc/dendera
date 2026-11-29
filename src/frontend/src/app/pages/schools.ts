import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Glyph } from '../components/glyph';
import { TPipe } from '../core/i18n';
import { CorrespondenceReport, RuleView } from '../core/models';
import { Store } from '../core/store';
import { VALENCE_COLORS, schoolColor } from '../core/visuals';

/**
 * The encyclopedia of the schools: what each believes, in plain words; every rule with its name, its "why" paragraph,
 * what it reads and what it produces (signals in → rule → readings out), its relations between body nodes, and its
 * track record against the journal.
 */
@Component({
  selector: 'app-schools',
  imports: [TPipe, RouterLink, Glyph],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      @if (!school()) {
        <header>
          <p class="kicker">{{ 'schools.kicker' | t }}</p>
          <h1>{{ 'schools.title' | t }}</h1>
          <p class="lede">{{ 'schools.lede' | t }}</p>
        </header>
        <div class="grid">
          @for (s of store.catalog()?.schools ?? []; track s.id) {
            <a class="card" [routerLink]="['/scuole', s.id]" [style.--c]="color(s.id)">
              <h2 class="school-title"><app-glyph [key]="'school:' + s.id" [size]="40" /> <span>{{ s.name }}</span></h2>
              <p class="trad">{{ s.tradition }}</p>
              <p>{{ s.description }}</p>
              <p class="meta">{{ s.lineageName }} · {{ 'schools.rules' | t: { n: s.rules.length } }}</p>
              <span class="state" [class.on]="active(s.id)">{{ (active(s.id) ? 'schools.active' : 'schools.inactive') | t }}</span>
            </a>
          }
        </div>
      } @else {
        @let s = school()!;
        <header [style.--c]="color(s.id)">
          <p class="kicker">{{ s.lineageName }}</p>
          <h1 class="school-title"><app-glyph [key]="'school:' + s.id" [size]="56" /> <span>{{ s.name }}</span></h1>
          <p class="trad">{{ s.tradition }}</p>
          <p class="lede">{{ s.description }}</p>
          <button type="button" class="toggle" [class.on]="active(s.id)" (click)="store.toggleSchool(s.id)">
            {{ (active(s.id) ? 'schools.deactivate' : 'schools.activate') | t }}
          </button>
        </header>

        <section>
          <h2>{{ 'schools.rulesTitle' | t }}</h2>
          @for (r of rules(); track r.key) {
            <article class="rule">
              <h3><a [routerLink]="['/scuole', s.id, r.id]" queryParamsHandling="preserve">{{ r.name }}</a></h3>
              <div class="flow">
                <span class="in">{{ reads(r) }}</span>
                <span class="arrow">→</span>
                <span class="mid">{{ 'schools.rule' | t }}</span>
                <span class="arrow">→</span>
                <span class="out" [style.color]="valence(r)">
                  {{ lands(r) }}
                </span>
              </div>
              <p class="why">{{ r.why }}</p>
              <p class="meta">{{ 'detail.source' | t }}: {{ r.source }}</p>
              @for (f of findingsOf(r.key); track f.id) { <p class="finding"><a [routerLink]="['/diario', 'chi-ci-azzecca', f.id]">{{ f.sentence }}</a> {{ f.levelName }}</p> }
            </article>
          }
        </section>

        @if (s.relations.length && !rule()) {
          <section>
            <h2>{{ 'schools.relationsTitle' | t }}</h2>
            @for (rel of s.relations; track rel.id) {
              <article class="rule">
                <h3>{{ store.nodeName(rel.from) }} ↔ {{ store.nodeName(rel.to) }}</h3>
                <p class="why">{{ rel.text }}</p>
              </article>
            }
          </section>
        }

        <section>
          <h2>{{ 'schools.references' | t }}</h2>
          <ul>@for (ref of s.references; track ref) { <li>{{ ref }}</li> }</ul>
        </section>
      }
    </div>
  `,
  styles: `
    .school-title { display: flex; align-items: center; gap: 10px; }
    .page { max-width: 980px; margin: 0 auto; padding: 20px 16px 60px; display: grid; gap: 18px; }
    header { display: grid; gap: 6px; }
    .kicker { margin: 0; font: 600 10.5px var(--font-ui); letter-spacing: .2em; text-transform: uppercase; color: var(--c, var(--accent)); }
    h1 { margin: 0; font: 500 clamp(32px, 4.5vw, 44px)/1.05 var(--font-title); letter-spacing: .01em; }
    h2 { margin: 0 0 8px; font: 600 10.5px var(--font-ui); letter-spacing: .2em; text-transform: uppercase; color: var(--accent); }
    h3 a { color: inherit; text-decoration: none; }
    h3 a:hover { color: var(--accent); }
    h3 { margin: 0; font: 500 20px/1.2 var(--font-title); }
    .lede { margin: 0; color: var(--muted); max-width: 72ch; line-height: 1.55; }
    .trad { margin: 0; font-style: italic; color: var(--muted); }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
    .card { display: grid; gap: 6px; align-content: start; text-decoration: none; color: var(--text); background: var(--surface); border: 1px solid var(--line); border-top: 3px solid var(--c); border-radius: var(--r-l); padding: 14px; }
    .card h2 { color: var(--text); font: 600 17px var(--font-ui); text-transform: none; letter-spacing: 0; margin: 0; }
    .card p { margin: 0; font-size: 13.5px; line-height: 1.45; }
    .meta { margin: 0; font: 12px var(--font-mono); color: var(--muted); }
    .state { justify-self: start; font: 11px var(--font-mono); color: var(--muted); }
    .state.on { color: var(--c); }
    .back { color: var(--accent); text-decoration: none; font-size: 13px; }
    .toggle { justify-self: start; background: transparent; color: var(--text); border: 1px solid var(--line-strong); border-radius: 999px; padding: 5px 14px; cursor: pointer; font: inherit; }
    .toggle.on { border-color: var(--c); color: var(--c); }
    section { display: grid; gap: 10px; }
    .rule { background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; display: grid; gap: 6px; }
    .flow { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font: 12px var(--font-mono); }
    .flow span { border-radius: 4px; padding: 2px 7px; }
    .in { color: var(--warn); border: 1px solid color-mix(in srgb, var(--warn) 45%, transparent); }
    .mid { color: var(--accent); border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent); }
    .out { border: 1px solid currentColor; }
    .arrow { color: var(--muted); padding: 0 !important; }
    .why { margin: 0; line-height: 1.55; }
    .finding { margin: 0; font-size: 13px; color: var(--muted); }
    ul { margin: 0; padding-left: 18px; color: var(--muted); display: grid; gap: 4px; }
  `,
})
export class Schools {
  readonly id = input<string>();
  readonly rule = input<string>();
  protected readonly store = inject(Store);
  private readonly api = inject(Api);
  protected readonly school = computed(() => (this.id() ? this.store.schoolById().get(this.id()!) ?? null : null));
  protected readonly rules = computed(() => { const all = this.school()?.rules ?? []; return this.rule() ? all.filter((r) => r.id === this.rule()) : all; });
  private readonly record = signal<CorrespondenceReport | null>(null);

  constructor() {
    effect(() => {
      const p = this.store.profile();
      untracked(() => {
        if (p) this.api.correspondences(p.id, false).then((r) => this.record.set(r)).catch(() => undefined);
      });
    });
  }

  protected active(id: string): boolean {
    return this.store.profile()?.schools.includes(id) ?? false;
  }
  protected color(id: string): string {
    return schoolColor(id);
  }
  protected valence(r: RuleView): string {
    return VALENCE_COLORS[r.lands?.valence ?? 'neutral'] ?? '#ffd166';
  }
  protected reads(r: RuleView): string {
    const kinds = this.store.catalog()?.influences.flatMap((i) => i.kinds) ?? [];
    if (r.reads.fact) return this.store.catalog()?.observatory.find((o) => o.id === r.reads.fact)?.name ?? r.reads.fact;
    const name = kinds.find((k) => k.kind === r.reads.kind)?.name ?? r.reads.kind ?? '';
    const tags = Object.entries(r.reads.tags).map(([, v]) => v.filter((x) => x !== '*').join('/')).filter(Boolean).join(', ');
    return tags ? `${name}: ${tags}` : name;
  }
  protected lands(r: RuleView): string {
    if (!r.lands) return '';
    const zones = r.lands.zones.map((z) => this.store.nodeName(z));
    if (r.lands.zonesFrom.length) zones.push('…');
    return zones.join(', ');
  }
  protected findingsOf(key: string) {
    return (this.record()?.items ?? []).filter((f) => f.ruleKey === key);
  }
}
