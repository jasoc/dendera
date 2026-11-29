import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, effect, inject, isDevMode, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { BodySky } from './components/body-sky';
import { Icon } from './components/icon';
import { InstantPill } from './components/instant-pill';
import { MockBanner } from './components/mock-banner';
import { I18n, TPipe } from './core/i18n';
import { HOME_AREAS, Nav } from './core/nav';
import { KeepScroll } from './core/keep-scroll';
import { SkyStage } from './core/sky-stage';
import { Store } from './core/store';

@Component({
  selector: 'app-root',
  imports: [BodySky, KeepScroll, NgTemplateOutlet, RouterOutlet, RouterLink, Icon, MockBanner, TPipe, InstantPill],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="world" [class.small]="stage.mini() === 'solar'" [class.hidden]="stage.covered()">
      @defer (on immediate) {
        <app-body-sky #sky [moment]="store.moment()" [selectedEvent]="stage.event()" [selectedNode]="stage.node()" [relations]="store.relations()" [layers]="stage.layers()"
          [phone]="stage.phone()" [show]="nav.place().query['strato'] ?? null" [paused]="stage.covered()" [focus]="stage.focus()" [mini]="stage.mini()"
          (closeUp)="stage.closeUp.set($event)" (nodePick)="nav.go(['corpo', $event])" (pick)="nav.sky($event)" />
      }
      @if (stage.mini()) { <a class="world-link" [routerLink]="stage.phone() ? '/cielo' : '/oggi'" [queryParams]="keep()" [attr.aria-label]="'nav.openSky' | t"></a> }
    </div>

    <header class="topbar" #topbar>
      <a routerLink="/oggi" class="brand">
        <svg viewBox="0 0 32 32" class="logo" aria-hidden="true">
          <circle cx="16" cy="16" r="14" />
          <circle cx="16" cy="16" r="9.5" />
          <path d="M16 2v5M16 25v5M2 16h5M25 16h5" />
          <circle cx="16" cy="16" r="2.6" class="sun" />
        </svg>
        <span>Dendera</span>
      </a>
      <nav class="main-nav">
        @for (n of main; track n.area) {
          <a [routerLink]="'/' + n.area" [queryParams]="keep()" [class.active]="active() === n.area"><app-icon [name]="n.icon" [size]="19" /><span class="label">{{ 'nav.' + n.key | t }}</span></a>
        }
        @if (debug) { <a routerLink="/debug/icone" [class.active]="active() === 'debug'"><app-icon name="edit_note" [size]="19" /><span class="label">{{ 'nav.debug' | t }}</span></a> }
      </nav>
      <div class="instant-slot"><app-instant /></div>
      <a routerLink="/profilo" [class.active]="active() === 'profilo'" class="who">
        <app-icon name="account_circle" [size]="19" /><span class="label">{{ store.profile()?.name ?? ('nav.profile' | t) }}</span>
      </a>
      <ng-container *ngTemplateOutlet="crumbs" />
    </header>

    <header class="phone-top">
      <ng-container *ngTemplateOutlet="crumbs" />
      <button type="button" class="date-chip" (click)="nav.openSheet('data')">{{ dateChip() }}</button>
    </header>

    <ng-template #crumbs>
      <nav class="crumbs" [attr.aria-label]="'nav.crumbs' | t">
        @for (c of nav.crumbs(); track $index; let last = $last, first = $first, n = $count) {
          @if (!first) { <i [class.mid]="!last || n > 2">›</i> }
          @if (last) { <b>{{ c.label }}</b> }
          @else { <a [routerLink]="link(c.path)" [queryParams]="keep()" [class.mid]="!first">{{ c.label }}</a> }
          @if (first && n > 2) { <span class="dots">›&nbsp;…&nbsp;</span> }
        }
      </nav>
    </ng-template>

    <main appKeepScroll [class.home]="isHome()" [class.sheet-page]="!isHome()" [class.sky-open]="stage.open()">
      <app-mock-banner />
      @if (store.loaded()) {
        @if (store.error() && !store.catalog()) { <p class="fatal">{{ 'app.offline' | t }}</p> }
        <router-outlet />
      } @else {
        <p class="muted boot">{{ 'app.loading' | t }}</p>
      }
    </main>

    <nav class="phone-bar">
      @for (n of bar; track n.area) {
        <a [routerLink]="'/' + n.area" [queryParams]="keep()" [class.active]="active() === n.area"><app-icon [name]="n.icon" [size]="22" /><span>{{ 'nav.area.' + n.area | t }}</span></a>
      }
      <button type="button" [class.active]="!isHome() || nav.sheet() === 'altro'" (click)="nav.openSheet('altro')"><app-icon name="more_vert" [size]="22" /><span>{{ 'nav.more' | t }}</span></button>
    </nav>
    @if (nav.sheet() === 'altro') {
      <div class="app-scrim" (click)="nav.close('foglio')"></div>
      <div class="app-sheet">
        @for (n of more; track n.path) { <a [routerLink]="n.path" [queryParams]="keep()"><app-icon [name]="n.icon" [size]="22" />{{ n.key | t }}</a> }
      </div>
    }
    @if (nav.sheet() === 'data') {
      <div class="app-scrim" (click)="nav.close('foglio')"></div>
      <div class="app-sheet"><app-instant [inline]="true" /></div>
    }
  `,
  styles: `
    .fatal { color: var(--danger); padding: 20px; }
    .boot { padding: 20px; }
    main.home app-mock-banner { position: absolute; left: 0; right: 0; bottom: 0; z-index: 12; pointer-events: none; }
    main.home app-mock-banner ::ng-deep button { pointer-events: auto; }
  `,
})
export class App {
  protected readonly store = inject(Store);
  protected readonly nav = inject(Nav);
  protected readonly stage = inject(SkyStage);
  private readonly skyRef = viewChild<BodySky>('sky');
  private readonly i18n = inject(I18n);
  /** The debug pages exist only in development (`app.routes.ts`). */
  protected readonly debug = isDevMode();
  protected readonly main = [
    { area: 'oggi', key: 'home', icon: 'accessibility_new' },
    { area: 'osservatorio', key: 'observatory', icon: 'satellite_alt' },
    { area: 'scuole', key: 'schools', icon: 'menu_book' },
    { area: 'diario', key: 'journal', icon: 'edit_note' },
  ];
  protected readonly bar = [
    { area: 'oggi', icon: 'wb_sunny' }, { area: 'eventi', icon: 'format_list_bulleted' }, { area: 'tempo', icon: 'timeline' },
  ];
  protected readonly more = [
    { path: '/diario', key: 'nav.area.diario', icon: 'edit_note' }, { path: '/oggi/dal-diario', key: 'nav.dalDiario', icon: 'auto_awesome' },
    { path: '/osservatorio', key: 'nav.area.osservatorio', icon: 'satellite_alt' }, { path: '/scuole', key: 'nav.area.scuole', icon: 'menu_book' },
    { path: '/profilo', key: 'nav.area.profilo', icon: 'account_circle' },
    ...(isDevMode() ? [{ path: '/debug/icone', key: 'nav.area.debug', icon: 'edit_note' }] : []),
  ];
  protected readonly isHome = computed(() => (HOME_AREAS as readonly string[]).includes(this.nav.place().area));
  protected readonly active = computed(() => {
    const a = this.nav.place().area;
    if (innerWidth <= 820) return a === 'corpo' ? 'cielo' : a;
    return this.isHome() ? 'oggi' : a;
  });
  /** The instant goes along everywhere. */
  protected readonly keep = computed(() => { const t = this.nav.place().query['t']; return t ? { t } : {}; });
  protected readonly dateChip = computed(() => {
    const at = this.store.at();
    return at ? this.i18n.date(at, { day: 'numeric', month: 'short', year: 'numeric' }) : this.i18n.t('home.now');
  });
  private readonly topbar = viewChild<ElementRef<HTMLElement>>('topbar');

  private readonly router = inject(Router);
  private readonly navigation = toSignal(this.router.events);

  constructor() {
    effect(() => this.stage.sky.set(this.skyRef() ?? null));
    // A part of the body was opened: the camera comes down to the person.
    effect(() => {
      const { area, parts } = this.nav.place();
      const sky = this.stage.sky();
      if (area === 'corpo' && parts.length && sky) untracked(() => sky.view('sky'));
    });
    // The 3D is on every page: so is the moment, always of now unless a date is chosen.
    effect(() => {
      this.store.profile()?.schools;
      this.store.at();
      untracked(() => void this.store.refreshMoment());
    });
    setInterval(() => { if (!this.store.at()) void this.store.refreshMoment(); }, 5 * 60000);
    // The sex at birth is required: a profile without it is sent to its page first.
    effect(() => {
      const p = this.store.profile();
      if (this.navigation() instanceof NavigationEnd && p && !p.sex && this.nav.place().area !== 'profilo') void this.router.navigateByUrl('/profilo');
    });
    afterNextRender(() => {
      const bar = this.topbar()?.nativeElement;
      if (!bar) return;
      const set = () => {
        for (const v of ['--topbar-h', '--bar-h']) document.documentElement.style.setProperty(v, `${bar.getBoundingClientRect().height}px`);
      };
      new ResizeObserver(set).observe(bar);
      set();
    });
    void this.store.load();
  }

  protected link(path: string[]): string[] {
    return path.map((p, i) => (i ? p : `/${p}`));
  }
}
