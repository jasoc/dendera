import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatChipsModule } from '@angular/material/chips';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { BodySky, SkyPick } from '../components/body-sky';
import { DetailPanel, Selection } from '../components/detail-panel';
import { Glyph } from '../components/glyph';
import { Icon } from '../components/icon';
import { TimelineView } from '../components/timeline';
import { Api, errorText } from '../core/api';
import { I18n, TPipe } from '../core/i18n';
import { DEvent, GlanceState, JournalDay, ThemeView, Timeline, Track, Upcoming } from '../core/models';
import { Store, TimelineState } from '../core/store';
import { VALENCE_COLORS, schoolColor, visualOf } from '../core/visuals';

/**
 * Oggi: the body inside its sky at the chosen instant. The day in words on the left (the AI's glance, or the static
 * summary), the events going on at that instant in a panel on the right (facts first, then the readings of each
 * school; one click opens its detail in the same panel), the timeline below, full screen on demand.
 */
const SPLIT_KEY = 'dendera.home.split';
function savedSplit(): number {
  try {
    const v = Number(localStorage.getItem(SPLIT_KEY));
    if (v >= 28 && v <= 75) return v;
  } catch { /* storage unavailable: the default */ }
  return 56;
}

@Component({
  selector: 'app-home',
  imports: [BodySky, TimelineView, DetailPanel, TPipe, Icon, Glyph, RouterLink, MatButtonModule, MatButtonToggleModule, MatChipsModule, MatMenuModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stage" [attr.data-view]="view()" [class.has-full]="!!full()" [style.--split]="split() + '%'">
      <app-body-sky
        [moment]="store.moment()"
        [selectedEvent]="selectedEvent()"
        [selectedNode]="selectedNode()"
        [relations]="store.relations()"
        [layers]="layerIds()"
        (closeUp)="onCloseUp($event)"
        (nodePick)="open({ type: 'node', id: $event })"
        (pick)="onSkyPick($event)" />

      <button type="button" class="schools-btn" [matMenuTriggerFor]="schoolsMenu">
        @for (s of store.catalog()?.schools ?? []; track s.id) {
          <app-glyph [class.off]="!store.profile()?.schools?.includes(s.id)" [key]="'school:' + s.id" [size]="24" />
        }
        <span>{{ 'home.schools' | t }}</span>
      </button>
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
        <nav class="tabs" role="tablist">
          @for (t of tabs; track t) {
            <button type="button" role="tab" [attr.aria-selected]="tab() === t" [class.on]="tab() === t" (click)="showTab(t)">{{ 'home.sec.' + t | t }}</button>
          }
        </nav>
        <!-- 1. Glance: the day, the week, the long stories (one card each) -->
        <section class="sec sec-glance" role="tabpanel" [class.off]="tab() !== 'glance'" [class.full]="full() === 'glance'">
          <header class="sec-head">
            <span class="d-kicker">{{ 'home.sec.glance' | t }}</span>
            <span class="sec-sub">{{ dayLabel() }}</span>
            <span class="sec-actions">
              <button matIconButton class="icon-btn" (click)="toggleFull('glance')" [attr.aria-label]="'timeline.full' | t"><app-icon [name]="full() === 'glance' ? 'close_fullscreen' : 'open_in_full'" [size]="16" /></button>
            </span>
          </header>
          <div class="sec-body cards" [class.focus]="!!openCard()">
            <article class="card day" [class.open]="openCard() === 'day'" (click)="openCard.set('day')">
              @if (openCard() === 'day') { <button type="button" class="card-back" (click)="$event.stopPropagation(); openCard.set(null)"><app-icon name="chevron_left" [size]="18" /> {{ 'home.allCards' | t }}</button> }
              <p class="d-label">{{ 'home.card.day' | t }}</p>
              @if (glance()?.narration; as n) {
                <h3>{{ n.headline }}</h3>
                @for (p of n.paragraphs; track $index) { <p>{{ p.text }}</p> }
                <button type="button" matButton="tonal" class="small" (click)="$event.stopPropagation(); writeGlance(true)" [disabled]="glanceBusy()">{{ (glanceBusy() ? 'home.aiBusy' : 'home.aiAgain') | t }}</button>
              } @else {
                <h3>{{ staticHeadline() }}</h3>
                @if (glance()?.enabled) {
                  <button type="button" matButton="tonal" class="small" (click)="$event.stopPropagation(); writeGlance()" [disabled]="glanceBusy()"><app-icon name="auto_awesome" [size]="15" /> {{ (glanceBusy() ? 'home.aiBusy' : 'home.aiAsk') | t }}</button>
                } @else {
                  <a routerLink="/profilo" matButton="tonal" class="small">{{ 'home.aiSetup' | t }}</a>
                }
              }
              @if (glanceError()) { <p class="error">{{ glanceError() }}</p> }
            </article>
            @for (t of themes(); track t.id) {
              <article class="card theme" [class.open]="openCard() === t.id" (click)="openCard.set(t.id)" [style.--i]="$index + 1">
                @if (openCard() === t.id) { <button type="button" class="card-back" (click)="$event.stopPropagation(); openCard.set(null)"><app-icon name="chevron_left" [size]="18" /> {{ 'home.allCards' | t }}</button> }
                <p class="d-label">{{ 'home.card.theme' | t }} · {{ span(t.start, t.end) }}</p>
                @if (t.narration; as n) {
                  <h3>{{ n.headline }}</h3>
                  @for (p of n.paragraphs; track $index) { <p>{{ p.text }}</p> }
                } @else {
                  <h3>{{ t.title }}</h3>
                }
                <mat-chip-set class="members">
                  @for (m of t.members.slice(0, 5); track m.id) {
                    <mat-chip (click)="$event.stopPropagation(); open({ type: 'event', event: m })">{{ m.title }}</mat-chip>
                  }
                </mat-chip-set>
                @if (glance()?.enabled) {
                  <button type="button" matButton="tonal" class="small" (click)="$event.stopPropagation(); writeTheme(t.id, !!t.narration)" [disabled]="themeBusy() === t.id">
                    {{ (themeBusy() === t.id ? 'home.aiBusy' : t.narration ? 'home.aiAgain' : 'home.aiAsk') | t }}
                  </button>
                }
              </article>
            }
            @if (week()?.narration; as w) {
              <article class="card" [class.open]="openCard() === 'week'" (click)="openCard.set('week')">
                @if (openCard() === 'week') { <button type="button" class="card-back" (click)="$event.stopPropagation(); openCard.set(null)"><app-icon name="chevron_left" [size]="18" /> {{ 'home.allCards' | t }}</button> }
                <p class="d-label">{{ 'home.week' | t }}</p>
                <h3>{{ w.headline }}</h3>
                @for (p of w.paragraphs; track $index) { <p>{{ p.text }}</p> }
              </article>
            }
          </div>
        </section>

        <!-- 2. Selection: what is picked (in the 3D, an event, a node) with its relations -->
        <section class="sec sec-sel" role="tabpanel" [class.off]="tab() !== 'sel'" [class.full]="full() === 'sel'">
            <header class="sec-head">
              <span class="d-kicker">{{ 'home.sec.sel' | t }}</span>
              <span class="sec-actions">
                <button matIconButton class="icon-btn" (click)="toggleFull('sel')"><app-icon [name]="full() === 'sel' ? 'close_fullscreen' : 'open_in_full'" [size]="16" /></button>
                <button matIconButton class="icon-btn" (click)="selection.set(null)" [attr.aria-label]="'common.close' | t"><app-icon name="close" [size]="16" /></button>
              </span>
            </header>
            <div class="sec-body list">
              @if (selection(); as sel) {
                <app-detail [sel]="sel" [events]="allEvents()" [window]="tlWindow()" (select)="open($event)" />
              } @else {
                <p class="muted">{{ 'home.selectHint' | t }}</p>
              }
            </div>
          </section>

        <!-- 3. Events now: the facts on the left, the readings they cause on the right -->
        <section class="sec sec-events" role="tabpanel" [class.off]="tab() !== 'events'" [class.full]="full() === 'events'">
          <header class="sec-head">
            <span class="d-kicker">{{ 'home.sec.events' | t }}</span>
            <span class="sec-sub">{{ 'home.eventsTitle' | t: { n: active().length } }}</span>
            <span class="sec-actions">
              <button matIconButton class="icon-btn" (click)="toggleFull('events')"><app-icon [name]="full() === 'events' ? 'close_fullscreen' : 'open_in_full'" [size]="16" /></button>
            </span>
          </header>
          <div class="sec-body flow">
            @if (upcoming().length) {
              <p class="d-label group">{{ 'home.upcoming' | t }}</p>
              @for (u of upcoming(); track u.event.id) {
                <button type="button" class="row" (click)="open({ type: 'event', event: u.event })">
                  <app-glyph [key]="'kind:' + u.event.kind" [size]="30" />
                  <span class="row-main"><b>{{ u.event.title }}</b><span>{{ u.inDays }}@if (u.event.frequency?.label) { · {{ u.event.frequency?.label }} }</span></span>
                </button>
              }
            }
            <div class="flow-cols"><span class="d-label">{{ 'home.flow.facts' | t }}</span><span></span><span class="d-label">{{ 'home.flow.readings' | t }}</span></div>
            @for (g of tiers(); track g.tier) {
              <button type="button" class="tier-head" (click)="toggleTier(g.tier)">
                <span class="d-label">{{ 'home.tier.' + g.tier | t }}</span><span class="count">{{ g.items.length + g.loose.length }}</span>
                <app-icon [name]="tierOpen(g.tier) ? 'expand_more' : 'chevron_right'" [size]="16" />
              </button>
              @if (tierOpen(g.tier)) {
                @for (it of g.items; track it.fact.id) {
                  <div class="flow-row" [class.alone]="!it.readings.length">
                    <button type="button" class="node fact" [class.on]="selectedEvent()?.id === it.fact.id" (click)="open({ type: 'event', event: it.fact })" [style.--c]="kindColor(it.fact)">
                      <app-glyph [key]="'kind:' + it.fact.kind" [size]="28" /><b>@if (it.fact.frequency?.once) { <span class="once">★</span> }{{ it.fact.title }}</b><span>{{ sub(it.fact) }}</span>
                    </button>
                    <span class="wire"></span>
                    <div class="outs">
                      @for (r of it.readings.slice(0, openFacts().has(it.fact.id) ? 99 : 3); track r.id) {
                        <button type="button" class="node reading" [class.on]="selectedEvent()?.id === r.id" (click)="open({ type: 'event', event: r })" [style.--c]="valence(r)">
                          <app-glyph [key]="'school:' + r.school" [size]="28" /><b>{{ r.name }}</b><span><em class="fam" [style.color]="color(r.school ?? '')">{{ store.schoolName(r.school) }}</em> {{ r.valenceLabel }}</span>
                        </button>
                      }
                      @if (it.readings.length > 3 && !openFacts().has(it.fact.id)) {
                        <button type="button" class="more" (click)="openFact(it.fact.id)">{{ 'home.moreReadings' | t: { n: it.readings.length - 3 } }}</button>
                      }
                    </div>
                  </div>
                }
                @for (r of g.loose; track r.id) {
                  <div class="flow-row">
                    <span class="node source"><app-glyph [key]="'kind:' + r.kind" [size]="28" /><b>{{ r.title }}</b><span>{{ 'home.flow.signal' | t }}</span></span>
                    <span class="wire"></span>
                    <div class="outs">
                      <button type="button" class="node reading" [class.on]="selectedEvent()?.id === r.id" (click)="open({ type: 'event', event: r })" [style.--c]="valence(r)">
                        <app-glyph [key]="'school:' + r.school" [size]="28" /><b>{{ r.name }}</b><span><em class="fam" [style.color]="color(r.school ?? '')">{{ store.schoolName(r.school) }}</em> {{ r.valenceLabel }}</span>
                      </button>
                    </div>
                  </div>
                }
              }
            }
            @if (!active().length) { <p class="muted">{{ 'home.nothing' | t }}</p> }
          </div>
        </section>

        <!-- 3. Timeline -->
        <section class="sec sec-time" role="tabpanel" [class.off]="tab() !== 'time'" [class.full]="full() === 'time'">
          <header class="sec-head">
            <span class="d-kicker">{{ 'home.sec.time' | t }}</span>
            <span class="sec-actions">
              <button matIconButton class="icon-btn" (click)="toggleFull('time')"><app-icon [name]="full() === 'time' ? 'close_fullscreen' : 'open_in_full'" [size]="16" /></button>
            </span>
          </header>
          <div class="sec-body tl">
            <app-timeline
              [data]="merged()"
              [journal]="journal()"
              [at]="store.instant()"
              [loadedYears]="loadedYears()"
              [loadingYears]="tl.loadingYears()"
              [selectedId]="selectedEvent()?.id ?? null"
              (pick)="open({ type: 'event', event: $event })"
              (focusEvent)="full.set(null); open({ type: 'event', event: $event })"
              (setAt)="store.at.set($event)"
              (fetchYear)="fetchYear($event)" />
          </div>
        </section>
      </aside>

      <nav class="m-switch d-seg">
        <button type="button" [class.on]="view() === 'body'" (click)="view.set('body')"><app-icon name="accessibility_new" [size]="17" /></button>
        <button type="button" [class.on]="view() === 'glance'" (click)="view.set('glance'); showTab('glance')"><app-icon name="auto_awesome" [size]="17" /></button>
        <button type="button" [class.on]="view() === 'events'" (click)="view.set('events'); showTab('events')"><app-icon name="menu_book" [size]="17" /></button>
        <button type="button" [class.on]="view() === 'time'" (click)="view.set('time'); showTab('time')"><app-icon name="timeline" [size]="17" /></button>
      </nav>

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
    .stage { position: absolute; inset: 0; overflow: hidden; --panel-w: var(--split, 56%); }
    /* The 3D fills the space left of the panel: the person sits left of centre. */
    app-body-sky { inset: 0 var(--panel-w) 0 0 !important; transition: opacity 0.3s var(--ease); }
    .stage.has-full app-body-sky { opacity: 0; pointer-events: none; }

    .schools-btn { position: absolute; top: calc(var(--head) + 4px); left: var(--gap); z-index: 4; display: flex; align-items: center; gap: 4px; height: 40px; padding: 0 14px 0 10px;
      background: var(--surface); border: 1px solid var(--line-strong); border-radius: 999px; color: var(--text); cursor: pointer; font: 600 13px var(--font-ui); }
    .schools-btn span { margin-left: 6px; }
    .schools-btn app-glyph.off { opacity: 0.25; filter: grayscale(1); }
    .school-row { display: flex; align-items: center; gap: 12px; min-width: 260px; }
    .school-row.off app-glyph { opacity: 0.35; filter: grayscale(1); }
    .school-row.off > span { color: var(--muted); }
    .switch { margin-left: auto; width: 28px; height: 16px; border-radius: 999px; background: var(--c); position: relative; flex: none; }
    .switch::after { content: ''; position: absolute; top: 2px; right: 2px; width: 12px; height: 12px; border-radius: 50%; background: #fff; transition: right 0.2s var(--ease); }
    .school-row.off .switch { background: var(--line-strong); }
    .school-row.off .switch::after { right: 14px; }
    .groups { position: absolute; top: 50%; transform: translateY(-50%); right: calc(var(--panel-w) + var(--gap)); z-index: 4; display: grid; gap: 4px; animation: rise-in 0.3s var(--ease) both; }
    .groups button { background: var(--surface); border: 1px solid var(--line); border-radius: 999px; color: var(--muted); padding: 7px 14px; cursor: pointer; font: 600 12.5px var(--font-ui); }
    .groups button.on { color: var(--text); background: var(--isu-soft); border-color: color-mix(in srgb, var(--accent) 55%, transparent); }
    @keyframes rise-in { from { opacity: 0; } to { opacity: 1; } }
    .splitter { position: absolute; top: var(--head); bottom: var(--gap); right: calc(var(--panel-w) - 9px); width: 10px; z-index: 6; cursor: col-resize; touch-action: none; }
    .splitter::after { content: ''; position: absolute; left: 3px; top: 50%; height: 56px; width: 4px; transform: translateY(-50%); border-radius: 2px; background: var(--line-strong); transition: background 0.2s, height 0.2s; }
    .splitter:hover::after, .splitter:focus-visible::after { background: var(--accent); height: 96px; }
    .stage.has-full .schools-btn, .stage.has-full .groups, .stage.has-full .splitter { display: none; }

    .panel { position: absolute; top: calc(var(--head) + 4px); right: var(--gap); bottom: var(--gap); width: calc(var(--panel-w) - var(--gap)); display: flex; flex-direction: column; gap: 10px; z-index: 5; }
    .stage.has-full .panel { left: var(--gap); width: auto; }
    .tabs { flex: 0 0 auto; display: flex; gap: 4px; padding: 4px; background: var(--surface); border: 1px solid var(--line); border-radius: 999px; }
    .tabs button { flex: 1; background: transparent; border: 0; border-radius: 999px; padding: 8px 6px; color: var(--muted); cursor: pointer;
      font: 700 10px var(--font-display); letter-spacing: 0.16em; text-transform: uppercase; transition: background 0.2s var(--ease), color 0.2s; }
    .tabs button:hover { color: var(--text); }
    .tabs button.on { background: var(--isu-soft); color: var(--accent); }
    .sec { flex: 1 1 0; background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-l); display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
    .sec.off { display: none; }
    .sec-body { animation: rise 0.35s var(--ease) both; }
    .sec-head { flex: 0 0 auto; display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 16px; border-bottom: 1px solid var(--line); }
    .sec-sub { font-size: 12.5px; color: var(--muted); }
    .sec-actions { margin-left: auto; display: flex; gap: 2px; }
    .icon-btn { color: var(--muted); --mat-icon-button-state-layer-size: 34px; padding: 5px; }
    .sec-body { flex: 1; min-height: 0; overflow: auto; }

    /* Glance: a grid of compact cards (mobile first); one click opens a card on its own. */
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; padding: 12px; align-content: start; overflow-y: auto; }
    .card { background: var(--surface-raised); border: 1px solid var(--line); border-radius: var(--r-m); padding: 14px 16px; display: grid; gap: 8px; align-content: start;
      cursor: pointer; transition: border-color 0.25s var(--ease), transform 0.25s var(--ease); animation: rise 0.4s var(--ease) both; animation-delay: calc(var(--i, 0) * 45ms); }
    .card:hover { border-color: color-mix(in srgb, var(--accent) 45%, transparent); transform: translateY(-2px); }
    .card.theme { border-color: color-mix(in srgb, var(--accent) 25%, transparent); }
    .card:not(.open) p:not(.d-label) { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    .card:not(.open) p:not(.d-label) ~ p:not(.d-label), .card:not(.open) .members, .card:not(.open) .d-btn { display: none; }
    .cards.focus { grid-template-columns: 1fr; }
    .cards.focus .card:not(.open) { display: none; }
    .card.open { cursor: default; transform: none; max-width: 70ch; }
    .card-back { justify-self: start; display: inline-flex; align-items: center; gap: 2px; background: transparent; border: 0; color: var(--accent); cursor: pointer; font: 600 12.5px var(--font-ui); padding: 0; }
    @keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    .card h3 { margin: 0; font: 500 15px/1.4 var(--font-title); letter-spacing: -0.01em; }
    .card p { margin: 0; line-height: 1.6; font-size: 14px; }
    .card .d-btn { justify-self: start; }
    .members { display: flex; flex-wrap: wrap; gap: 6px; }
    .members mat-chip { cursor: pointer; }
    .small { justify-self: start; }
    .error { color: var(--danger) !important; font-size: 13px; }

    .list { padding: 8px 12px 14px; display: grid; gap: 2px; align-content: start; }
    .group { margin: 10px 4px 4px; }
    .tier-head { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding: 6px 4px; background: transparent; border: 0; border-top: 1px solid var(--line); color: var(--muted); cursor: pointer; text-align: left; }
    .tier-head .count { font: 12px var(--font-mono); color: var(--faint); }
    .tier-head app-icon { margin-left: auto; }
    .fact { display: grid; gap: 1px; }
    .row { animation: rise 0.3s var(--ease) both; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; align-items: center; text-align: left; background: transparent; border: 0; border-radius: var(--r-s); padding: 7px 8px 7px 6px; color: var(--text); cursor: pointer; font: inherit; transition: background 0.2s var(--ease); }
    .row:hover { background: var(--surface-raised); }
    .row.reading { margin-left: 18px; padding-top: 4px; padding-bottom: 4px; }
    .row.reading b { font-size: 12.5px; font-weight: 500; }
    .row.loose { margin-left: 0; }
    .row-main { display: grid; gap: 1px; min-width: 0; }
    .row-main b { font-weight: 600; font-size: 13.5px; }
    .row-main span { font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .fam { font-style: normal; font: 700 8.5px var(--font-display); letter-spacing: 0.14em; text-transform: uppercase; margin-right: 4px; color: var(--accent); }
    .more { margin-left: 24px; justify-self: start; background: transparent; border: 0; color: var(--accent); font: 600 12px var(--font-ui); cursor: pointer; padding: 2px 6px; }
    .once, .node .once { color: var(--gold); margin-right: 4px; }
    .back { justify-self: start; display: inline-flex; align-items: center; gap: 2px; background: transparent; border: 0; color: var(--accent); cursor: pointer; font: 600 13px var(--font-ui); padding: 4px 0 10px; }
    .sec-sel { border-color: color-mix(in srgb, var(--accent) 30%, transparent); }
    /* Facts → readings: two columns joined by wires. */
    .flow { padding: 8px 12px 14px; display: grid; gap: 4px; align-content: start; }
    .flow-cols { display: grid; grid-template-columns: minmax(0, 1fr) 22px minmax(0, 1.15fr); margin: 6px 0 0; }
    .flow-row { display: grid; grid-template-columns: minmax(0, 1fr) 22px minmax(0, 1.15fr); align-items: center; animation: rise 0.3s var(--ease) both; }
    .flow-row.alone .wire { visibility: hidden; }
    .wire { align-self: stretch; position: relative; }
    .wire::before { content: ''; position: absolute; left: 0; right: 50%; top: 50%; border-top: 1px solid var(--line-strong); }
    .outs { display: grid; gap: 3px; position: relative; padding-left: 10px; border-left: 1px solid var(--line-strong); }
    .outs .node { position: relative; }
    .outs .node::before { content: ''; position: absolute; left: -11px; width: 10px; top: 50%; border-top: 1px solid var(--line-strong); }
    .flow-row.alone .outs { border-left: 0; }
    .node { display: grid; gap: 1px; text-align: left; min-width: 0; background: var(--surface-raised); border: 1px solid var(--line); border-left: 3px solid var(--c, var(--line-strong));
      border-radius: var(--r-s); padding: 6px 9px; color: var(--text); cursor: pointer; font: inherit; transition: border-color 0.2s var(--ease), background 0.2s var(--ease); }
    .node:has(> app-glyph) { grid-template-columns: auto minmax(0, 1fr); column-gap: 8px; align-content: center; }
    .node > app-glyph { grid-row: 1 / span 2; align-self: center; }
    .node:hover, .node.on { background: var(--isu-soft); }
    .node b { font-weight: 600; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; }
    .node span { font-size: 11.5px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .node.source { cursor: default; border-style: dashed; border-left-style: solid; }
    .node.reading b { font-weight: 500; }
    .tl { display: flex; }
    .tl app-timeline { flex: 1; min-height: 0; }

    .empty { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 14px; text-align: center; background: color-mix(in srgb, var(--bg) 86%, transparent); z-index: 9; padding: 20px; }

    .m-switch { display: none; }
    @media (max-width: 900px) {
      /* Mobile: one thing at a time over the 3D (body, glance, events, time), switched at the bottom. */
      :host { --gap: 10px; --bar: 52px; --head: var(--gap); margin-top: 0; height: calc(100dvh - var(--topbar-h, 56px) - var(--top-pad, 0px)); }
      app-body-sky { inset: 0 !important; }
      .stage { --panel-w: 0px; }
      .splitter { display: none; }
      .groups { right: var(--gap); }
      .panel { left: var(--gap); width: auto; bottom: calc(var(--gap) + var(--bar)); display: none; }
      .stage:not([data-view='body']) .panel { display: flex; }
      .stage:not([data-view='body']) .schools-btn, .stage:not([data-view='body']) .groups { display: none; }
      .sec-actions { display: none; }
      .m-switch { display: inline-flex; position: absolute; left: 50%; transform: translateX(-50%); bottom: var(--gap); z-index: 9; background: var(--surface); }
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
  protected readonly view = signal<'body' | 'glance' | 'events' | 'time'>('body');
  /** Desktop: which section fills the screen (the 3D hides), and which are folded. */
  protected readonly full = signal<'glance' | 'sel' | 'events' | 'time' | null>(null);
  protected readonly tabs = ['glance', 'sel', 'events', 'time'] as const;
  protected readonly tab = signal<'glance' | 'sel' | 'events' | 'time'>('glance');
  protected readonly themes = signal<ThemeView[]>([]);
  protected readonly openCard = signal<string | null>(null);
  protected readonly themeBusy = signal<string | null>(null);
  private readonly tierClosed = signal(new Set<number>([4]));
  protected readonly openFacts = signal(new Set<string>());

  /** The events now by tier; each fact with the readings that read it; readings without a fact on their own. */
  protected readonly tiers = computed(() => {
    const ev = this.active();
    const facts = ev.filter((e) => e.family === 'fact');
    const ids = new Set(facts.map((f) => f.id));
    const under = new Map<string, DEvent[]>();
    const loose: DEvent[] = [];
    for (const r of ev.filter((e) => e.family === 'reading')) {
      const parent = r.factIds.find((id) => ids.has(id));
      if (parent) under.set(parent, [...(under.get(parent) ?? []), r]);
      else loose.push(r);
    }
    return [1, 2, 3, 4]
      .map((tier) => ({
        tier,
        items: facts.filter((f) => f.tier === tier).sort((a, b) => b.score - a.score)
          .map((fact) => ({ fact, readings: (under.get(fact.id) ?? []).sort((a, b) => b.weight - a.weight) })),
        loose: loose.filter((r) => r.tier === tier).sort((a, b) => b.score - a.score),
      }))
      .filter((g) => g.items.length || g.loose.length);
  });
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
  protected readonly closeUp = signal(false);
  /** Width of the right panel, as a percentage of the page; the user drags the line between it and the 3D. */
  protected readonly split = signal(savedSplit());
  private resizing = false;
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
        void this.loadThemes();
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

  protected toggleFull(k: 'glance' | 'sel' | 'events' | 'time'): void {
    this.full.set(this.full() === k ? null : k);
  }
  /** Opens only this section and folds all the others. */
  protected showTab(t: 'glance' | 'sel' | 'events' | 'time'): void {
    this.tab.set(t);
    if (this.full()) this.full.set(t);
  }
  protected tierOpen(t: number): boolean {
    return !this.tierClosed().has(t);
  }
  protected toggleTier(t: number): void {
    this.tierClosed.update((c) => { const n = new Set(c); if (n.has(t)) n.delete(t); else n.add(t); return n; });
  }
  protected openFact(id: string): void {
    this.openFacts.update((c) => new Set(c).add(id));
  }
  protected span(a: string, b: string): string {
    const f = (d: string) => this.i18n.date(d, { month: 'short', year: 'numeric' });
    return `${f(a)} – ${f(b)}`;
  }

  @HostListener('document:keydown.escape')
  protected escape(): void {
    this.full.set(null);
  }

  private async loadThemes(): Promise<void> {
    const p = this.store.profile();
    if (p) this.themes.set(await this.api.themes(p.id, this.store.instant().toISOString()).catch(() => []));
  }

  protected async writeTheme(id: string, force: boolean): Promise<void> {
    const p = this.store.profile();
    if (!p) return;
    this.themeBusy.set(id);
    try {
      const n = await this.api.writeTheme(p.id, id, this.store.instant().toISOString(), force);
      this.themes.update((list) => list.map((t) => (t.id === id ? { ...t, narration: n } : t)));
    } catch (e) {
      this.glanceError.set(errorText(e));
    } finally {
      this.themeBusy.set(null);
    }
  }

  protected onSkyPick(p: SkyPick): void {
    if (p.kind !== 'node') this.open({ type: 'sky', pick: p });
  }

  protected open(sel: Selection): void {
    this.selection.set(sel);
    this.showTab('sel');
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
  /** The body's own filter lives only while the view is on the body. */
  protected onCloseUp(near: boolean): void {
    this.closeUp.set(near);
    if (!near) this.layer.set('all');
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
