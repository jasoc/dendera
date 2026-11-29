import { Injectable, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import type { BodySky } from '../components/body-sky';
import { DEvent } from './models';
import { HOME_AREAS, Nav } from './nav';

/** The one 3D of the app, behind every page: what it lights and where it stands. Oggi leads it; the other pages only leave it room. */
@Injectable({ providedIn: 'root' })
export class SkyStage {
  private readonly nav = inject(Nav);
  readonly phone = toSignal(new Observable<boolean>((o) => {
    const m = matchMedia('(max-width: 820px)');
    const on = () => o.next(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }), { initialValue: matchMedia('(max-width: 820px)').matches });
  readonly event = signal<DEvent | null>(null);
  readonly node = signal<string | null>(null);
  readonly layers = signal<string[] | null>(null);
  readonly closeUp = signal(false);
  /** The width of Oggi's panel, in percent. */
  readonly split = signal(56);
  readonly sky = signal<BodySky | null>(null);

  readonly home = computed(() => (HOME_AREAS as readonly string[]).includes(this.nav.place().area));
  /** A phone asked for the sky itself. */
  readonly open = computed(() => { const { area, parts } = this.nav.place(); return this.phone() && (area === 'cielo' || area === 'corpo') && !parts.length; });
  readonly covered = computed(() => !this.phone() && this.home() && this.nav.place().query['pieno'] === '1');
  /** solar = a phone's small turning system; body = the narrow column beside a page; null = the whole 3D. */
  readonly mini = computed<'solar' | 'body' | null>(() => (this.phone() ? (this.open() ? null : 'solar') : this.home() ? null : 'body'));
  /** Where its centre is, across the screen. */
  readonly focus = computed(() => (this.phone() ? 0.5 : this.home() ? (1 - this.split() / 100) / 2 : 0.095));
}
