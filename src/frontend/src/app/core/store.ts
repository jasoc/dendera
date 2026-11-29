import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Api } from './api';
import { BodyNode, Catalog, Moment, Profile, Relation, School, Timeline } from './models';

const PROFILE_KEY = 'dendera.profile';

/**
 * App-wide state: the catalog, the profiles and the selected one, the instant being looked at (any date), the moment
 * at that instant and the timeline window. Signals only (the app is zoneless).
 */
@Injectable({ providedIn: 'root' })
export class Store {
  private readonly api = inject(Api);

  readonly catalog = signal<Catalog | null>(null);
  readonly profiles = signal<Profile[]>([]);
  readonly profileId = signal<number | null>(null);
  readonly profile = computed(() => this.profiles().find((p) => p.id === this.profileId()) ?? null);
  readonly loaded = signal(false);
  readonly error = signal<string | null>(null);

  /** The instant being looked at; null = now (follows the clock). */
  readonly at = signal<Date | null>(null);
  /** The instant once it has stopped moving (a drag, playback): for what is heavy to load. */
  readonly settled = signal<Date | null>(null);
  readonly moment = signal<Moment | null>(null);
  readonly momentLoading = signal(false);

  readonly bodyById = computed(() => new Map((this.catalog()?.body ?? []).map((n) => [n.id, n] as const)));
  readonly schoolById = computed(() => new Map((this.catalog()?.schools ?? []).map((s) => [s.id, s] as const)));
  readonly influenceById = computed(() => new Map((this.catalog()?.influences ?? []).map((i) => [i.id, i] as const)));
  readonly activeSchools = computed<School[]>(() => {
    const ids = new Set(this.profile()?.schools ?? []);
    return (this.catalog()?.schools ?? []).filter((s) => ids.has(s.id));
  });
  /** Relations between body nodes declared by the active schools. */
  readonly relations = computed<Relation[]>(() => this.activeSchools().flatMap((s) => s.relations));

  constructor() {
    let timer = 0;
    effect(() => {
      const at = this.at();
      clearTimeout(timer);
      timer = window.setTimeout(() => this.settled.set(at), 450);
    });
  }

  /** The settled instant as a date. */
  settledInstant(): Date {
    return this.settled() ?? new Date();
  }

  async load(): Promise<void> {
    try {
      const [catalog, profiles] = await Promise.all([this.api.catalog(), this.api.profiles()]);
      this.catalog.set(catalog);
      this.profiles.set(profiles);
      let saved: number | null = null;
      try {
        saved = Number(localStorage.getItem(PROFILE_KEY)) || null;
      } catch {
        /* ignore */
      }
      this.profileId.set(profiles.find((p) => p.id === saved)?.id ?? profiles[0]?.id ?? null);
    } catch (e) {
      this.error.set(String(e));
    } finally {
      this.loaded.set(true);
    }
  }

  async reloadCatalog(): Promise<void> {
    this.catalog.set(await this.api.catalog());
  }

  select(id: number): void {
    this.profileId.set(id);
    try {
      localStorage.setItem(PROFILE_KEY, String(id));
    } catch {
      /* ignore */
    }
    this.moment.set(null);
  }

  upsert(p: Profile): void {
    this.profiles.update((list) => (list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? p : x)) : [...list, p]));
  }

  remove(id: number): void {
    this.profiles.update((list) => list.filter((p) => p.id !== id));
    if (this.profileId() === id) this.profileId.set(this.profiles()[0]?.id ?? null);
  }

  async toggleSchool(id: string): Promise<void> {
    const p = this.profile();
    if (!p) return;
    const next = p.schools.includes(id) ? p.schools.filter((s) => s !== id) : [...p.schools, id];
    this.upsert(await this.api.setSchools(p.id, next));
  }

  instant(): Date {
    return this.at() ?? new Date();
  }

  private asking = false;
  private again = false;

  /** The moment at the instant. While one is on its way only the last request waits: dragging the date never piles them up. */
  async refreshMoment(): Promise<void> {
    if (this.asking) {
      this.again = true;
      return;
    }
    this.asking = true;
    this.momentLoading.set(true);
    try {
      do {
        this.again = false;
        const p = this.profile();
        if (!p) break;
        try {
          this.moment.set(await this.api.moment(p.id, this.instant().toISOString()));
          this.error.set(null);
        } catch (e) {
          this.error.set(String(e));
        }
      } while (this.again);
    } finally {
      this.asking = false;
      this.momentLoading.set(false);
    }
  }

  node(id: string): BodyNode | undefined {
    return this.bodyById().get(id);
  }

  nodeName(id: string): string {
    return this.node(id)?.name ?? id;
  }

  schoolName(id: string | null): string {
    return id ? (this.schoolById().get(id)?.name ?? id) : '';
  }
}

/** The timeline window shared by the home dock and the full-screen view. */
@Injectable({ providedIn: 'root' })
export class TimelineState {
  /** The timeline is loaded one calendar year at a time, on demand (the current year automatically). */
  readonly years = signal(new Map<number, Timeline>());
  readonly loadingYears = signal<number[]>([]);
  readonly fullscreen = signal(false);
  readonly fold = signal<360 | 90 | 30>(360);
}
