import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import type { SkyPick } from '../components/sky/layer';
import { SkyStage } from '../core/sky-stage';
import { DetailPanel, Selection } from '../components/detail-panel';
import { Glyph } from '../components/glyph';
import { EventsPanel } from '../components/events/events-panel';
import { GlanceBoard } from '../components/glance/board';
import { Suggestions } from '../components/glance/suggestions';
import { LevelPage } from '../components/glance/level-page';
import { Icon } from '../components/icon';
import { TimelineView } from '../components/timeline';
import { Api, errorText } from '../core/api';
import { I18n, TPipe } from '../core/i18n';
import { DEvent, JournalDaySummary, ThemeView, Timeline, Track, Upcoming } from '../core/models';
import { KeepScroll } from '../core/keep-scroll';
import { HOME_AREAS, LEVELS, Nav } from '../core/nav';
import { Store, TimelineState } from '../core/store';
import { schoolColor } from '../core/visuals';

const SPLIT_KEY = 'dendera.home.split';
function savedSplit(): number {
  try {
    const v = Number(localStorage.getItem(SPLIT_KEY));
    if (v >= 28 && v <= 75) return v;
  } catch { /* storage unavailable: the default */ }
  return 56;
}

/**
 * Oggi: the body inside its sky, always alive, and one panel beside it (over it on a phone) for what the URL says: the
 * glance and its levels, the events, the timeline, or the detail of something picked.
 */
