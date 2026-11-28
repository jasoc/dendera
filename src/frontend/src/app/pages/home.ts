import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatChipsModule } from '@angular/material/chips';
import { RouterLink } from '@angular/router';
import { BodySky, SkyPick } from '../components/body-sky';
import { DetailPanel, Selection } from '../components/detail-panel';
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
@Component({
  selector: 'app-home',
  imports: [BodySky, TimelineView, DetailPanel, TPipe, Icon, RouterLink, MatButtonModule, MatButtonToggleModule, MatChipsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stage" [attr.data-view]="view()" [class.has-full]="!!full()">
      <app-body-sky
        [moment]="store.moment()"
        [selectedEvent]="selectedEvent()"
        [selectedNode]="selectedNode()"
        [relations]="store.relations()"
        [layers]="layerIds()"
        (nodePick)="open({ type: 'node', id: $event })"
        (pick)="onSkyPick($event)" />

      <header class="controls">
        <mat-button-toggle-group hideSingleSelectionIndicator [value]="layer()" (change)="layer.set($event.value)" [attr.aria-label]="'home.layers' | t">
          @for (l of layerGroups; track l.key) {
            <mat-button-toggle [value]="l.key">{{ 'home.layer.' + l.key | t }}</mat-button-toggle>
          }
        </mat-button-toggle-group>
        <mat-chip-set class="schools" [attr.aria-label]="'home.schools' | t">
          @for (s of store.catalog()?.schools ?? []; track s.id) {
            <mat-chip-option [selected]="store.profile()?.schools?.includes(s.id)" (selectionChange)="$event.isUserInput && store.toggleSchool(s.id)">
              <i [style.background]="color(s.id)"></i>{{ s.name }}
            </mat-chip-option>
          }
        </mat-chip-set>
      </header>

      <aside class="panel">
        <!-- 1. Glance: the day, the week, the long stories (one card each) -->
        <section class="sec sec-glance" [class.collapsed]="collapsed().has('glance')" [class.full]="full() === 'glance'">
          <header class="sec-head">
            <span class="d-kicker">{{ 'home.sec.glance' | t }}</span>
            <span class="sec-sub">{{ dayLabel() }}</span>
            <span class="sec-actions">
              <button matIconButton class="icon-btn" (click)="only('glance')" [attr.aria-label]="'home.only' | t" [title]="'home.only' | t"><app-icon name="unfold_more" [size]="17" /></button>
              <button matIconButton class="icon-btn" (click)="toggleCollapse('glance')" [attr.aria-label]="'home.collapse' | t"><app-icon [name]="collapsed().has('glance') ? 'chevron_right' : 'expand_more'" [size]="18" /></button>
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
        <section class="sec sec-sel" [class.collapsed]="collapsed().has('sel')" [class.full]="full() === 'sel'">
            <header class="sec-head">
              <span class="d-kicker">{{ 'home.sec.selection' | t }}</span>
              <span class="sec-actions">
                <button matIconButton class="icon-btn" (click)="only('sel')" [attr.aria-label]="'home.only' | t" [title]="'home.only' | t"><app-icon name="unfold_more" [size]="17" /></button>
              <button matIconButton class="icon-btn" (click)="toggleCollapse('sel')"><app-icon [name]="collapsed().has('sel') ? 'chevron_right' : 'expand_more'" [size]="18" /></button>
                <button matIconButton class="icon-btn" (click)="toggleFull('sel')"><app-icon [name]="full() === 'sel' ? 'close_fullscreen' : 'open_in_full'" [size]="16" /></button>
                <button matIconButton class="icon-btn" (click)="selection.set(null); full() === 'sel' && full.set(null)" [attr.aria-label]="'common.close' | t"><app-icon name="close" [size]="16" /></button>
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
        <section class="sec sec-events" [class.collapsed]="collapsed().has('events')" [class.full]="full() === 'events'">
          <header class="sec-head">
            <span class="d-kicker">{{ 'home.sec.events' | t }}</span>
            <span class="sec-sub">{{ 'home.eventsTitle' | t: { n: active().length } }}</span>
            <span class="sec-actions">
              <button matIconButton class="icon-btn" (click)="only('events')" [attr.aria-label]="'home.only' | t" [title]="'home.only' | t"><app-icon name="unfold_more" [size]="17" /></button>
              <button matIconButton class="icon-btn" (click)="toggleCollapse('events')"><app-icon [name]="collapsed().has('events') ? 'chevron_right' : 'expand_more'" [size]="18" /></button>
              <button matIconButton class="icon-btn" (click)="toggleFull('events')"><app-icon [name]="full() === 'events' ? 'close_fullscreen' : 'open_in_full'" [size]="16" /></button>
            </span>
          </header>
          <div class="sec-body flow">
            @if (upcoming().length) {
              <p class="d-label group">{{ 'home.upcoming' | t }}</p>
              @for (u of upcoming(); track u.event.id) {
                <button type="button" class="row" (click)="open({ type: 'event', event: u.event })">
                  <i class="mark" [style.background]="kindColor(u.event)"></i>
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
                      <b>@if (it.fact.frequency?.once) { <span class="once">★</span> }{{ it.fact.title }}</b><span>{{ sub(it.fact) }}</span>
                    </button>
                    <span class="wire"></span>
                    <div class="outs">
                      @for (r of it.readings.slice(0, openFacts().has(it.fact.id) ? 99 : 3); track r.id) {
                        <button type="button" class="node reading" [class.on]="selectedEvent()?.id === r.id" (click)="open({ type: 'event', event: r })" [style.--c]="valence(r)">
                          <b>{{ r.name }}</b><span><em class="fam" [style.color]="color(r.school ?? '')">{{ store.schoolName(r.school) }}</em> {{ r.valenceLabel }}</span>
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
                    <span class="node source"><b>{{ r.title }}</b><span>{{ 'home.flow.signal' | t }}</span></span>
                    <span class="wire"></span>
                    <div class="outs">
                      <button type="button" class="node reading" [class.on]="selectedEvent()?.id === r.id" (click)="open({ type: 'event', event: r })" [style.--c]="valence(r)">
                        <b>{{ r.name }}</b><span><em class="fam" [style.color]="color(r.school ?? '')">{{ store.schoolName(r.school) }}</em> {{ r.valenceLabel }}</span>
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
        <section class="sec sec-time" [class.collapsed]="collapsed().has('time')" [class.full]="full() === 'time'">
          <header class="sec-head">
            <span class="d-kicker">{{ 'home.sec.time' | t }}</span>
            <span class="sec-actions">
              <button matIconButton class="icon-btn" (click)="only('time')" [attr.aria-label]="'home.only' | t" [title]="'home.only' | t"><app-icon name="unfold_more" [size]="17" /></button>
              <button matIconButton class="icon-btn" (click)="toggleCollapse('time')"><app-icon [name]="collapsed().has('time') ? 'chevron_right' : 'expand_more'" [size]="18" /></button>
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
        <button type="button" [class.on]="view() === 'glance'" (click)="view.set('glance')"><app-icon name="auto_awesome" [size]="17" /></button>
        <button type="button" [class.on]="view() === 'events'" (click)="view.set('events')"><app-icon name="menu_book" [size]="17" /></button>
        <button type="button" [class.on]="view() === 'time'" (click)="view.set('time')"><app-icon name="timeline" [size]="17" /></button>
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
    :host { display: block; position: relative; height: calc(100dvh - var(--topbar-h, 56px) - var(--top-pad, 0px)); --panel-w: min(46%, 720px); --gap: 16px; }
    .stage { position: absolute; inset: 0; overflow: hidden; }
    /* The 3D fills the space left of the panel: the person sits left of centre. */
    app-body-sky { inset: 0 var(--panel-w) 0 0 !important; transition: opacity 0.3s var(--ease); }
    .stage.has-full app-body-sky { opacity: 0; pointer-events: none; }

    .controls { position: absolute; top: var(--gap); left: var(--gap); right: calc(var(--panel-w) + 2 * var(--gap)); z-index: 4; display: flex; flex-wrap: wrap; gap: 8px; }
    .controls mat-button-toggle-group { background: var(--surface); }
    .schools { display: contents; }
    .schools mat-chip-option { --mat-chip-container-height: 30px; }
    .schools i { display: inline-block; width: 6px; height: 6px; border-radius: 50%; margin-right: 6px; vertical-align: middle; }
    .stage.has-full .controls { display: none; }

    .panel { position: absolute; top: var(--gap); right: var(--gap); bottom: var(--gap); width: calc(var(--panel-w) - var(--gap)); display: flex; flex-direction: column; gap: 10px; z-index: 5; }
    .stage.has-full .panel { left: var(--gap); width: auto; }
    .sec { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-l); display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
    .sec { transition: flex-grow 0.35s var(--ease); }
    .sec-glance { flex: 1 1 0; }
    .sec-events { flex: 1.6 1 0; }
    .sec-time { flex: 1.3 1 0; }
    .sec.collapsed { flex: 0 0 auto; }
    .sec-body { animation: rise 0.35s var(--ease) both; }
    .sec.collapsed .sec-body { display: none; }
    .stage.has-full .sec:not(.full) { display: none; }
    .sec.full { flex: 1 1 auto; }
    .sec-head { flex: 0 0 auto; display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 16px; border-bottom: 1px solid var(--line); }
    .sec.collapsed .sec-head { border-bottom: 0; }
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
    .row { animation: rise 0.3s var(--ease) both; display: grid; grid-template-columns: 3px minmax(0, 1fr) auto; gap: 10px; align-items: center; text-align: left; background: transparent; border: 0; border-radius: var(--r-s); padding: 7px 8px 7px 6px; color: var(--text); cursor: pointer; font: inherit; transition: background 0.2s var(--ease); }
    .row:hover { background: var(--surface-raised); }
    .row.reading { margin-left: 18px; padding-top: 4px; padding-bottom: 4px; }
    .row.reading b { font-size: 12.5px; font-weight: 500; }
    .row.loose { margin-left: 0; }
    .mark { align-self: stretch; border-radius: 2px; }
    .row-main { display: grid; gap: 1px; min-width: 0; }
    .row-main b { font-weight: 600; font-size: 13.5px; }
    .row-main span { font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .fam { font-style: normal; font: 700 8.5px var(--font-display); letter-spacing: 0.14em; text-transform: uppercase; margin-right: 4px; color: var(--accent); }
    .more { margin-left: 24px; justify-self: start; background: transparent; border: 0; color: var(--accent); font: 600 12px var(--font-ui); cursor: pointer; padding: 2px 6px; }
    .once { color: var(--gold); }
    .back { justify-self: start; display: inline-flex; align-items: center; gap: 2px; background: transparent; border: 0; color: var(--accent); cursor: pointer; font: 600 13px var(--font-ui); padding: 4px 0 10px; }
    .sec-sel { flex: 1.4 1 0; }
    .sec-sel:not(:has(app-detail)) { flex: 0 0 auto; }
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
      :host { --gap: 10px; --bar: 52px; --panel-w: 0px; }
      app-body-sky { inset: 0 !important; }
      .controls { right: var(--gap); }
      .schools { display: none; }
      .panel { left: var(--gap); width: auto; bottom: calc(var(--gap) + var(--bar)); display: none; }
      .stage:not([data-view='body']) .panel { display: flex; }
      .stage:not([data-view='body']) .controls { display: none; }
      .stage[data-view='glance'] .sec:not(.sec-glance), .stage[data-view='events'] .sec:not(.sec-events):not(.sec-sel), .stage[data-view='time'] .sec:not(.sec-time) { display: none; }
      .sec { flex: 1 1 auto !important; }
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
  protected readonly collapsed = signal(new Set<string>());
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
  protected only(k: string): void {
    this.collapsed.set(new Set(['glance', 'sel', 'events', 'time'].filter((x) => x !== k)));
    if (this.full() && this.full() !== k) this.full.set(null);
  }

  protected toggleCollapse(k: string): void {
    this.collapsed.update((c) => { const n = new Set(c); if (n.has(k)) n.delete(k); else n.add(k); return n; });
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
    this.collapsed.update((c) => { const n = new Set(c); n.delete('sel'); return n; });
    if (this.full() === 'glance' || this.full() === 'time') this.full.set(null);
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
