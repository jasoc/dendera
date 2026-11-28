import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { Api, errorText } from '../core/api';
import { I18n, TPipe } from '../core/i18n';
import { DEvent, Narration, SignalView } from '../core/models';
import { bodyUrl } from '../core/sky-icons';
import { Store } from '../core/store';
import { Glyph } from './glyph';
import { VALENCE_COLORS, glyph, schoolColor, visualOf } from '../core/visuals';
import { SkyPick } from './body-sky';

export type Selection = { type: 'event'; event: DEvent } | { type: 'node'; id: string } | { type: 'signal'; signal: SignalView }
  | { type: 'sky'; pick: SkyPick } | null;

/**
 * What a selection is, in words: an event (the fact, the readings of each school with their why, how often it happens,
 * the AI's description on demand), a body node (its place in the hierarchy, its relations, the readings on it), a
 * signal (its value and its influence).
 */
const EARTH_SIGNALS = new Set(['geomagnetic', 'solar-wind', 'imf-bz', 'xray-flare', 'schumann', 'pressure', 'pressure-change', 'temperature',
  'temperature-swing', 'humidity', 'muggy', 'dryness', 'wind', 'air-quality', 'pollen', 'uv', 'photoperiod', 'photoperiod-change', 'day-phase']);
const EARTH_RULES = new Set(['geomagnetic-storm', 'pressure-swing', 'temperature-swing', 'humid-air', 'heat', 'cold', 'air-episode',
  'fast-solar-wind', 'solar-flare', 'dawn-dusk']);

