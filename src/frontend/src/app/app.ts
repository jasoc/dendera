import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, effect, inject, isDevMode, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Icon } from './components/icon';
import { InstantPill } from './components/instant-pill';
import { TPipe } from './core/i18n';
import { Store } from './core/store';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, TPipe, InstantPill],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="topbar" #topbar>
      <a routerLink="/" class="brand">
        <svg viewBox="0 0 32 32" class="logo" aria-hidden="true">
          <circle cx="16" cy="16" r="14" />
          <circle cx="16" cy="16" r="9.5" />
          <path d="M16 2v5M16 25v5M2 16h5M25 16h5" />
          <circle cx="16" cy="16" r="2.6" class="sun" />
        </svg>
        <span>Dendera</span>
      </a>
      <nav class="main-nav">
        @for (n of nav; track n.path) {
          <a [routerLink]="n.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: n.path === '/' }">
            <app-icon [name]="n.icon" [size]="19" /><span class="label">{{ n.key | t }}</span>
          </a>
        }
        @if (debug) { <a routerLink="/debug/icone" routerLinkActive="active"><app-icon name="edit_note" [size]="19" /><span class="label">{{ 'nav.debug' | t }}</span></a> }
      </nav>
      <div class="instant-slot"><app-instant /></div>
      <a routerLink="/profilo" routerLinkActive="active" class="who">
        <app-icon name="account_circle" [size]="19" /><span class="label">{{ store.profile()?.name ?? ('nav.profile' | t) }}</span>
      </a>
    </header>
    <main>
      @if (store.loaded()) {
        @if (store.error() && !store.catalog()) { <p class="fatal">{{ 'app.offline' | t }}</p> }
        <router-outlet />
      } @else {
        <p class="muted boot">{{ 'app.loading' | t }}</p>
      }
    </main>
  `,
  styles: `
    .fatal { color: #ff5d6c; padding: 20px; }
    .boot { padding: 20px; }
    /* The date picker is global: one instant for the whole app (home, timeline, observatory). */
    .instant-slot { margin-right: 12px; }
    @media (max-width: 820px) {
      .instant-slot { position: fixed; top: max(8px, env(safe-area-inset-top)); left: 50%; transform: translateX(-50%); margin: 0; z-index: 21; }
    }
  `,
})
export class App {
  protected readonly store = inject(Store);
  /** The debug pages exist only in development (`app.routes.ts`). */
  protected readonly debug = isDevMode();
  protected readonly nav = [
    { path: '/', key: 'nav.home', icon: 'accessibility_new' },
    { path: '/osservatorio', key: 'nav.observatory', icon: 'satellite_alt' },
    { path: '/scuole', key: 'nav.schools', icon: 'menu_book' },
    { path: '/diario', key: 'nav.journal', icon: 'edit_note' },
  ];
  private readonly topbar = viewChild<ElementRef<HTMLElement>>('topbar');

  private readonly router = inject(Router);
  private readonly navigation = toSignal(this.router.events);

  constructor() {
    // The sex at birth is required: a profile without it is sent to its page first.
    effect(() => {
      const p = this.store.profile();
      if (this.navigation() instanceof NavigationEnd && p && !p.sex && this.router.url !== '/profilo') void this.router.navigateByUrl('/profilo');
    });
    afterNextRender(() => {
      const bar = this.topbar()?.nativeElement;
      if (!bar) return;
      const set = () => document.documentElement.style.setProperty('--topbar-h', `${bar.getBoundingClientRect().height}px`);
      new ResizeObserver(set).observe(bar);
      set();
    });
    void this.store.load();
  }
}