@Component({
  selector: 'app-home',
  imports: [TimelineView, DetailPanel, GlanceBoard, LevelPage, Suggestions, EventsPanel, KeepScroll, TPipe, Icon, Glyph, RouterLink, MatMenuModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stage" [class.has-full]="!!full()" [class.phone]="nav3d().phone" [class.covered]="nav3d().phone && section() !== null" [style.--split]="split() + '%'">
      <div class="sky-tools">
      <button type="button" class="schools-btn" [matMenuTriggerFor]="schoolsMenu">
        @for (s of store.catalog()?.schools ?? []; track s.id) {
          <app-glyph [class.off]="!store.profile()?.schools?.includes(s.id)" [key]="'school:' + s.id" [size]="24" />
        }
        <span>{{ 'home.schools' | t }}</span>
      </button>
      @if (stage.sky(); as sky) {
        <button type="button" class="schools-btn" [matMenuTriggerFor]="layersMenu"><app-glyph key="overlay:stars" [size]="24" /><span>{{ 'sky.overlays' | t }}</span><small>{{ sky.overlayList().length }}/{{ sky.overlayDefs.length }}</small></button>
        <mat-menu #layersMenu="matMenu" class="schools-menu">
          <div class="layers-all" (click)="$event.stopPropagation()">
            <button type="button" (click)="sky.allOverlays(true)">{{ 'sky.all' | t }}</button><button type="button" (click)="sky.allOverlays(false)">{{ 'sky.none' | t }}</button>
          </div>
          @for (o of sky.overlayDefs; track o.key) {
            <button mat-menu-item type="button" role="menuitemcheckbox" [attr.aria-checked]="sky.overlayList().includes(o.key)" (click)="$event.stopPropagation(); sky.toggleOverlay(o.key)">
              <span class="school-row" [class.off]="!sky.overlayList().includes(o.key)"><app-glyph [key]="'overlay:' + o.key" [size]="28" /><span>{{ 'sky.overlay.' + o.key | t }}</span><i class="switch" style="--c: var(--azure, var(--accent))"></i></span>
            </button>
          }
        </mat-menu>
      }
      </div>
      <mat-menu #schoolsMenu="matMenu" class="schools-menu">
        @for (s of store.catalog()?.schools ?? []; track s.id) {
          <button mat-menu-item type="button" role="menuitemcheckbox" [attr.aria-checked]="store.profile()?.schools?.includes(s.id)"
            (click)="$event.stopPropagation(); store.toggleSchool(s.id)">
            <span class="school-row" [class.off]="!store.profile()?.schools?.includes(s.id)">
              <app-glyph [key]="'school:' + s.id" [size]="30" /><span>{{ s.name }}</span><i class="switch" [style.--c]="color(s.id)"></i>
            </span>
          </button>
        }
      </mat-menu>

      @if (closeUp()) {
        <nav class="groups" [attr.aria-label]="'home.layers' | t">
          @for (l of layerGroups; track l.key) {
            <button type="button" [class.on]="layer() === l.key" (click)="layer.set(l.key)">{{ 'home.layer.' + l.key | t }}</button>
          }
        </nav>
      }

      <div class="splitter" role="separator" aria-orientation="vertical" tabindex="0" [attr.aria-label]="'home.resize' | t" [attr.aria-valuenow]="split()"
        (pointerdown)="startResize($event)" (pointermove)="resize($event)" (pointerup)="endResize($event)" (pointercancel)="endResize($event)"
        (keydown.arrowLeft)="setSplit(split() + 2)" (keydown.arrowRight)="setSplit(split() - 2)"></div>

      <aside class="panel">
        @if (!nav3d().phone) {
          <nav class="tabs" role="tablist">
            @for (t of tabs; track t.key) {
              <button type="button" role="tab" [attr.aria-selected]="tab() === t.key" [class.on]="tab() === t.key" (click)="nav.go(t.path)">{{ t.label | t }}</button>
            }
            <button type="button" class="tab-full" (click)="toggleFull()" [attr.aria-label]="'timeline.full' | t"><app-icon [name]="full() ? 'close_fullscreen' : 'open_in_full'" [size]="16" /></button>
          </nav>
        }
        <section class="sec" [class.bare]="!level()" [class.off]="section() !== 'oggi'">
          <div class="sec-body" appKeepScroll>
            @if (level(); as l) {
              <app-level-page [kind]="l.kind" [subject]="l.subject" [story]="story()" />
            } @else {
              <app-glance-board [stories]="themes()" [fallback]="staticHeadline()" />
            }
          </div>
        </section>
        <section class="sec bare" [class.off]="section() !== 'dal-diario'">
          <div class="sec-body" appKeepScroll>@if (section() === 'dal-diario') { <app-suggestions (light)="lighted.set($event)" /> }</div>
        </section>
        <section class="sec" [class.off]="section() !== 'detail'">
          <div class="sec-body" appKeepScroll>
            @if (selection(); as sel) { <app-detail [sel]="sel" [events]="allEvents()" [window]="tlWindow()" (select)="open($event)" /> }
            @else if (missing()) { <p class="muted">{{ missing() }}</p> }
          </div>
        </section>
        <section class="sec bare" [class.off]="section() !== 'eventi'">
          <div class="sec-body" appKeepScroll>
            <app-events [events]="active()" [upcoming]="upcomingEvents()" [selectedId]="selectedEvent()?.id ?? null" [full]="full() && !nav3d().phone" [phone]="nav3d().phone"
              (pick)="open({ type: 'event', event: $event })" (hover)="hovered.set($event)" />
          </div>
        </section>
        <section class="sec" [class.off]="section() !== 'tempo'">
          <div class="sec-body tl">
            <app-timeline
              [data]="merged()"
              [journal]="journal()"
              [at]="store.at()"
              [start]="tlStart()"
              [phone]="nav3d().phone"
              [tools]="nav.sheet() === 'controlli'"
              [loadedYears]="loadedYears()"
              [loadingYears]="tl.loadingYears()"
              [selectedId]="selectedEvent()?.id ?? null"
              (pick)="open({ type: 'event', event: $event })"
              (windowChange)="onWindow($event)"
              (setAt)="store.at.set($event)"
              (fetchYear)="fetchYear($event)" />
          </div>
        </section>
      </aside>

      @if (nav3d().phone && (section() === null || section() === 'tempo')) {
        <button type="button" class="fab" (click)="nav.sheet() ? nav.close('foglio') : nav.openSheet('controlli')" [attr.aria-label]="'nav.controls' | t"><app-icon name="tune" [size]="22" /></button>
      }
      @if (nav3d().phone && nav.sheet() === 'controlli' && section() === null && stage.sky(); as sky) {
        <div class="scrim" (click)="nav.close('foglio')"></div>
        <div class="sheet">
          <div class="sheet-row">
            <button type="button" [class.on]="!sky.solarView()" (click)="sky.view('sky')">{{ 'sky.view.sky' | t }}</button>
            <button type="button" [class.on]="sky.solarView()" (click)="sky.view('solar')">{{ 'sky.view.solar' | t }}</button>
          </div>
          <div class="sheet-grid">
            @for (o of sky.overlayDefs; track o.key) {
              <button type="button" [class.on]="sky.overlayList().includes(o.key)" (click)="sky.toggleOverlay(o.key)"><app-glyph [key]="'overlay:' + o.key" [size]="28" />{{ 'sky.overlay.' + o.key | t }}</button>
            }
          </div>
          @if (closeUp()) {
            <div class="sheet-row">@for (l of layerGroups; track l.key) { <button type="button" [class.on]="layer() === l.key" (click)="layer.set(l.key)">{{ 'home.layer.' + l.key | t }}</button> }</div>
          }
          <div class="sheet-grid">
            @for (s of store.catalog()?.schools ?? []; track s.id) {
              <button type="button" [class.on]="store.profile()?.schools?.includes(s.id)" (click)="store.toggleSchool(s.id)"><app-glyph [key]="'school:' + s.id" [size]="28" />{{ s.name }}</button>
            }
          </div>
        </div>
      }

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
    :host { display: block; position: relative; height: calc(100dvh - var(--top-pad, 0px)); margin-top: calc(-1 * var(--topbar-h, 56px)); --gap: 16px; --head: var(--topbar-h, 56px); }
    /* The 3D is behind, owned by the app: here only what floats over it takes the pointer. */
    :host, .stage { pointer-events: none; }
    .stage > * { pointer-events: auto; }
    .stage { position: absolute; inset: 0; overflow: hidden; --panel-w: var(--split, 56%); }
    .sec.bare { background: none; border: 0; }
    .sec.bare .sec-body { padding: 0; }
    .sky-tools { position: absolute; top: calc(var(--head) + 4px); left: var(--gap); z-index: 4; display: flex; flex-wrap: wrap; gap: 8px; max-width: calc(100% - var(--panel-w) - 2 * var(--gap)); }
    .schools-btn small { color: var(--muted); font: 500 12px var(--font-mono); margin-left: 6px; }
    .layers-all { display: flex; gap: 6px; padding: 6px 10px 8px; }
    .layers-all button { flex: 1; min-height: 36px; border: 0; border-radius: 10px; background: var(--surface-raised); color: var(--text); font: 600 13px var(--font-ui); cursor: pointer; }
    .schools-btn { display: flex; align-items: center; gap: 4px; height: 40px; padding: 0 14px 0 10px;
      background: var(--surface); border: 1px solid var(--line-strong); border-radius: 999px; color: var(--text); cursor: pointer; font: 600 13px var(--font-ui); }
    .schools-btn span { margin-left: 6px; }
    .schools-btn app-glyph.off { opacity: 0.25; filter: grayscale(1); }
    .school-row { display: flex; align-items: center; gap: 12px; width: 100%; }
    .school-row > span { flex: 1; min-width: 0; white-space: normal; line-height: 1.3; }
    .school-row.off app-glyph { opacity: 0.35; filter: grayscale(1); }
    .school-row.off > span { color: var(--muted); }
    .switch { margin-left: auto; width: 28px; height: 16px; border-radius: 999px; background: var(--c); position: relative; flex: none; }
    .switch::after { content: ''; position: absolute; top: 2px; right: 2px; width: 12px; height: 12px; border-radius: 50%; background: #fff; transition: right 0.2s var(--ease); }
    .school-row.off .switch { background: var(--line-strong); }
    .school-row.off .switch::after { right: 14px; }
    .groups { position: absolute; top: 50%; transform: translateY(-50%); right: calc(var(--panel-w) + var(--gap)); z-index: 4; display: grid; gap: 4px; animation: rise-in 0.3s var(--ease) both; }
    .groups button { background: var(--surface); border: 1px solid var(--line); border-radius: 999px; color: var(--muted); padding: 7px 14px; cursor: pointer; font: 600 12.5px var(--font-ui); }
    .groups button.on { color: var(--text); background: var(--primary-soft); border-color: color-mix(in srgb, var(--accent) 55%, transparent); }
    @keyframes rise-in { from { opacity: 0; } to { opacity: 1; } }
    .splitter { position: absolute; top: var(--head); bottom: var(--gap); right: calc(var(--panel-w) - 9px); width: 10px; z-index: 6; cursor: col-resize; touch-action: none; }
    .splitter::after { content: ''; position: absolute; left: 3px; top: 50%; height: 56px; width: 4px; transform: translateY(-50%); border-radius: 2px; background: var(--line-strong); transition: background 0.2s, height 0.2s; }
    .splitter:hover::after, .splitter:focus-visible::after { background: var(--accent); height: 96px; }
    .stage.has-full .sky-tools, .stage.has-full .groups, .stage.has-full .splitter { display: none; }

    .panel { position: absolute; top: calc(var(--head) + 4px); right: var(--gap); bottom: var(--gap); width: calc(var(--panel-w) - var(--gap)); display: flex; flex-direction: column; gap: 10px; z-index: 5; }
    .stage.has-full .panel { left: 0; right: 0; bottom: 0; top: var(--head); width: auto; gap: 0; }
    .stage.has-full .sec, .stage.phone .sec { border: 0; border-radius: 0; background: var(--bg); }
    .stage.has-full .tabs { border-radius: 0; border-width: 0 0 1px; }
    .tabs { flex: 0 0 auto; display: flex; gap: 4px; padding: 4px; background: var(--surface); border: 1px solid var(--line); border-radius: 999px; }
    .tabs button { flex: 1; background: transparent; border: 0; border-radius: 999px; padding: 8px 6px; color: var(--muted); cursor: pointer; font: 600 13px var(--font-ui); }
    .tabs button:hover { color: var(--text); }
    .tabs button.on { background: var(--primary-soft); color: var(--primary); }
    .tabs .tab-full { flex: 0 0 40px; }
    .sec { flex: 1 1 0; background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-l); display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
    .sec.off { display: none; }
    .sec-body { flex: 1; min-height: 0; overflow-y: auto; padding: 16px; overscroll-behavior: contain; }
    .sec-body.tl { padding: 0; display: flex; overflow: hidden; }
    .tl app-timeline { flex: 1; min-width: 0; min-height: 0; }

    .fab { position: absolute; right: 14px; bottom: 14px; width: 52px; height: 52px; border-radius: 50%; border: 1px solid var(--line-strong); background: var(--surface-solid); color: var(--accent); z-index: 8; display: grid; place-items: center; cursor: pointer; }
    .scrim { position: absolute; inset: 0; z-index: 9; }
    .sheet { position: absolute; left: 0; right: 0; bottom: 0; z-index: 10; max-height: 70%; overflow-y: auto; display: grid; gap: 14px; padding: 18px 16px; background: var(--surface-solid); border-radius: 20px 20px 0 0; }
    .sheet button { min-height: 44px; display: flex; align-items: center; gap: 10px; padding: 4px 12px; border: 1px solid var(--line); border-radius: 12px; background: none; color: var(--muted); font: 500 13px var(--font-ui); text-align: left; cursor: pointer; }
    .sheet button.on { border-color: var(--primary); color: var(--text); background: var(--primary-soft); }
    .sheet button:not(.on) app-glyph { opacity: 0.4; filter: grayscale(1); }
    .sheet-row { display: flex; flex-wrap: wrap; gap: 8px; }
    .sheet-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .empty { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 14px; text-align: center; background: color-mix(in srgb, var(--bg) 86%, transparent); z-index: 9; padding: 20px; }

    @media (max-width: 820px) {
      :host { margin-top: 0; height: calc(100dvh - var(--phone-top) - var(--phone-sky) - var(--phone-bar)); }
      .stage { --panel-w: 0px; }
      .splitter, .sky-tools, .groups { display: none; }
      .panel { inset: 0; width: auto; display: none; }
      .stage.covered .panel { display: flex; }
    }
  `,
})
export class Home implements OnDestroy {
  protected readonly store = inject(Store);
  protected readonly tl = inject(TimelineState);
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);

  protected readonly nav = inject(Nav);
  protected readonly stage = inject(SkyStage);
  private readonly mobile = this.stage.phone;
  protected readonly nav3d = computed(() => ({ phone: this.mobile() }));
  private readonly place = computed(() => this.nav.place());
  protected readonly tabs = [
    { key: 'oggi', path: ['oggi'], label: 'nav.area.oggi' }, { key: 'dal-diario', path: ['oggi', 'dal-diario'], label: 'nav.dalDiario' },
    { key: 'eventi', path: ['eventi'], label: 'nav.area.eventi' }, { key: 'tempo', path: ['tempo'], label: 'nav.area.tempo' },
  ];
  /** What the panel shows; null = only the 3D (a phone on Cielo or Corpo). */
  protected readonly section = computed<'oggi' | 'dal-diario' | 'detail' | 'eventi' | 'tempo' | null>(() => {
    const { area, parts } = this.place();
    if (area === 'oggi') return parts[0] === 'dal-diario' ? 'dal-diario' : 'oggi';
    if (parts[0] && (area === 'cielo' || area === 'corpo' || area === 'eventi')) return 'detail';
    if (area === 'eventi' || area === 'tempo') return area;
    return this.mobile() ? null : 'oggi';
  });
  protected readonly tab = computed(() => { const s = this.section(); return s === 'detail' ? (this.place().area === 'eventi' ? 'eventi' : null) : s; });
  protected readonly full = computed(() => this.place().query['pieno'] === '1' && !this.mobile());
  protected readonly level = computed(() => {
    const { area, parts } = this.place();
    if (area !== 'oggi' || !parts[0]) return null;
    if (parts[0] === 'storia') return parts[1] ? { kind: 'story', subject: parts[1] } : null;
    const l = LEVELS.find((x) => x.path === parts[0]);
    return l ? { kind: l.kind, subject: parts[1] ?? 'now' } : null;
  });
  protected readonly story = computed(() => { const l = this.level(); return l?.kind === 'story' ? (this.themes().find((t) => t.id === l.subject) ?? null) : null; });
  /** Events opened by a link, fetched because no loaded window has them. */
  private readonly fetched = signal(new Map<string, DEvent | null>());
  protected readonly selection = computed<Selection>(() => {
    const { area, parts } = this.place();
    const id = parts[0];
    if (!id) return null;
    if (area === 'corpo') return this.store.node(id) ? { type: 'node', id } : null;
    if (area === 'eventi') {
      const e = this.allEvents().find((x) => x.key === id) ?? this.fetched().get(id);
      return e ? { type: 'event', event: e } : null;
    }
    if (area === 'cielo') {
      const cut = id.indexOf('~');
      const kind = (cut > 0 ? id.slice(0, cut) : 'planet') as SkyPick['kind'];
      const key = cut > 0 ? id.slice(cut + 1) : id;
      return { type: 'sky', pick: { kind, id: key, name: parts[1] ?? this.i18n.t(`planet.${key}`) } };
    }
    return null;
  });
  protected readonly missing = computed(() => (this.place().area === 'eventi' && this.fetched().get(this.place().parts[0]) === null ? this.i18n.t('events.gone') : null));
  protected readonly hovered = signal<DEvent | null>(null);
  /** The suggestion under the pointer or open: its event and its node light up. */
  protected readonly lighted = signal<{ event: DEvent; node: string } | null>(null);
  private readonly suggested = computed(() => (this.section() === 'dal-diario' ? this.lighted() : null));
  protected readonly lit = computed(() => this.suggested()?.event ?? this.hovered() ?? this.selectedEvent());
  protected readonly tlStart = computed(() => {
    const { area, query } = this.place();
    const [from, to] = [Date.parse(query['da']), Date.parse(query['a'])];
    return area === 'tempo' && to > from ? { from, to } : null;
  });
  protected readonly upcomingEvents = computed(() => this.upcoming().map((u) => u.event));
  protected readonly themes = signal<ThemeView[]>([]);
  protected readonly upcoming = signal<Upcoming[]>([]);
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
  protected readonly closeUp = this.stage.closeUp;
  /** Width of the right panel, as a percentage of the page; the user drags the line between it and the 3D. */
  protected readonly split = this.stage.split;
  private resizing = false;
  protected readonly layerIds = computed(() => this.layerGroups.find((g) => g.key === this.layer())?.ids ?? null);
  protected readonly merged = computed(() => mergeYears(this.tl.years()));
  protected readonly loadedYears = computed(() => [...this.tl.years().keys()]);
  protected readonly selectedEvent = computed(() => { const s = this.selection(); return s?.type === 'event' ? s.event : null; });
  protected readonly selectedNode = computed(() => { const s = this.selection(); return s?.type === 'node' ? s.id : null; });
  protected readonly litNode = computed(() => this.suggested()?.node ?? this.selectedNode());
  protected readonly journal = signal<JournalDaySummary[]>([]);
  protected readonly tlWindow = computed(() => { const d = this.merged(); return d ? { from: new Date(d.from), to: new Date(d.to) } : null; });
  protected readonly allEvents = computed(() => {
    const byId = new Map<string, DEvent>();
    for (const e of this.merged()?.events ?? []) byId.set(e.id, e);
    for (const e of this.store.moment()?.events ?? []) byId.set(e.id, e);
    return [...byId.values()];
  });

  /** The events going on at the instant: facts by rarity, readings by weight. */
  protected readonly active = computed(() => this.store.moment()?.events ?? []);
  protected readonly staticHeadline = computed(() => this.i18n.t('home.staticHeadline', { n: this.active().length }));
  private readonly dayKey = computed(() => dayKey(this.store.settledInstant()));

  private clock = 0;

  constructor() {
    this.split.set(savedSplit());
    // What the 3D shows; its own filter lives only while the view is on the body.
    effect(() => {
      const [event, node, layers] = [this.lit(), this.litNode(), this.layerIds()];
      untracked(() => { this.stage.event.set(event); this.stage.node.set(node); this.stage.layers.set(layers); });
    });
    effect(() => { if (!this.closeUp()) untracked(() => this.layer.set('all')); });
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
        if (p) this.api.journalDays(p.id).then((j) => this.journal.set(j)).catch(() => undefined);
      });
    });
    effect(() => {
      this.store.profile();
      this.dayKey();
      untracked(() => void this.loadThemes());
    });
    effect(() => {
      const p = this.store.profile();
      untracked(() => {
        if (!p) return;
        void this.loadUpcoming();
      });
    });
    // An event asked by its key, and the name of what is open for the breadcrumb.
    effect(() => {
      const { area, parts } = this.place();
      const id = this.store.profile()?.id;
      const key = parts[0];
      if (area !== 'eventi' || !key || !id || this.selection() || this.fetched().has(key)) return;
      untracked(() => this.api.event(id, key).then((e) => this.fetched.update((m) => new Map(m).set(key, e))).catch(() => this.fetched.update((m) => new Map(m).set(key, null))));
    });
    effect(() => {
      const s = this.selection();
      const st = this.story();
      if (!(HOME_AREAS as readonly string[]).includes(this.place().area)) return;
      const name = s?.type === 'event' ? s.event.title : s?.type === 'sky' ? s.pick.name : st ? (st.narration?.headline ?? st.title) : null;
      untracked(() => { if (this.place().parts[0] !== 'dal-diario') this.nav.leaf.set(name); });
    });
    let ticks = 0;
    this.clock = window.setInterval(() => {
      if (++ticks % 12 === 0) void this.loadUpcoming();
    }, 5 * 60000);
  }

  ngOnDestroy(): void {
    clearInterval(this.clock);
  }

  protected toggleFull(): void {
    if (this.full()) this.nav.close('pieno');
    else this.nav.over({ pieno: 1 });
  }

  @HostListener('document:keydown.escape')
  protected escape(): void {
    if (this.full()) this.nav.close('pieno');
  }

  /** The timeline's window is part of its link. */
  protected onWindow(w: { from: Date; to: Date }): void {
    if (this.place().area !== 'tempo') return;
    this.nav.adjust({ da: w.from.toISOString().slice(0, 16) + 'Z', a: w.to.toISOString().slice(0, 16) + 'Z' });
  }

  private async loadThemes(): Promise<void> {
    const p = this.store.profile();
    if (p) this.themes.set(await this.api.themes(p.id, this.store.settledInstant().toISOString()).catch(() => []));
  }

  protected open(sel: Selection): void {
    if (sel?.type === 'event') {
      this.fetched.update((m) => new Map(m).set(sel.event.key, sel.event));
      this.nav.go(['eventi', sel.event.key]);
    } else if (sel?.type === 'node') this.nav.go(['corpo', sel.id]);
    else if (sel?.type === 'sky') this.nav.sky(sel.pick);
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

  protected startResize(e: PointerEvent): void {
    this.resizing = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  }
  protected resize(e: PointerEvent): void {
    if (!this.resizing) return;
    const r = (e.target as HTMLElement).parentElement!.getBoundingClientRect();
    this.setSplit(((r.right - e.clientX) / r.width) * 100);
  }
  protected endResize(e: PointerEvent): void {
    this.resizing = false;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  }
  protected setSplit(percent: number): void {
    const v = Math.round(Math.max(28, Math.min(75, percent)) * 10) / 10;
    this.split.set(v);
    try { localStorage.setItem(SPLIT_KEY, String(v)); } catch { /* not kept */ }
  }
  protected color(id: string): string {
    return schoolColor(id);
  }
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
