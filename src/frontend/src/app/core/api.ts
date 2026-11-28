import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { I18n } from './i18n';
import {
  Catalog,
  GlanceState,
  JournalDay,
  Moment,
  Narration,
  NarratorSettings,
  Place,
  Profile,
  ProfileInput,
  Timeline,
  TrackRecord,
  Upcoming,
  Retention,
  RetentionState,
  ThemeView,
} from './models';

type Params = Record<string, string | number | boolean | undefined | null>;

/** Typed client over /api (proxied to :5180 in dev, same origin in production). Sends the active locale. */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);
  private readonly i18n = inject(I18n);
  private readonly base = '/api';

  private params(p: Params): HttpParams {
    let out = new HttpParams().set('lang', this.i18n.locale());
    for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null && v !== '') out = out.set(k, String(v));
    return out;
  }

  private get<T>(url: string, p: Params = {}): Promise<T> {
    return firstValueFrom(this.http.get<T>(this.base + url, { params: this.params(p) }));
  }

  private send<T>(method: 'POST' | 'PUT' | 'DELETE', url: string, body: unknown = null, p: Params = {}): Promise<T> {
    return firstValueFrom(this.http.request<T>(method, this.base + url, { body, params: this.params(p) }));
  }

  catalog = () => this.get<Catalog>('/catalog');
  geocode = (q: string) => this.get<Place[]>('/geocode', { q });
  timezoneOffset = (tz: string, local: string) => this.get<{ offsetMinutes: number }>('/timezone/offset', { tz, local });

  profiles = () => this.get<Profile[]>('/profiles');
  createProfile = (p: ProfileInput) => this.send<Profile>('POST', '/profiles', p);
  updateProfile = (id: number, p: ProfileInput) => this.send<Profile>('PUT', `/profiles/${id}`, p);
  deleteProfile = (id: number) => this.send<void>('DELETE', `/profiles/${id}`);
  setSchools = (id: number, schools: string[]) => this.send<Profile>('PUT', `/profiles/${id}/schools`, { schools });

  moment = (id: number, at: string) => this.get<Moment>(`/profiles/${id}/moment`, { at });
  timeline = (id: number, from: string, to: string) => this.get<Timeline>(`/profiles/${id}/timeline`, { from, to });

  journal = (id: number, from?: string, to?: string) => this.get<JournalDay[]>(`/profiles/${id}/journal`, { from, to });
  saveJournal = (id: number, d: JournalDay) => this.send<JournalDay>('PUT', `/profiles/${id}/journal/${d.date}`, d);
  deleteJournal = (id: number, date: string) => this.send<void>('DELETE', `/profiles/${id}/journal/${date}`);
  trackRecord = (id: number) => this.get<TrackRecord>(`/profiles/${id}/track-record`);

  retention = () => this.get<RetentionState>('/settings/retention');
  saveRetention = (r: Retention) => this.send<{ settings: Retention; removed: number }>('PUT', '/settings/retention', r);
  clearCache = () => this.send<{ removed: number }>('DELETE', '/settings/cache', null);
  narratorSettings = () => this.get<NarratorSettings>('/settings/narrator');
  narratorModels = (endpoint?: string) => this.get<{ id: string; name: string }[]>('/settings/narrator/models', { endpoint });
  saveNarratorSettings = (s: Partial<NarratorSettings> & { apiKey?: string; clearKey?: boolean }) =>
    this.send<NarratorSettings>('PUT', '/settings/narrator', s);
  themes = (id: number, at: string) => this.get<ThemeView[]>(`/profiles/${id}/themes`, { at });
  writeTheme = (id: number, themeId: string, at: string, force = false) =>
    this.send<Narration>('POST', `/profiles/${id}/themes/${themeId}`, null, { at, force });
  upcoming = (id: number) => this.get<Upcoming[]>(`/profiles/${id}/upcoming`, {});
  week = (id: number) => this.get<GlanceState>(`/profiles/${id}/week`, {});
  writeWeek = (id: number, force = false) => this.send<Narration>('POST', `/profiles/${id}/week`, null, { force });
  glance = (id: number, date: string) => this.get<GlanceState>(`/profiles/${id}/glance`, { date });
  writeGlance = (id: number, date: string, force = false) => this.send<Narration>('POST', `/profiles/${id}/glance`, null, { date, force });
  eventNarration = (id: number, eventId: string) =>
    this.get<{ narration: Narration | null }>(`/profiles/${id}/events/narration`, { eventId });
  narrateEvent = (id: number, eventId: string, from: string, to: string, force = false) =>
    this.send<Narration>('POST', `/profiles/${id}/events/narrate`, null, { eventId, from, to, force });
}

/** The message of an API error (the backend sends localized { error } or { errors: [] }). */
export function errorText(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    const body = e.error as { error?: string; errors?: string[] } | null;
    if (body?.error) return body.error;
    if (body?.errors?.length) return body.errors.join(' ');
    return e.message;
  }
  return e instanceof Error ? e.message : String(e);
}
