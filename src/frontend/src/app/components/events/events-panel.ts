import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { ACTORS, Cause, Group, LENSES, Lens, WHERES, actorOf, causes, group, matters } from '../../core/events-model';
import { I18n, TPipe } from '../../core/i18n';
import { DEvent } from '../../core/models';
import { Nav } from '../../core/nav';
import { bodyUrl } from '../../core/sky-icons';
import { Store } from '../../core/store';
import { VALENCE_COLORS, schoolColor } from '../../core/visuals';
import { Glyph } from '../glyph';
import { Icon } from '../icon';

const PLANETS = new Set(['moon', 'sun', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto']);
const ACTOR_GLYPH: Record<string, string> = { light: 'kind:photoperiod', field: 'kind:geomagnetic', air: 'kind:pressure', calendars: 'kind:solar-term', life: 'kind:profection' };

/** The events of an instant through a lens (who acts, where, when, who says it), as causes with their meanings. */
@Component({
  selector: 'app-events',
  imports: [TPipe, Glyph, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!page()) {
      <div class="ev-bar">
        <div class="ev-lenses" role="tablist">
          @for (l of lenses; track l) { <button type="button" role="tab" [class.on]="lens() === l" [attr.aria-selected]="lens() === l" (click)="nav.adjust({ lente: l, gruppo: null })">{{ 'events.lens.' + l | t }}</button> }
        </div>
        <div class="ev-filters">
          @for (v of valences; track v) { <button type="button" [class.on]="q()['valenza'] === v" [style.--c]="color(v)" (click)="toggle('valenza', v)"><i></i>{{ 'events.valence.' + v | t }}</button> }
          <button type="button" [class.on]="!!q()['miei']" (click)="toggle('miei', '1')">{{ 'events.personal' | t }}</button>
          <button type="button" [class.on]="!!q()['rari']" (click)="toggle('rari', '1')">{{ 'events.rare' | t }}</button>
          @for (s of store.activeSchools(); track s.id) { <button type="button" [class.on]="q()['scuola'] === s.id" (click)="toggle('scuola', s.id)"><app-glyph [key]="'school:' + s.id" [size]="18" /> {{ s.name }}</button> }
        </div>
      </div>

      @if (full()) {
        <table class="ev-matrix">
          <thead><tr><th></th>@for (w of wheres; track w) { <th>{{ 'events.where.' + w | t }}</th> }</tr></thead>
          <tbody>
            @for (row of matrix(); track row.actor) {
              <tr><th>{{ actorName(row.actor) }}</th>
                @for (c of row.cells; track $index) {
                  <td><button type="button" [class.on]="q()['chi'] === row.actor && q()['dove'] === wheres[$index]" [disabled]="!c" [style.--o]="c / matrixMax()" (click)="cell(row.actor, wheres[$index])" [attr.aria-label]="c">{{ c || '' }}</button></td>
                }
              </tr>
            }
          </tbody>
        </table>
      }

      @if (top().length) {
        <section class="ev-now">
          <h3>{{ 'events.now' | t }}</h3>
          @for (c of top(); track c.id) { <button type="button" class="ev-lead" (click)="pick.emit(c.lead)" (mouseenter)="hover.emit(c.lead)" (mouseleave)="hover.emit(null)">
            <app-glyph [key]="'kind:' + c.lead.kind" [size]="30" /><span><b>@if (c.lead.frequency?.once) { <em>★</em> }{{ c.title }}</b><small>{{ sub(c.lead) }}</small></span></button> }
        </section>
      }
    }

    @for (g of shown(); track g.id; let i = $index) {
      <section class="ev-group">
        <button type="button" class="ev-head" [attr.aria-expanded]="open(g, i)" (click)="press(g, i)">
          @if (planet(g.id); as url) { <img [src]="url" width="34" height="34" alt="" /> } @else if (glyphOf(g.id); as k) { <app-glyph [key]="k" [size]="34" /> } @else { <app-icon name="star" [size]="22" /> }
          <span><b>{{ name(g.id) }}</b><small>{{ sentence(g) }}</small></span>
          @if (g.tension + g.support > 0) { <i class="ev-balance" [style.--t]="(g.tension / (g.tension + g.support)) * 100 + '%'" [title]="'events.balance' | t"></i> }
          <app-icon [name]="open(g, i) ? 'expand_more' : 'chevron_right'" [size]="18" />
        </button>
        @if (open(g, i)) {
          @for (c of g.causes.slice(0, all().has(g.id) ? 999 : 8); track c.id) {
            <article class="ev-row" (mouseenter)="hover.emit(c.lead)" (mouseleave)="hover.emit(null)">
              <button type="button" class="ev-title" [class.on]="selectedId() === c.lead.id" (click)="pick.emit(c.lead)">
                <app-glyph [key]="'kind:' + c.lead.kind" [size]="24" /><b>@if (c.lead.frequency?.once) { <em>★</em> }{{ c.title }}</b>
              </button>
              <div class="ev-span" [title]="sub(c.lead)">
                <i [style.left.%]="0" [style.width.%]="100"></i>
                @for (p of peaks(c.lead); track $index) { <u [style.left.%]="p"></u> }
                @if (here(c.lead) !== null) { <s [style.left.%]="here(c.lead)" [title]="'events.here' | t"></s> }
              </div>
              <small class="ev-dates">{{ sub(c.lead) }}</small>
              @for (m of c.meanings.slice(0, 4); track m.valence + m.where) {
                <button type="button" class="ev-meaning" [style.--c]="color(m.valence)" (click)="pick.emit(m.readings[0])">
                  <i></i>{{ 'events.meaning' | t: { n: m.schools.length, school: store.schoolName(m.schools[0] ?? null), valence: ('events.valence.' + m.valence | t), where: ('events.on.' + m.where | t) } }}
                </button>
              }
            </article>
          }
          @if (g.causes.length > 8 && !all().has(g.id)) { <button type="button" class="ev-more" (click)="showAll(g.id)">{{ 'events.more' | t: { n: g.causes.length - 8 } }}</button> }
        }
      </section>
    } @empty { <p class="muted">{{ 'home.nothing' | t }}</p> }
  `,
  styles: `
    :host { display: grid; gap: 10px; align-content: start; }
    button { font: inherit; color: inherit; background: none; border: 0; text-align: left; cursor: pointer; }
    .ev-bar { display: grid; gap: 8px; position: sticky; top: 0; z-index: 2; background: var(--surface-solid); padding: 8px 0; }
    .ev-lenses { display: flex; overflow-x: auto; gap: 4px; }
    .ev-lenses button { padding: 8px 14px; border-radius: 999px; white-space: nowrap; color: var(--muted); font-weight: 600; font-size: 13px; }
    .ev-lenses .on { background: var(--primary-soft); color: var(--primary); }
    .ev-filters { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }
    .ev-filters button { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; border: 1px solid var(--line-strong); border-radius: 999px; padding: 4px 11px; min-height: 32px; font-size: 12px; color: var(--muted); }
    .ev-filters i, .ev-meaning i { width: 8px; height: 8px; border-radius: 50%; background: var(--c); flex: none; }
    .ev-filters .on { border-color: var(--primary); color: var(--text); }
    h3 { margin: 4px 0; font: var(--title-weight) 14px var(--font-title); }
    em { font-style: normal; color: var(--gold); margin-right: 4px; }
    .ev-now { display: grid; gap: 2px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
    .ev-lead, .ev-head { display: flex; align-items: center; gap: 12px; width: 100%; padding: 8px 4px; min-height: 44px; border-radius: 12px; }
    .ev-lead:hover, .ev-head:hover { background: var(--accent-soft); }
    .ev-lead span, .ev-head span { display: grid; flex: 1; min-width: 0; }
    b { font-weight: 600; color: var(--white); }
    small { color: var(--muted); font-size: 12px; }
    .ev-group { border-top: 1px solid var(--line); }
    .ev-balance { width: 56px; height: 6px; border-radius: 3px; background: linear-gradient(to right, #f0616d var(--t), #5aa883 var(--t)); flex: none; }
    .ev-row { display: grid; gap: 4px; padding: 8px 4px 12px 50px; }
    .ev-title { display: flex; align-items: center; gap: 10px; margin-left: -34px; padding: 2px 0; min-height: 32px; }
    .ev-title.on b { color: var(--primary); }
    .ev-span { position: relative; height: 10px; }
    .ev-span i { position: absolute; top: 4px; height: 2px; background: var(--line-strong); }
    .ev-span u { position: absolute; top: 2px; width: 6px; height: 6px; margin-left: -3px; background: var(--gold); transform: rotate(45deg); }
    .ev-span s { position: absolute; top: 0; width: 2px; height: 10px; background: var(--accent); }
    .ev-meaning { display: flex; align-items: center; gap: 8px; padding: 3px 0; min-height: 28px; font-size: 13px; }
    .ev-meaning:hover { color: var(--accent); }
    .ev-more { color: var(--accent); padding: 6px 4px 12px 50px; min-height: 44px; font-size: 13px; }
    .ev-matrix { border-collapse: collapse; font-size: 12px; width: 100%; table-layout: fixed; }
    .ev-matrix th { font-weight: 500; color: var(--muted); padding: 4px; text-align: center; overflow: hidden; text-overflow: ellipsis; }
    .ev-matrix tbody th { text-align: left; }
    .ev-matrix td { padding: 1px; }
    .ev-matrix button { width: 100%; height: 30px; text-align: center; border-radius: 6px; background: color-mix(in srgb, var(--accent) calc(var(--o, 0) * 70%), transparent); color: var(--white); font: 12px var(--font-mono); }
    .ev-matrix button:disabled { cursor: default; background: var(--accent-soft); opacity: 0.3; }
    .ev-matrix .on { outline: 2px solid var(--primary); }
  `,
})
export class EventsPanel {
  protected readonly store = inject(Store);
  protected readonly nav = inject(Nav);
  private readonly i18n = inject(I18n);
  readonly events = input<DEvent[]>([]);
  readonly upcoming = input<DEvent[]>([]);
  readonly selectedId = input<string | null>(null);
  readonly full = input(false);
  readonly phone = input(false);
  readonly pick = output<DEvent>();
  readonly hover = output<DEvent | null>();

  protected readonly lenses = LENSES;
  protected readonly wheres = WHERES;
  protected readonly valences = ['tension', 'support', 'fluid', 'mixed'];
  protected readonly q = computed(() => this.nav.place().query);
  protected readonly lens = computed<Lens>(() => (LENSES as string[]).includes(this.q()['lente']) ? (this.q()['lente'] as Lens) : 'chi');
  protected readonly page = computed(() => (this.phone() ? this.q()['gruppo'] ?? null : null));
  protected readonly all = signal(new Set<string>());
  private readonly toggled = signal(new Map<string, boolean>());
  private readonly at = computed(() => +new Date(this.store.moment()?.at ?? Date.now()));
  private readonly node = (id: string) => this.store.node(id);

  private readonly everything = computed(() => {
    const seen = new Set(this.events().map((e) => e.key));
    return causes([...this.events(), ...(this.lens() === 'quando' ? this.upcoming().filter((e) => !seen.has(e.key)) : [])], this.node);
  });
  private readonly filtered = computed(() => {
    const q = this.q();
    return this.everything().filter((c) =>
      (!q['valenza'] || c.readings.some((r) => r.valence === q['valenza'])) && (!q['scuola'] || c.readings.some((r) => r.school === q['scuola']))
      && (!q['miei'] || !!c.lead.subjects['natalPoint']) && (!q['rari'] || c.lead.frequency?.once || (c.lead.frequency?.everyDays ?? 0) >= 365)
      && (!this.full() || !q['chi'] || (actorOf(c.lead) === q['chi'] && c.meanings.some((m) => m.where === q['dove']))));
  });
  protected readonly top = computed(() => matters(this.filtered(), this.at()));
  private readonly groups = computed(() => group(this.filtered(), this.lens(), this.at(), this.node, (s) => this.store.schoolById().get(s)?.lineage ?? s));
  protected readonly shown = computed(() => (this.page() ? this.groups().filter((g) => g.id === this.page()) : this.groups()));
  protected readonly matrix = computed(() => {
    const rows = ACTORS.map((actor) => ({ actor, cells: WHERES.map((w) => this.everything().filter((c) => actorOf(c.lead) === actor && c.meanings.some((m) => m.where === w)).length) }));
    return rows.filter((r) => r.cells.some((x) => x));
  });
  protected readonly matrixMax = computed(() => Math.max(1, ...this.matrix().flatMap((r) => r.cells)));

  protected cell(chi: string, dove: string): void {
    const on = this.q()['chi'] === chi && this.q()['dove'] === dove;
    this.nav.adjust({ chi: on ? null : chi, dove: on ? null : dove });
  }
  protected toggle(key: string, value: string): void {
    this.nav.adjust({ [key]: this.q()[key] === value ? null : value });
  }
  protected open(g: Group, i: number): boolean {
    if (this.phone()) return this.page() === g.id;
    return this.toggled().get(this.lens() + g.id) ?? i < 3;
  }
  protected press(g: Group, i: number): void {
    if (this.phone()) {
      if (this.page()) this.nav.close('gruppo');
      else this.nav.over({ gruppo: g.id });
      return;
    }
    const was = this.open(g, i);
    this.toggled.update((m) => new Map(m).set(this.lens() + g.id, !was));
  }
  protected showAll(id: string): void {
    this.all.update((s) => new Set(s).add(id));
  }

  protected actorName(id: string): string {
    return this.i18n.t(PLANETS.has(id) ? `planet.${id}` : `events.actor.${id}`);
  }
  protected name(id: string): string {
    switch (this.lens()) {
      case 'chi': return this.actorName(id);
      case 'dove': return this.i18n.t(`events.where.${id}`);
      case 'quando': return this.i18n.t(`events.when.${id}`);
      default: return id === 'accordo' || id === 'fatti' ? this.i18n.t(`events.${id}`) : this.store.schoolName(id);
    }
  }
  protected planet(id: string): string | null {
    return this.lens() === 'chi' && PLANETS.has(id) ? bodyUrl(id, this.store.moment()?.signals.find((s) => s.kind === 'lunar-phase')?.value ?? 180) : null;
  }
  protected glyphOf(id: string): string | null {
    if (this.lens() === 'chi') return ACTOR_GLYPH[id] ?? null;
    if (this.lens() === 'scuole' && id !== 'accordo' && id !== 'fatti') return `school:${id}`;
    return this.lens() === 'dove' ? 'overlay:nodes' : null;
  }
  /** The group in a sentence; in "where", a conflict between schools is said out loud. */
  protected sentence(g: Group): string {
    const n = g.causes.length;
    if (this.lens() === 'dove') {
      const at = (v: string) => [...new Set(g.causes.flatMap((c) => c.meanings.filter((m) => m.where === g.id && m.valence === v).flatMap((m) => m.schools)))].map((s) => this.store.schoolName(s));
      const [a, b] = [at('tension'), at('support')];
      if (a.length && b.length) return this.i18n.t('events.conflict', { a: a.slice(0, 2).join(', '), b: b.slice(0, 2).join(', ') });
    }
    const tone = g.tension > g.support * 1.5 ? 'tension' : g.support > g.tension * 1.5 ? 'support' : g.tension + g.support > 0 ? 'even' : 'none';
    return this.i18n.t(`events.sentence.${tone}`, { n });
  }
  protected color(v: string): string {
    return VALENCE_COLORS[v] ?? schoolColor(null);
  }
  protected sub(e: DEvent): string {
    const d = (x: string) => this.i18n.date(x, { day: 'numeric', month: 'short', year: new Date(x).getFullYear() === new Date(this.at()).getFullYear() ? undefined : 'numeric' });
    const [a, b] = [d(e.start), d(e.end)];
    return [(e.openStart ? '… ' : '') + (a === b ? a : `${a} → ${b}`) + (e.openEnd ? ' …' : ''), e.passesLabel, e.frequency?.label].filter(Boolean).join(' · ');
  }
  private at01(e: DEvent, t: number): number {
    const [s, en] = [+new Date(e.start), +new Date(e.end)];
    return en > s ? ((t - s) / (en - s)) * 100 : 50;
  }
  protected peaks(e: DEvent): number[] {
    return e.peaks.map((p) => this.at01(e, +new Date(p))).filter((x) => x >= 0 && x <= 100);
  }
  protected here(e: DEvent): number | null {
    const x = this.at01(e, this.at());
    return x >= 0 && x <= 100 ? x : null;
  }
}
