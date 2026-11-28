import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BodySky } from '../components/body-sky';
import { DetailPanel, Selection } from '../components/detail-panel';
import { Icon } from '../components/icon';
import { TimelineView } from '../components/timeline';
import { Api, errorText } from '../core/api';
import { I18n, TPipe } from '../core/i18n';
import { DEvent, GlanceState, JournalDay, Timeline, Track, Upcoming } from '../core/models';
import { Store, TimelineState } from '../core/store';
import { VALENCE_COLORS, schoolColor, visualOf } from '../core/visuals';

/**
 * Oggi: the body inside its sky at the chosen instant. The day in words on the left (the AI's glance, or the static
 * summary), the events going on at that instant in a panel on the right (facts first, then the readings of each
 * school; one click opens its detail in the same panel), the timeline below, full screen on demand.
 */
@Component({
  selector: 'app-home',
  imports: [BodySky, TimelineView, DetailPanel, TPipe, Icon, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stage" [attr.data-view]="view()">
      <app-body-sky
        [moment]="store.moment()"
        [selectedEvent]="selectedEvent()"
        [selectedNode]="selectedNode()"
        [relations]="store.relations()"
        [layers]="layerIds()"
        (nodePick)="open({ type: 'node', id: $event })" />

      <header class="controls">
        <div class="d-seg layers" role="group" [attr.aria-label]="'home.layers' | t">
          @for (l of layerGroups; track l.key) {
            <button type="button" [class.on]="layer() === l.key" (click)="layer.set(l.key)">{{ 'home.layer.' + l.key | t }}</button>
          }
        </div>
        <div class="d-seg schools" role="group" [attr.aria-label]="'home.schools' | t">
          @for (s of store.catalog()?.schools ?? []; track s.id) {
            <button type="button" [class.on]="store.profile()?.schools?.includes(s.id)" (click)="store.toggleSchool(s.id)">
              <i [style.background]="color(s.id)"></i>{{ s.name }}
            </button>
          }
        </div>
      </header>

      <section class="glance glass" [class.open]="glanceOpen()" (click)="glanceOpen.set(true)">
        <p class="d-kicker">{{ dayLabel() }}</p>
        @if (glance()?.narration; as n) {
          <h2>{{ n.headline }}</h2>
          @for (p of n.paragraphs; track $index) { <p>{{ p.text }}</p> }
          <div class="glance-actions">
            <span class="d-label">{{ 'home.aiBadge' | t }}</span>
            <button type="button" class="d-btn small" (click)="writeGlance(true)" [disabled]="glanceBusy()">{{ (glanceBusy() ? 'home.aiBusy' : 'home.aiAgain') | t }}</button>
          </div>
          @if (glanceError()) { <p class="error">{{ glanceError() }}</p> }
        } @else {
          <h2>{{ staticHeadline() }}</h2>
          @if (rare(); as r) {
            <button type="button" class="rare" (click)="open({ type: 'event', event: r })">
              <span class="d-label">{{ 'home.toKnow' | t }}</span>
              <b>{{ r.title }}</b>
              <span>{{ r.frequency?.label }}</span>
            </button>
          }
          <div class="glance-actions">
            @if (glance()?.enabled) {
              <button type="button" class="d-btn" (click)="writeGlance()" [disabled]="glanceBusy()">
                <app-icon name="auto_awesome" [size]="15" /> {{ (glanceBusy() ? 'home.aiBusy' : 'home.aiAsk') | t }}
              </button>
            } @else {
              <a routerLink="/profilo" class="d-btn">{{ 'home.aiSetup' | t }}</a>
            }
          </div>
          @if (glanceError()) { <p class="error">{{ glanceError() }}</p> }
        }
      </section>

      @if (week()?.narration; as w) {
        <section class="week glass" [class.open]="weekOpen()" (click)="weekOpen.set(!weekOpen())">
          <p class="d-kicker">{{ 'home.week' | t }}</p>
          <b>{{ w.headline }}</b>
          @if (weekOpen()) { @for (p of w.paragraphs; track $index) { <p>{{ p.text }}</p> } }
        </section>
      } @else if (week()?.enabled) {
        <button type="button" class="week glass d-btn" (click)="writeWeek()" [disabled]="glanceBusy()">{{ 'home.weekAsk' | t }}</button>
      }
      <aside class="side glass">
        @if (selection(); as sel) {
          <button type="button" class="back" (click)="selection.set(null)"><app-icon name="chevron_left" [size]="18" /> {{ 'home.backToEvents' | t }}</button>
          <app-detail [sel]="sel" [events]="allEvents()" [window]="tlWindow()" (select)="open($event)" />
        } @else {
          <div class="side-head">
            <p class="d-kicker">{{ 'home.eventsKicker' | t }}</p>
            <h2>{{ 'home.eventsTitle' | t: { n: active().length } }}</h2>
          </div>
          @if (upcoming().length) {
            <p class="d-label group">{{ 'home.upcoming' | t }}</p>
            @for (u of upcoming(); track u.event.id) {
              <button type="button" class="row" (click)="open({ type: 'event', event: u.event })">
                <i class="mark" [style.background]="kindColor(u.event)"></i>
                <span class="row-main"><b>{{ u.event.title }}</b><span>{{ u.inDays }}@if (u.event.frequency?.label) { · {{ u.event.frequency?.label }} }</span></span>
                @if (u.event.frequency?.once) { <span class="once">★</span> }
              </button>
            }
          }
          @if (facts().length) {
            <p class="d-label group">{{ 'family.facts' | t }}</p>
            @for (e of facts(); track e.id) {
              <button type="button" class="row" (click)="open({ type: 'event', event: e })">
                <i class="mark" [style.background]="kindColor(e)"></i>
                <span class="row-main"><b>{{ e.title }}</b><span>{{ sub(e) }}</span></span>
                @if (e.frequency?.once) { <span class="once">★</span> }
              </button>
            }
          }
          @for (g of readingGroups(); track g.school) {
            <p class="d-label group"><i class="dot" [style.background]="color(g.school)"></i>{{ store.schoolName(g.school) }}</p>
            @for (e of g.events; track e.id) {
              <button type="button" class="row" (click)="open({ type: 'event', event: e })">
                <i class="mark" [style.background]="valence(e)"></i>
                <span class="row-main"><b>{{ e.name }}</b><span>{{ e.title }}</span></span>
              </button>
            }
          }
          @if (!active().length) { <p class="muted">{{ 'home.nothing' | t }}</p> }
        }
      </aside>
      <nav class="m-switch d-seg">
        <button type="button" [class.on]="view() === 'body'" (click)="view.set('body')"><app-icon name="accessibility_new" [size]="17" /> {{ 'home.viewBody' | t }}</button>
        <button type="button" [class.on]="view() === 'events'" (click)="view.set('events')"><app-icon name="menu_book" [size]="17" /> {{ 'home.viewEvents' | t }}</button>
        <button type="button" [class.on]="view() === 'time'" (click)="view.set('time')"><app-icon name="timeline" [size]="17" /> {{ 'home.viewTime' | t }}</button>
      </nav>

      <section class="dock glass" [class.full]="tl.fullscreen()">
        <app-timeline
          [data]="merged()"
          [journal]="journal()"
          [at]="store.instant()"
          [loadedYears]="loadedYears()"
          [loadingYears]="tl.loadingYears()"
          [selectedId]="selectedEvent()?.id ?? null"
          (pick)="open({ type: 'event', event: $event })"
          (focusEvent)="tl.fullscreen.set(false); open({ type: 'event', event: $event })"
          (setAt)="store.at.set($event)"
          (fetchYear)="fetchYear($event)">
          <button type="button" class="d-btn full-toggle" (click)="tl.fullscreen.set(!tl.fullscreen())">
            <app-icon [name]="tl.fullscreen() ? 'close_fullscreen' : 'open_in_full'" [size]="15" />
            {{ (tl.fullscreen() ? 'timeline.exitFull' : 'timeline.full') | t }}
          </button>
        </app-timeline>
      </section>

      @if (store.loaded() && !store.profile()) {
        <div class="empty">
          <h1 class="d-title">{{ 'home.welcome' | t }}</h1>
          <p class="d-lede">{{ 'home.noProfile' | t }}</p>
          <a routerLink="/profilo" class="d-btn primary">{{ 'home.createProfile' | t }}</a>
        </div>
      }
    </div>
  `,
  styles: `
    :host { display: block; position: relative; height: calc(100dvh - var(--topbar-h, 56px) - var(--top-pad, 0px)); --dock-h: 42%; --side-w: 360px; --gap: 16px; }
    .stage { position: absolute; inset: 0; overflow: hidden; }
    app-body-sky { inset: 0 0 var(--dock-h) 0 !important; }

    .controls { position: absolute; top: var(--gap); left: 50%; transform: translateX(-50%); z-index: 4; display: grid; gap: 10px; justify-items: center; width: max-content; max-width: calc(100% - 2 * var(--side-w) - 4 * var(--gap)); }
    .schools { flex-wrap: wrap; justify-content: center; }
    .schools i { display: inline-block; width: 6px; height: 6px; border-radius: 50%; margin-right: 6px; vertical-align: middle; }

    .glance { position: absolute; top: var(--gap); left: var(--gap); width: var(--side-w); max-height: calc(100% - var(--dock-h) - 2 * var(--gap)); overflow: auto; padding: 18px 20px; display: grid; gap: 10px; align-content: start; z-index: 3; }
    .glance h2 { margin: 0; font: 500 24px/1.2 var(--font-title); }
    .glance p { margin: 0; line-height: 1.55; color: var(--text); }
    .rare { display: grid; gap: 2px; text-align: left; background: var(--gold-soft); border: 1px solid color-mix(in srgb, var(--gold) 35%, transparent); border-radius: var(--r-m); padding: 10px 12px; color: var(--text); cursor: pointer; font: inherit; }
    .rare b { font-weight: 600; }
    .rare span:last-child { color: var(--accent); font-size: 12.5px; }
    .glance-actions { display: flex; gap: 8px; align-items: center; justify-content: space-between; }
    .d-btn.small { padding: 4px 10px; font-size: 12px; }
    .error { color: var(--danger) !important; font-size: 13px; }

    .side { position: absolute; top: var(--gap); right: var(--gap); bottom: var(--dock-h); width: var(--side-w); overflow: auto; padding: 16px 14px 18px 18px; display: grid; gap: 4px; align-content: start; z-index: 3; }
    .week { position: absolute; left: var(--gap); bottom: calc(var(--dock-h) + var(--gap)); width: var(--side-w); padding: 12px 16px; display: grid; gap: 6px; z-index: 3; cursor: pointer; text-align: left; }
    .week b { font: 500 16px/1.3 var(--font-title); }
    .week p { margin: 0; font-size: 13.5px; line-height: 1.5; }
    .side-head { display: grid; gap: 4px; margin-bottom: 8px; }
    .side-head h2 { margin: 0; font: 500 24px var(--font-title); }
    .group { margin: 12px 0 4px; display: flex; align-items: center; gap: 6px; }
    .dot { width: 6px; height: 6px; border-radius: 50%; }
    .row { display: grid; grid-template-columns: 3px minmax(0, 1fr) auto; gap: 10px; align-items: center; text-align: left; background: transparent; border: 0; border-radius: var(--r-s); padding: 8px 8px 8px 6px; color: var(--text); cursor: pointer; font: inherit; transition: background 0.2s var(--ease); }
    .row:hover { background: rgba(242, 232, 210, 0.06); }
    .mark { align-self: stretch; border-radius: 2px; }
    .row-main { display: grid; gap: 1px; min-width: 0; }
    .row-main b { font-weight: 500; font-size: 13.5px; }
    .row-main span { font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .once { color: var(--accent); }
    .back { justify-self: start; display: inline-flex; align-items: center; gap: 2px; background: transparent; border: 0; color: var(--accent); cursor: pointer; font: 500 13px var(--font-ui); padding: 4px 0 10px; }
    .side-toggle { display: none; }

    .dock { position: absolute; left: var(--gap); right: var(--gap); bottom: var(--gap); height: calc(var(--dock-h) - 2 * var(--gap)); z-index: 4; display: flex; flex-direction: column; overflow: hidden; transition: height 0.35s var(--ease); }
    .dock.full { top: var(--gap); height: auto; z-index: 8; }
    .dock app-timeline { flex: 1; min-height: 0; }
    .full-toggle { margin-left: auto; padding: 5px 11px; font-size: 12px; }

    .empty { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 14px; text-align: center; background: color-mix(in srgb, var(--bg) 86%, transparent); z-index: 9; padding: 20px; }

    @media (max-width: 1100px) {
      :host { --side-w: 300px; }
      .controls { max-width: calc(100% - 2 * var(--gap)); top: auto; bottom: calc(var(--dock-h) + var(--gap)); }
    }
    .m-switch { display: none; }
    @media (max-width: 820px) {
      /* Mobile is not a compact desktop: one thing at a time (the body, the events, the time), switched at the bottom. */
      :host { --gap: 10px; --bar: 52px; }
      app-body-sky { inset: 0 !important; }
      .controls { top: var(--gap); bottom: auto; max-width: calc(100% - 2 * var(--gap)); }
      .schools, .side, .dock, .full-toggle, .week, .layers { display: none; }
      .m-switch { display: inline-flex; position: absolute; left: 50%; transform: translateX(-50%); bottom: var(--gap); z-index: 9; white-space: nowrap; }
      .m-switch button { display: inline-flex; align-items: center; gap: 5px; }
      .glance { top: auto; bottom: calc(var(--gap) + var(--bar)); left: var(--gap); right: var(--gap); width: auto; max-height: 55%; padding: 12px 16px; gap: 6px; cursor: pointer; }
      .glance.open { cursor: default; }
      .glance h2 { font-size: 19px; }
      .glance:not(.open) > :not(h2):not(.d-kicker) { display: none; }
      .stage[data-view='events'] .side { display: grid; inset: var(--gap) var(--gap) calc(var(--gap) + var(--bar)); width: auto; z-index: 7; }
      .stage[data-view='time'] .dock { display: flex; top: var(--gap); bottom: calc(var(--gap) + var(--bar)); height: auto; z-index: 7; }
      .stage:not([data-view='body']) .glance, .stage:not([data-view='body']) .controls { display: none; }
    }
  `,
})
export class Home implements OnDestroy {
  protected readonly store = inject(Store);
  protected readonly tl = inject(TimelineState);
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);

  protected readonly selection = signal<Selection>(null);
  /** Mobile only: which of the three things fills the screen. */
  protected readonly view = signal<'body' | 'events' | 'time'>('body');
  protected readonly glanceOpen = signal(false);
  protected readonly upcoming = signal<Upcoming[]>([]);
  protected readonly week = signal<GlanceState | null>(null);
  protected readonly weekOpen = signal(false);
  /** Which layers of body nodes the 3D shows. */
  protected readonly layerGroups = [
    { key: 'all', ids: null },
    { key: 'body', ids: ['soma', 'systems'] },
    { key: 'psyche', ids: ['emotions', 'mind', 'temperament'] },
    { key: 'chinese', ids: ['zangfu', 'spirits', 'substances'] },
    { key: 'yoga', ids: ['chakras', 'nadis'] },
    { key: 'life', ids: ['domains'] },
  ];
  protected readonly layer = signal('all');
  protected readonly layerIds = computed(() => this.layerGroups.find((g) => g.key === this.layer())?.ids ?? null);
  protected readonly merged = computed(() => mergeYears(this.tl.years()));
  protected readonly loadedYears = computed(() => [...this.tl.years().keys()]);
  protected readonly selectedEvent = computed(() => { const s = this.selection(); return s?.type === 'event' ? s.event : null; });
  protected readonly selectedNode = computed(() => { const s = this.selection(); return s?.type === 'node' ? s.id : null; });
  protected readonly journal = signal<JournalDay[]>([]);
  protected readonly glance = signal<GlanceState | null>(null);
  protected readonly glanceBusy = signal(false);
  protected readonly glanceError = signal<string | null>(null);
  protected readonly tlWindow = computed(() => { const d = this.merged(); return d ? { from: new Date(d.from), to: new Date(d.to) } : null; });
  protected readonly allEvents = computed(() => {
    const byId = new Map<string, DEvent>();
    for (const e of this.merged()?.events ?? []) byId.set(e.id, e);
    for (const e of this.store.moment()?.events ?? []) byId.set(e.id, e);
    return [...byId.values()];
  });

  /** The events going on at the instant: facts by rarity, readings by weight. */
  protected readonly active = computed(() => this.store.moment()?.events ?? []);
  protected readonly facts = computed(() =>
    this.active().filter((e) => e.family === 'fact').sort((a, b) => rank(b) - rank(a)).slice(0, 14));
  protected readonly readingGroups = computed(() => {
    const by = new Map<string, DEvent[]>();
    for (const e of this.active().filter((x) => x.family === 'reading')) by.set(e.owner, [...(by.get(e.owner) ?? []), e]);
    return [...by.entries()].map(([school, list]) => ({ school, events: list.sort((a, b) => b.weight - a.weight).slice(0, 8) }));
  });
  protected readonly rare = computed(() => this.facts().find((e) => e.frequency?.once) ?? null);
  protected readonly staticHeadline = computed(() => this.i18n.t('home.staticHeadline', { n: this.active().length }));
  protected readonly dayLabel = computed(() => this.i18n.date(this.store.instant(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));

  private clock = 0;
  private seq = 0;

  constructor() {
    effect(() => {
      this.store.profile()?.schools;
      this.store.at();
      untracked(() => void this.store.refreshMoment());
    });
    // The timeline comes one year at a time: the instant's year automatically, the others on demand. New schools reload them.
    effect(() => {
      this.store.profile()?.schools;
      untracked(() => {
        const keep = [...this.tl.years().keys()];
        this.gen++;
        this.tl.years.set(new Map());
        for (const y of new Set([this.store.instant().getFullYear(), ...keep])) void this.fetchYear(y);
      });
    });
    effect(() => {
      const y = this.store.instant().getFullYear();
      untracked(() => void this.fetchYear(y));
    });
    effect(() => {
      const p = this.store.profile();
      untracked(() => {
        if (p) this.api.journal(p.id).then((j) => this.journal.set(j)).catch(() => undefined);
      });
    });
    effect(() => {
      const p = this.store.profile();
      const day = dayKey(this.store.instant());
      untracked(() => {
        this.glanceError.set(null);
        if (p) this.api.glance(p.id, day).then((g) => this.glance.set(g)).catch(() => this.glance.set(null));
      });
    });
    effect(() => {
      const p = this.store.profile();
      untracked(() => {
        if (!p) return;
        void this.loadUpcoming();
        this.api.week(p.id).then((w) => this.week.set(w)).catch(() => undefined);
      });
    });
    let ticks = 0;
    this.clock = window.setInterval(() => {
      if (!this.store.at()) void this.store.refreshMoment();
      if (++ticks % 12 === 0) void this.loadUpcoming();
    }, 5 * 60000);
  }

  ngOnDestroy(): void {
    clearInterval(this.clock);
  }

  protected open(sel: Selection): void {
    this.selection.set(sel);
    this.view.set('events');
  }

  private gen = 0;
  private inflight = new Set<string>();

  async fetchYear(year: number): Promise<void> {
    const p = this.store.profile();
    const key = `${this.gen}:${year}`;
    if (!p || this.tl.years().has(year) || this.inflight.has(key)) return;
    const gen = this.gen;
    this.inflight.add(key);
    this.tl.loadingYears.update((l) => [...l, year]);
    try {
      const data = await this.api.timeline(p.id, new Date(year, 0, 1).toISOString(), new Date(year + 1, 0, 1).toISOString());
      if (gen === this.gen) this.tl.years.update((m) => new Map(m).set(year, data));
    } catch (e) {
      this.store.error.set(errorText(e));
    } finally {
      this.inflight.delete(key);
      this.tl.loadingYears.update((l) => l.filter((x) => x !== year));
    }
  }

  /** In arrivo, and a browser notification for what is new (when the person asked for it in the profile). */
  private async loadUpcoming(): Promise<void> {
    const p = this.store.profile();
    if (!p) return;
    const list = await this.api.upcoming(p.id).catch(() => [] as Upcoming[]);
    this.upcoming.set(list.slice(0, 5));
    try {
      if (localStorage.getItem('dendera.notify') !== '1' || !('Notification' in window) || Notification.permission !== 'granted') return;
      const seen = new Set<string>(JSON.parse(localStorage.getItem('dendera.notified') ?? '[]'));
      for (const u of list.slice(0, 5)) {
        const key = `${u.event.rule}|${JSON.stringify(u.event.subjects)}|${u.at.slice(0, 10)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        new Notification(u.event.title, { body: [u.inDays, u.event.frequency?.label].filter(Boolean).join(' · '), icon: '/icons/icon-192.png', tag: key });
      }
      localStorage.setItem('dendera.notified', JSON.stringify([...seen].slice(-200)));
    } catch {
      /* no storage or notifications: nothing */
    }
  }

  protected async writeWeek(): Promise<void> {
    const p = this.store.profile();
    if (!p) return;
    this.glanceBusy.set(true);
    try {
      const n = await this.api.writeWeek(p.id);
      this.week.update((w) => ({ enabled: true, auto: w?.auto ?? false, narration: n }));
    } catch (e) {
      this.glanceError.set(errorText(e));
    } finally {
      this.glanceBusy.set(false);
    }
  }

  protected async writeGlance(force = false): Promise<void> {
    const p = this.store.profile();
    if (!p) return;
    this.glanceBusy.set(true);
    this.glanceError.set(null);
    try {
      const n = await this.api.writeGlance(p.id, dayKey(this.store.instant()), force);
      this.glance.update((g) => ({ enabled: true, auto: g?.auto ?? false, narration: n }));
    } catch (e) {
      this.glanceError.set(errorText(e));
    } finally {
      this.glanceBusy.set(false);
    }
  }

  protected sub(e: DEvent): string {
    return [e.passesLabel, e.frequency?.label].filter(Boolean).join(' · ') || this.i18n.date(e.start) + ' → ' + this.i18n.date(e.end);
  }
  protected color(id: string): string {
    return schoolColor(id);
  }
  protected valence(e: DEvent): string {
    return VALENCE_COLORS[e.valence ?? 'neutral'];
  }
  protected kindColor(e: DEvent): string {
    return visualOf(e.kind).color;
  }
}

function rank(e: DEvent): number {
  return (e.frequency?.once ? 100 : 0) + (e.frequency?.everyDays ? Math.min(50, e.frequency.everyDays / 365) : 0) + e.peaks.length;
}

function dayKey(d: Date): string {
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The loaded years as one timeline: events crossing New Year come from both years and are kept once. */
function mergeYears(years: Map<number, Timeline>): Timeline | null {
  const list = [...years.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  if (!list.length) return null;
  const events = new Map<string, DEvent>();
  for (const t of list) {
    for (const e of t.events) {
      const k = `${e.owner}|${e.rule}|${JSON.stringify(e.subjects)}|${e.start.slice(0, 10)}`;
      if (!events.has(k)) events.set(k, e);
    }
  }
  const tracks = new Map<string, Track>();
  for (const t of list) {
    for (const tr of t.tracks) {
      const prev = tracks.get(tr.key);
      tracks.set(tr.key, prev ? { ...prev, samples: [...prev.samples, ...tr.samples] } : tr);
    }
  }
  return { ...list[0], to: list[list.length - 1].to, events: [...events.values()], tracks: [...tracks.values()] };
}
