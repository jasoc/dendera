import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { Glyph } from '../components/glyph';
import { Api } from '../core/api';
import { I18n, TPipe } from '../core/i18n';
import { drawInstrument } from '../core/instruments';
import { Track } from '../core/models';
import { Nav } from '../core/nav';
import { Store } from '../core/store';
import { KIND_VISUALS, SECTIONS, visualOf } from '../core/visuals';

const DAYS = 12;

/**
 * The observatory: eight sections of instruments (each kind of signal with its own drawing, its value in words, its
 * last days, why it matters, where it comes from) and the sources. Facts only: no school speaks here.
 */
@Component({
  selector: 'app-observatory',
  imports: [TPipe, Glyph, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      @if (!section()) {
        <header class="d-etched">
          <p class="d-kicker">{{ 'observatory.kicker' | t }}</p>
          <h1 class="d-title">{{ 'observatory.title' | t }}</h1>
        </header>
        <div class="ob-grid">
          @for (s of sections; track s) {
            <a class="ob-section" [routerLink]="['/osservatorio', s]" [queryParams]="keep()">
              <div class="ob-icons">@for (k of kindsOf(s).slice(0, 4); track k) { <app-glyph [key]="'kind:' + k" [size]="34" /> }</div>
              <h2>{{ 'observatory.section.' + s | t }}</h2>
              <p>{{ 'observatory.sectionLede.' + s | t }}</p>
            </a>
          }
          <a class="ob-section" [routerLink]="['/osservatorio', 'fonti']"><div class="ob-icons"><app-glyph key="influence:noaa-swpc" [size]="34" /></div>
            <h2>{{ 'observatory.section.fonti' | t }}</h2><p>{{ 'observatory.sectionLede.fonti' | t }}</p></a>
        </div>
      } @else if (section() === 'fonti') {
        <header><h1 class="d-title">{{ 'observatory.section.fonti' | t }}</h1></header>
        @for (i of influences(); track i.id) {
          <section class="influence">
            <div class="head">
              <app-glyph [key]="'influence:' + i.id" [size]="48" />
              <div>
                <h2>{{ i.name }}@if (i.reliability === 'derived') { <span class="derived">{{ 'observatory.derived' | t }}</span> }</h2>
                <p>{{ i.description }}</p>
                <p class="meta">
                  {{ i.providerName }} · {{ i.license }} ·
                  @if (i.stored) { {{ 'observatory.stored' | t }} } @else { {{ 'observatory.covers' | t: { from: year(i.coverageFrom), to: year(i.coverageTo) } }} }
                  · <span [class.bad]="coverage(i.id) === 'none'">{{ coverageLabel(i.id) }}</span>
                </p>
              </div>
            </div>
            <details>
              <summary>{{ 'observatory.kinds' | t: { n: i.kinds.length } }}</summary>
              <ul>@for (k of i.kinds; track k.kind) { <li><app-glyph [key]="'kind:' + k.kind" [size]="20" /> <b>{{ k.name }}</b>: {{ k.description }}</li> }</ul>
            </details>
          </section>
        }
        <section class="influence">
          <h2>{{ 'observatory.facts' | t }}</h2>
          <p>{{ 'observatory.factsLede' | t }}</p>
          @for (r of store.catalog()?.observatory ?? []; track r.key) {
            <details><summary>{{ r.name }}</summary><p>{{ r.why }}</p><p class="meta">{{ r.source }}</p></details>
          }
        </section>
      } @else if (!instrument()) {
        <header><h1 class="d-title">{{ 'observatory.section.' + section() | t }}</h1><p class="muted">{{ 'observatory.sectionLede.' + section() | t }}</p></header>
        <div class="ob-grid">
          @for (k of cards(); track k.kind) {
            <a class="ob-card" [routerLink]="['/osservatorio', section(), k.kind]" [queryParams]="keep()">
              @if (k.svg) { <div class="ob-draw" [innerHTML]="k.svg"></div> } @else { <p class="ob-none">{{ 'observatory.unavailable' | t }}</p> }
              <b>{{ k.name }}</b><span>{{ k.words }}</span>
            </a>
          }
        </div>
      } @else if (open(); as o) {
        <header class="ob-title"><app-glyph [key]="'kind:' + o.kind" [size]="44" /><h1 class="d-title">{{ o.name }}</h1></header>
        <div class="ob-open">
          <div>
            @if (o.svg) { <div class="ob-draw big" [innerHTML]="o.svg"></div> } @else { <p class="ob-none">{{ 'observatory.unavailable' | t }}</p> }
          </div>
          <div class="ob-text">
            <h2>{{ 'observatory.now' | t }}</h2>
            @for (s of o.signals.slice(0, 12); track s.key) { <p><b>{{ s.label }}</b> {{ s.detail }}</p> } @empty { <p class="muted">{{ 'observatory.unavailable' | t }}</p> }
            @if (spark().length) {
              <h2>{{ 'observatory.lastDays' | t }}</h2>
              <svg class="ob-spark" viewBox="0 0 400 90" preserveAspectRatio="none">@for (l of spark(); track $index) { <polyline [attr.points]="l.points" [style.stroke]="l.color" /> }</svg>
              <p class="meta ob-axis"><span>{{ sparkFrom() }}</span><span>{{ sparkRange() }}</span><span>{{ sparkTo() }}</span></p>
            }
            <h2>{{ 'observatory.why' | t }}</h2>
            <p>{{ o.description }}</p>
            @for (w of o.why; track w.key) { <p><b>{{ w.name }}.</b> {{ w.why }}</p> }
            <h2>{{ 'observatory.source' | t }}</h2>
            <p class="meta">{{ o.source }}</p>
            @if (o.sky !== 'none') { <button type="button" class="d-btn primary" (click)="see(o.sky)">{{ 'observatory.see3d' | t }}</button> }
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .page { max-width: 1080px; }
    header { display: grid; gap: 8px; }
    .ob-title { display: flex; align-items: center; gap: 14px; }
    .ob-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; }
    .ob-section, .ob-card { display: grid; gap: 6px; align-content: start; padding: 18px; border: 1px solid var(--line); border-radius: var(--r-m); background: var(--surface); color: var(--text); text-decoration: none; }
    .ob-section:hover, .ob-card:hover { border-color: var(--accent); }
    .ob-icons { display: flex; gap: 6px; }
    h2 { margin: 8px 0 0; font: 600 16px var(--font-ui); }
    p { margin: 0; line-height: 1.6; }
    .ob-section p, .ob-card span { color: var(--muted); font-size: 13px; line-height: 1.5; }
    .ob-card b { color: var(--white); font-weight: 600; }
    .ob-none { display: grid; place-items: center; min-height: 120px; color: var(--faint); font-size: 13px; text-align: center; }
    .ob-open { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 30px; align-items: start; }
    .ob-text { display: grid; gap: 8px; max-width: 68ch; }
    .ob-spark { width: 100%; height: 90px; }
    .ob-spark polyline { fill: none; stroke-width: 1.6; vector-effect: non-scaling-stroke; }
    .ob-axis { display: flex; justify-content: space-between; }
    .meta { font: 12px var(--font-mono); color: var(--muted); }
    .bad { color: var(--danger); }
    .derived { margin-left: 8px; font: 11px var(--font-mono); color: var(--warn); }
    .influence { display: grid; gap: 10px; padding: 16px 0; border-top: 1px solid var(--line); }
    .head { display: flex; gap: 14px; }
    details summary { cursor: pointer; color: var(--accent); min-height: 32px; }
    ul { margin: 6px 0; padding-left: 18px; color: var(--muted); display: grid; gap: 4px; }
    .ob-draw ::ng-deep svg { display: block; width: 100%; height: auto; }
    .ob-draw ::ng-deep .l { fill: none; stroke: var(--line-strong); stroke-width: 1.2; }
    .ob-draw ::ng-deep .f { stroke: var(--line); }
    .ob-draw ::ng-deep .a { fill: var(--accent); stroke: var(--accent); }
    .ob-draw ::ng-deep .g { fill: var(--gold); stroke: var(--gold); }
    .ob-draw ::ng-deep .p { fill: var(--primary); stroke: var(--primary); }
    .ob-draw ::ng-deep .ok { fill: var(--ok); stroke: var(--ok); }
    .ob-draw ::ng-deep .bad { fill: var(--danger); stroke: var(--danger); }
    .ob-draw ::ng-deep .w { fill: var(--text); }
    .ob-draw ::ng-deep .d { fill: var(--surface-raised); stroke: var(--surface-raised); }
    .ob-draw ::ng-deep .dark { fill: var(--bg); stroke: var(--gold); }
    .ob-draw ::ng-deep .dim { opacity: 0.35; }
    .ob-draw ::ng-deep path.l, .ob-draw ::ng-deep polyline.l, .ob-draw ::ng-deep .band { fill: none; }
    .ob-draw ::ng-deep .w2 { stroke-width: 3; }
    .ob-draw ::ng-deep .band { stroke-width: 12; }
    .ob-draw ::ng-deep .bar { stroke-width: 7; stroke-linecap: round; }
    .ob-draw ::ng-deep .needle { stroke: var(--white); stroke-width: 3; stroke-linecap: round; }
    .ob-draw ::ng-deep .needle.bad { stroke: var(--danger); }
    .ob-draw ::ng-deep .t { fill: var(--text); stroke: none; font: 500 12px var(--font-mono); text-anchor: middle; }
    .ob-draw ::ng-deep .big { font-size: 17px; fill: var(--white); }
    .ob-draw ::ng-deep .small { font-size: 9px; fill: var(--muted); }
    .ob-draw ::ng-deep .sym { font: 12px var(--font-symbols); fill: var(--gold); }
    @media (max-width: 820px) { .ob-open { grid-template-columns: minmax(0, 1fr); } }
  `,
})
export class Observatory {
  readonly section = input<string>();
  readonly instrument = input<string>();
  protected readonly store = inject(Store);
  private readonly nav = inject(Nav);
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  private readonly safe = inject(DomSanitizer);
  protected readonly sections = SECTIONS;
  protected readonly influences = computed(() => this.store.catalog()?.influences ?? []);
  protected readonly keep = computed(() => { const t = this.nav.place().query['t']; return t ? { t } : {}; });
  private readonly tracks = signal<Track[]>([]);
  private readonly window = signal<[Date, Date] | null>(null);

  private readonly cardOf = (kind: string) => {
    const m = this.store.moment();
    const signals = (m?.signals ?? []).filter((s) => s.kind === kind);
    const influence = this.influences().find((i) => i.kinds.some((k) => k.kind === kind));
    const info = influence?.kinds.find((k) => k.kind === kind);
    // An instant aspect or eclipse may simply not be there: the sky is still drawn around it.
    const svg = m && signals.length ? this.safe.bypassSecurityTrustHtml(drawInstrument(visualOf(kind).instrument, { kind, signals, moment: m })) : null;
    return {
      kind, signals, svg, name: info?.name ?? kind, description: info?.description ?? '', sky: visualOf(kind).sky,
      words: signals.length > 1 ? signals.slice(0, 3).map((s) => s.label).join(' · ') : (signals[0]?.detail ?? signals[0]?.label ?? ''),
      source: influence ? `${influence.providerName} · ${influence.license} · ${influence.url}` : '',
      why: (this.store.catalog()?.observatory ?? []).filter((r) => r.reads.kind === kind).slice(0, 2),
    };
  };
  protected readonly cards = computed(() => (SECTIONS as string[]).includes(this.section() ?? '') ? this.kindsOf(this.section()!).map(this.cardOf) : []);
  protected readonly open = computed(() => (this.instrument() && KIND_VISUALS[this.instrument()!] ? this.cardOf(this.instrument()!) : null));

  constructor() {
    // The observatory follows the shared instant: any date, now by default.
    effect(() => {
      this.store.profile();
      this.store.at();
      untracked(() => void this.store.refreshMoment());
    });
    effect(() => {
      const kind = this.instrument();
      const id = this.store.profile()?.id;
      this.store.at();
      untracked(() => {
        this.tracks.set([]);
        this.nav.leaf.set(this.open()?.name ?? null);
        if (!kind || !id) return;
        const to = this.store.instant();
        const from = new Date(+to - DAYS * 86400000);
        this.window.set([from, to]);
        this.api.timeline(id, from.toISOString(), to.toISOString()).then((t) => { if (kind === this.instrument()) this.tracks.set(t.tracks.filter((x) => x.kind === kind)); }).catch(() => undefined);
      });
    });
    effect(() => {
      const name = this.open()?.name;
      if (name) untracked(() => this.nav.leaf.set(name));
    });
  }

  protected readonly spark = computed(() => {
    const list = this.tracks().filter((t) => t.kind !== 'placement' || t.tags['body'] === 'mars').slice(0, 6);
    const all = list.flatMap((t) => t.samples.map((s) => s[2] ?? s[1])).filter((v) => Number.isFinite(v));
    const w = this.window();
    if (!all.length || !w) return [];
    const [lo, hi] = [Math.min(...all), Math.max(...all)];
    return list.map((t) => ({
      color: visualOf(t.kind).color,
      points: t.samples.filter((s) => Number.isFinite(s[2] ?? s[1])).map((s) => `${(((s[0] - +w[0]) / (+w[1] - +w[0])) * 400).toFixed(1)},${(86 - (((s[2] ?? s[1]) - lo) / Math.max(1e-9, hi - lo)) * 82).toFixed(1)}`).join(' '),
    }));
  });
  protected readonly sparkRange = computed(() => {
    const t = this.tracks();
    const all = t.flatMap((x) => x.samples.map((s) => s[2] ?? s[1])).filter((v) => Number.isFinite(v));
    const f = (v: number) => (Math.abs(v) < 0.001 && v ? v.toExponential(1) : this.i18n.number(v, 1));
    return all.length ? `${f(Math.min(...all))} – ${f(Math.max(...all))} ${t[0].unit ?? ''}` : '';
  });
  protected readonly sparkFrom = computed(() => (this.window() ? this.i18n.date(this.window()![0], { day: 'numeric', month: 'short' }) : ''));
  protected readonly sparkTo = computed(() => (this.window() ? this.i18n.date(this.window()![1], { day: 'numeric', month: 'short' }) : ''));

  protected kindsOf(section: string): string[] {
    return Object.keys(KIND_VISUALS).filter((k) => KIND_VISUALS[k].section === section);
  }
  protected see(sky: string): void {
    this.nav.go(['cielo'], sky === 'bodies' ? {} : { strato: sky });
  }
  protected year(d: string | null): string {
    return d ? String(new Date(d).getFullYear()) : this.i18n.t('observatory.today');
  }
  protected coverage(id: string): string {
    return this.store.moment()?.coverage.find((c) => c.influence === id)?.status ?? 'full';
  }
  protected coverageLabel(id: string): string {
    return this.store.moment()?.coverage.find((c) => c.influence === id)?.label ?? '';
  }
}
