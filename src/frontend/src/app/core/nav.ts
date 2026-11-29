import { Location } from '@angular/common';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Params, Router, UrlMatchResult, UrlSegment } from '@angular/router';
import { filter, map } from 'rxjs';
import { I18n } from './i18n';
import { Store } from './store';

export const HOME_AREAS = ['cielo', 'corpo', 'oggi', 'eventi', 'tempo'] as const;
export type Area = (typeof HOME_AREAS)[number] | 'osservatorio' | 'scuole' | 'diario' | 'profilo' | 'debug';

/** Where the person is: everything the pages show derives from it. */
export interface Place {
  area: Area;
  parts: string[];
  query: Record<string, string>;
}

/** One route for the whole of Oggi (3D, glance, events, time): the component is kept, only the place changes. */
export function homeMatcher(segments: UrlSegment[]): UrlMatchResult | null {
  return segments.length && (HOME_AREAS as readonly string[]).includes(segments[0].path) ? { consumed: segments } : null;
}

export function parsePlace(url: string): Place {
  const [path, search = ''] = url.split('#')[0].split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  return { area: (parts[0] as Area) ?? 'oggi', parts: parts.slice(1), query: Object.fromEntries(new URLSearchParams(search)) };
}

/** The levels of the glance in links. */
export const LEVELS: { kind: string; path: string }[] = [
  { kind: 'day', path: 'giorno' }, { kind: 'week', path: 'settimana' }, { kind: 'month', path: 'mese' },
  { kind: 'year', path: 'anno' }, { kind: 'chapter', path: 'capitolo' }, { kind: 'self', path: 'io' },
];

/** Moves through the app: places are pushed, adjustments (filters, zoom, playback) replace, sheets live in the URL so Back closes them. */
@Injectable({ providedIn: 'root' })
export class Nav {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);

  readonly url = toSignal(this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map((e) => (e as NavigationEnd).urlAfterRedirects)), { initialValue: this.location.path() || '/oggi' });
  readonly place = computed(() => parsePlace(this.url()));
  readonly sheet = computed(() => this.place().query['foglio'] ?? null);
  /** The name of what is open (an event, a story), given by who shows it. */
  readonly leaf = signal<string | null>(null);
  private pushed = 0;
  private timer = 0;

  constructor() {
    // The instant lives in the URL: a link sets it, and what sets it is written there.
    effect(() => {
      const t = this.place().query['t'];
      untracked(() => {
        const d = t ? new Date(t) : null;
        const at = d && !Number.isNaN(+d) ? d : null;
        if (Math.abs((at?.getTime() ?? 0) - (this.store.at()?.getTime() ?? 0)) > 60000) this.store.at.set(at);
      });
    });
    effect(() => {
      this.store.at();
      untracked(() => {
        clearTimeout(this.timer);
        this.timer = window.setTimeout(() => {
          if ((this.place().query['t'] ?? null) !== this.t()) this.adjust({ t: this.t() });
        }, 300);
      });
    });
  }

  private t(): string | null {
    return this.store.at()?.toISOString().slice(0, 16).concat('Z') ?? null;
  }

  /** A new place: Back returns here. */
  go(path: (string | number)[], query: Params = {}): void {
    clearTimeout(this.timer);
    this.pushed++;
    void this.router.navigate(path.map((p, i) => (i ? p : String(p).startsWith('/') ? p : `/${p}`)), { queryParams: { t: this.t(), ...query } });
  }

  /** The same place seen otherwise: no new step in the history. */
  adjust(query: Params): void {
    void this.router.navigate([], { queryParams: query, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** The same place with something opened over it (a sheet, full screen): Back closes it. */
  over(query: Params): void {
    this.pushed++;
    void this.router.navigate([], { queryParams: query, queryParamsHandling: 'merge' });
  }

  /** Closes what `over` opened. */
  close(...keys: string[]): void {
    if (this.pushed > 0) {
      this.pushed--;
      this.location.back();
    } else this.adjust(Object.fromEntries(keys.map((k) => [k, null])));
  }

  openSheet(name: string): void {
    this.over({ foglio: name });
  }

  /** Opens something picked in the 3D. */
  sky(p: { kind: string; id: string; name: string }): void {
    if (p.kind === 'planet') this.go(['cielo', p.id]);
    else if (p.kind !== 'node') this.go(['cielo', `${p.kind}~${p.id}`, p.name]);
  }

  /** The way here, root first. */
  readonly crumbs = computed<{ label: string; path: string[] }[]>(() => {
    const { area, parts } = this.place();
    const t = (k: string) => this.i18n.t(k);
    const list = [{ label: t(`nav.area.${area}`), path: [area] as string[] }];
    const leaf = this.leaf();
    if (!parts.length) return list;
    if (area === 'oggi') {
      const level = LEVELS.find((l) => l.path === parts[0]);
      if (level) list.push({ label: t(`glance.level.${level.kind}`), path: [area, ...parts.slice(0, 2)] });
      else if (parts[0] === 'storia') list.push({ label: leaf ?? t('glance.story'), path: [area, ...parts] });
      else if (parts[0] === 'dal-diario') {
        list.push({ label: t('nav.dalDiario'), path: [area, parts[0]] });
        if (parts[1]) list.push({ label: leaf ?? '…', path: [area, ...parts] });
      }
    } else if (area === 'corpo') list.push({ label: this.store.nodeName(parts[0]), path: [area, parts[0]] });
    else if (area === 'scuole') {
      list.push({ label: this.store.schoolName(parts[0]), path: [area, parts[0]] });
      const rule = this.store.schoolById().get(parts[0])?.rules.find((r) => r.id === parts[1]);
      if (parts[1]) list.push({ label: rule?.name ?? parts[1], path: [area, ...parts] });
    } else if (area === 'osservatorio') {
      list.push({ label: t(`observatory.section.${parts[0]}`), path: [area, parts[0]] });
      if (parts[1]) list.push({ label: leaf ?? parts[1], path: [area, ...parts] });
    } else if (area === 'diario' && parts[0] === 'chi-ci-azzecca') {
      list.push({ label: t('nav.chiCiAzzecca'), path: [area, parts[0]] });
      if (parts[1]) list.push({ label: leaf ?? '…', path: [area, ...parts] });
    } else if (area === 'diario') list.push({ label: this.i18n.date(`${parts[0]}T12:00:00`), path: [area, parts[0]] });
    else if (area === 'debug') list.push({ label: parts[0] === 'font' ? 'Font' : parts[0] === 'tema' ? 'Tema' : parts[0] === 'ai' ? 'AI' : 'Icone', path: [area, parts[0]] });
    else if (area === 'profilo') list.push({ label: t(`profile.section.${parts[0]}`), path: [area, parts[0]] });
    else list.push({ label: leaf ?? '…', path: [area, ...parts] });
    return list;
  });
}