@Component({
  selector: 'app-detail',
  imports: [TPipe, Glyph],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (sel()?.type) {
      @case ('event') {
        @let e = event()!;
        <header>
          <div class="chips">
            <span class="chip" [style.color]="e.family === 'fact' ? 'var(--accent)' : school(e)">{{ (e.family === 'fact' ? 'family.fact' : 'family.reading') | t }}</span>
            @if (e.school) { <span class="chip" [style.color]="school(e)"><app-glyph [key]="'school:' + e.school" [size]="18" /> {{ store.schoolName(e.school) }}</span> }
            @if (e.valenceLabel) { <span class="chip" [style.color]="valence(e)">{{ e.valenceLabel }}</span> }
            @if (e.frequency?.label) { <span class="chip rare" [class.once]="e.frequency?.once">{{ e.frequency?.label }}</span> }
          </div>
          <h2 class="title"><app-glyph [key]="'kind:' + e.kind" [size]="48" /> <span>{{ e.title }}</span></h2>
          @if (e.family === 'reading') { <p class="rule">{{ e.name }}</p> }
          <p class="when">{{ dates(e) }}@if (e.passesLabel) { · {{ e.passesLabel }} }</p>
          @if (e.detail) { <p class="detail">{{ e.detail }}</p> }
        </header>

        <section>
          <h3>{{ 'detail.why' | t }}</h3>
          <p class="why">{{ e.why }}</p>
          <p class="source">{{ 'detail.source' | t }}: {{ e.source }}</p>
        </section>

        @if (related().length) {
          <section>
            <h3>{{ (e.family === 'fact' ? 'detail.readings' : 'detail.fact') | t }}</h3>
            @for (r of related(); track r.id) {
              <button type="button" class="related" (click)="select.emit({ type: 'event', event: r })" [style.border-left-color]="r.family === 'fact' ? 'var(--accent)' : valence(r)">
                <app-glyph [key]="r.school ? 'school:' + r.school : 'kind:' + r.kind" [size]="28" />
                <b>{{ r.family === 'fact' ? r.title : r.name }}</b>
                <span>{{ r.school ? store.schoolName(r.school) : ('family.fact' | t) }}@if (r.valenceLabel) { · {{ r.valenceLabel }} }</span>
              </button>
            }
          </section>
        }

        @if (e.zones.length) {
          <section>
            <h3>{{ 'detail.body' | t }}</h3>
            <div class="nodes">
              @for (z of e.zones; track z) {
                <button type="button" class="node" (click)="select.emit({ type: 'node', id: z })">{{ store.nodeName(z) }}</button>
              }
            </div>
          </section>
        }

        <section class="ai">
          <h3>{{ 'detail.ai' | t }}</h3>
          @if (narration(); as n) {
            @if (n.headline) { <p class="headline">{{ n.headline }}</p> }
            @for (p of n.paragraphs; track $index) { <p>{{ p.text }}</p> }
            @for (j of n.journal; track $index) { <p class="journal">✎ {{ j }}</p> }
            <p class="source">{{ 'detail.aiWritten' | t: { model: n.model } }}</p>
          } @else {
            <p class="muted">{{ 'detail.aiNone' | t }}</p>
          }
          @if (aiError()) { <p class="error">{{ aiError() }}</p> }
          <button type="button" class="d-btn primary" (click)="narrate()" [disabled]="aiBusy()">
            {{ (aiBusy() ? 'detail.aiBusy' : narration() ? 'detail.aiAgain' : 'detail.aiAsk') | t }}
          </button>
        </section>
      }

      @case ('node') {
        @let n = node()!;
        <header>
          <div class="chips"><span class="chip">{{ layerName(n.layer) }}</span></div>
          <h2>{{ n.name }}</h2>
          <p class="why">{{ n.description }}</p>
        </header>
        @if (n.parent || children().length) {
          <section>
            <h3>{{ 'detail.hierarchy' | t }}</h3>
            <div class="nodes">
              @if (n.parent) { <button type="button" class="node" (click)="select.emit({ type: 'node', id: n.parent })">↑ {{ store.nodeName(n.parent) }}</button> }
              @for (c of children(); track c.id) { <button type="button" class="node" (click)="select.emit({ type: 'node', id: c.id })">↓ {{ c.name }}</button> }
            </div>
          </section>
        }
        @if (nodeRelations().length) {
          <section>
            <h3>{{ 'detail.relations' | t }}</h3>
            @for (r of nodeRelations(); track r.id + r.school) {
              <button type="button" class="related" [style.border-left-color]="schoolColorOf(r.school)" (click)="select.emit({ type: 'node', id: r.other })">
                <b>{{ store.nodeName(r.other) }}</b><span>{{ store.schoolName(r.school) }} · {{ r.text }}</span>
              </button>
            }
          </section>
        }
        <section>
          <h3>{{ 'detail.onNode' | t }}</h3>
          @for (r of nodeEvents(); track r.id) {
            <button type="button" class="related" (click)="select.emit({ type: 'event', event: r })" [style.border-left-color]="valence(r)">
              <b>{{ r.title }}</b><span>{{ store.schoolName(r.school) }} · {{ r.name }}</span>
            </button>
          } @empty { <p class="muted">{{ 'detail.nothingOnNode' | t }}</p> }
        </section>
      }

      @case ('sky') {
        @let k = skyPick()!;
        <header>
          <div class="chips"><span class="chip">{{ 'detail.kind.' + k.kind | t }}</span></div>
          <h2 class="title">
            @if (skyIcon(); as src) { <img class="sky-icon" [src]="src" alt=""> }
            <span>{{ k.kind === 'planet' && k.id !== 'earth' ? glyphOf(k.id) + ' ' : '' }}{{ k.name }}</span>
          </h2>
          @if (skyBody(); as b) {
            <p class="when">{{ b.position }}@if (b.house) { · {{ 'detail.house' | t: { n: b.house } }} }@if (b.retrograde) { · ℞ }</p>
          }
        </header>
        @if (skySignals().length) {
          <section>
            <h3>{{ 'detail.signals' | t }}</h3>
            @for (s of skySignals(); track s.key) {
              <button type="button" class="related" [style.border-left-color]="kindColor(s.kind)" (click)="select.emit({ type: 'signal', signal: s })">
                <app-glyph [key]="'kind:' + s.kind" [size]="28" />
                <b>{{ s.label }}</b><span><app-glyph [key]="'influence:' + s.source" [size]="16" /> {{ influenceName(s.source) }} · {{ s.detail }}</span>
              </button>
            }
          </section>
        }
        @if (skyFacts().length) {
          <section>
            <h3>{{ 'detail.facts' | t }}</h3>
            @for (e of skyFacts(); track e.id) {
              <button type="button" class="related" [style.border-left-color]="'var(--accent)'" (click)="select.emit({ type: 'event', event: e })">
                <app-glyph [key]="'kind:' + e.kind" [size]="28" />
                <b>{{ e.title }}</b><span>{{ e.frequency?.label ?? e.passesLabel ?? '' }}</span>
              </button>
            }
          </section>
        }
        @if (skyReadings().length) {
          <section>
            <h3>{{ 'detail.readingsBySchool' | t }}</h3>
            @for (e of skyReadings(); track e.id) {
              <button type="button" class="related" [style.border-left-color]="valence(e)" (click)="select.emit({ type: 'event', event: e })">
                <app-glyph [key]="'school:' + e.school" [size]="28" />
                <b>{{ e.name }}</b><span>{{ store.schoolName(e.school) }} · {{ e.title }}</span>
              </button>
            }
          </section>
        }
        @if (!skySignals().length && !skyFacts().length && !skyReadings().length) { <p class="muted">{{ 'detail.nothingOnSky' | t }}</p> }
      }

      @case ('signal') {
        @let s = signalSel()!;
        <header>
          <div class="chips"><span class="chip" [style.color]="kindColor(s.kind)">{{ influenceName(s.source) }}</span></div>
          <h2 class="title"><app-glyph [key]="'kind:' + s.kind" [size]="48" /> <span>{{ s.label }}</span></h2>
          <p class="detail">{{ s.detail }}</p>
        </header>
        <section>
          <h3>{{ 'detail.intensity' | t }}</h3>
          <div class="meter"><span [style.width.%]="s.intensity * 100" [style.background]="kindColor(s.kind)"></span></div>
          @if (s.value !== null) { <p class="when">{{ s.value }} {{ s.unit }}</p> }
        </section>
      }
    }
  `,
  styles: `
    :host { display: grid; gap: 16px; align-content: start; }
    header { display: grid; gap: 6px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip { font: 11px var(--font-mono); text-transform: uppercase; letter-spacing: .06em; border: 1px solid currentColor; border-radius: 4px; padding: 1px 6px; color: var(--muted); }
    .chip.rare { color: var(--warn); }
    .chip.once { color: var(--danger); font-weight: 700; }
    h2 { margin: 0; font: 500 26px/1.15 var(--font-title); }
    .title { display: flex; align-items: center; gap: 12px; }
    .sky-icon { width: 60px; height: 60px; flex: none; }
    h3 { margin: 0 0 6px; font: 600 10.5px var(--font-ui); letter-spacing: .2em; text-transform: uppercase; color: var(--accent); }
    .rule { margin: 0; color: var(--muted); }
    .when, .source { margin: 0; font: 12px var(--font-mono); color: var(--muted); }
    .detail { margin: 0; }
    .why { margin: 0; font-size: 15px; line-height: 1.55; }
    .headline { font-weight: 600; }
    .journal { color: var(--accent); }
    section { display: grid; gap: 6px; }
    .related { display: grid; gap: 2px; text-align: left; background: var(--panel); color: var(--text); border: 1px solid var(--line); border-left: 3px solid; border-radius: 8px; padding: 7px 10px; cursor: pointer; font: inherit; }
    .related:has(> app-glyph) { grid-template-columns: auto minmax(0, 1fr); column-gap: 10px; }
    .related > app-glyph { grid-row: 1 / span 2; align-self: center; }
    .related span { font-size: 12px; color: var(--muted); }
    .nodes { display: flex; flex-wrap: wrap; gap: 6px; }
    .node { background: transparent; border: 1px solid var(--line-strong); color: var(--text); border-radius: 999px; padding: 3px 10px; cursor: pointer; font: inherit; }
    .primary { justify-self: start; background: var(--accent); color: var(--accent-ink); border: 0; border-radius: 999px; padding: 7px 14px; font: 600 13px var(--font-ui); cursor: pointer; }
    .primary:disabled { opacity: .6; cursor: wait; }
    .error { color: var(--danger); }
    .muted { color: var(--muted); margin: 0; }
    .meter { height: 6px; background: var(--line-strong); border-radius: 3px; overflow: hidden; }
    .meter span { display: block; height: 100%; }
    p { margin: 0; }
  `,
})
export class DetailPanel {
  readonly sel = input<Selection>(null);
  readonly events = input<DEvent[]>([]);
  readonly window = input<{ from: Date; to: Date } | null>(null);
  readonly select = output<Selection>();

  protected readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);

  protected readonly event = computed(() => { const s = this.sel(); return s?.type === 'event' ? s.event : null; });
  protected readonly node = computed(() => { const s = this.sel(); return s?.type === 'node' ? this.store.node(s.id) ?? null : null; });
  protected readonly signalSel = computed(() => { const s = this.sel(); return s?.type === 'signal' ? s.signal : null; });
  protected readonly skyPick = computed(() => { const s = this.sel(); return s?.type === 'sky' ? s.pick : null; });
  /** What the picked thing touches now: its position, the signals about it, the facts and readings that involve it. */
  private readonly skyMatch = computed(() => {
    const k = this.skyPick();
    if (!k) return () => false;
    const keys = new Set([k.id, k.name]);
    return (tags: Record<string, string>, zones: string[] = []) =>
      zones.includes(k.id) || Object.values(tags).some((v) => v.split(',').some((x) => keys.has(x)));
  });
  protected readonly skyBody = computed(() => { const k = this.skyPick(); return k?.kind === 'planet' ? this.store.moment()?.sky.find((b) => b.id === k.id) ?? null : null; });
  /** The picked body as the same icon the sky and the timeline draw. */
  protected readonly skyIcon = computed(() => {
    const k = this.skyPick();
    if (k?.kind !== 'planet') return null;
    const phase = this.store.moment()?.signals.find((s) => s.kind === 'lunar-phase')?.value ?? 180;
    return bodyUrl(k.id, phase);
  });
  /** The Earth is where the person stands: what concerns it is the environment, not a planet's name. */
  private readonly onEarth = computed(() => this.skyPick()?.id === 'earth');
  protected readonly skySignals = computed(() => (this.store.moment()?.signals ?? [])
    .filter((s) => (this.onEarth() ? EARTH_SIGNALS.has(s.kind) : this.skyMatch()(s.tags))).slice(0, this.onEarth() ? 24 : 12));
  protected readonly skyFacts = computed(() => this.events().filter((e) => e.family === 'fact' && (this.onEarth() ? EARTH_RULES.has(e.rule) : this.skyMatch()(e.subjects, e.zones))).sort((a, b) => b.score - a.score).slice(0, 14));
  protected readonly skyReadings = computed(() => this.events().filter((e) => e.family === 'reading' && (this.onEarth()
    ? e.signalKeys.some((key) => this.skySignals().some((s) => s.key === key))
    : this.skyMatch()(e.subjects, e.zones))).sort((a, b) => b.weight - a.weight).slice(0, 14));
  protected glyphOf(id: string): string {
    return glyph(id);
  }
  protected readonly narration = signal<Narration | null>(null);
  protected readonly aiBusy = signal(false);
  protected readonly aiError = signal<string | null>(null);

  protected readonly related = computed(() => {
    const e = this.event();
    if (!e) return [];
    return this.events().filter((x) => x.id !== e.id && (x.factIds.includes(e.id) || e.factIds.includes(x.id)
      || (x.family !== e.family && x.signalKeys.some((k) => e.signalKeys.includes(k)) && x.start <= e.end && x.end >= e.start)));
  });
  protected readonly children = computed(() => (this.store.catalog()?.body ?? []).filter((n) => n.parent === this.node()?.id));
  protected readonly nodeRelations = computed(() => {
    const id = this.node()?.id;
    if (!id) return [];
    return this.store.relations().filter((r) => r.from === id || r.to === id).map((r) => ({ ...r, other: r.from === id ? r.to : r.from }));
  });
  protected readonly nodeEvents = computed(() => {
    const id = this.node()?.id;
    return id ? this.events().filter((e) => e.family === 'reading' && e.zones.includes(id)).slice(0, 12) : [];
  });

  constructor() {
    effect(() => {
      const e = this.event();
      const p = this.store.profile();
      this.narration.set(null);
      this.aiError.set(null);
      if (e && p) this.api.eventNarration(p.id, e.id).then((r) => this.narration.set(r.narration)).catch(() => undefined);
    });
  }

  protected async narrate(): Promise<void> {
    const e = this.event();
    const p = this.store.profile();
    if (!e || !p) return;
    this.aiBusy.set(true);
    this.aiError.set(null);
    try {
      // The event's own span (plus a margin): the server recomputes it there, whatever the timeline shows now.
      const from = new Date(new Date(e.start).getTime() - 2 * 86400000);
      const to = new Date(Math.max(new Date(e.end).getTime(), new Date(e.start).getTime() + 86400000) + 2 * 86400000);
      this.narration.set(await this.api.narrateEvent(p.id, e.id, from.toISOString(), to.toISOString(), !!this.narration()));
    } catch (err) {
      this.aiError.set(errorText(err));
    } finally {
      this.aiBusy.set(false);
    }
  }

  protected dates(e: DEvent): string {
    const s = this.i18n.date(e.start);
    const end = this.i18n.date(e.end);
    return (e.openStart ? '… ' : '') + (s === end ? s : `${s} → ${end}`) + (e.openEnd ? ' …' : '');
  }

  protected valence(e: DEvent): string {
    return VALENCE_COLORS[e.valence ?? 'neutral'];
  }
  protected school(e: DEvent): string {
    return schoolColor(e.school);
  }
  protected schoolColorOf(id: string): string {
    return schoolColor(id);
  }
  protected kindColor(kind: string): string {
    return visualOf(kind).color;
  }
  protected layerName(id: string): string {
    return this.store.catalog()?.layers.find((l) => l.id === id)?.name ?? id;
  }
  protected influenceName(id: string): string {
    return this.store.influenceById().get(id)?.name ?? id;
  }
}
