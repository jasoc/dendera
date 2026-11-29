import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { I18n } from './i18n';
import {
  Catalog,
  DEvent,
  Freshness,
  GlanceDoc,
  LlmCalls,
  GlanceLevel,
  PathPoint,
  JournalDayPage,
  JournalDaySummary,
  JournalParameter,
  JournalText,
  Moment,
  NarrationJob,
  NarratorSettings,
  Place,
  Profile,
  ProfileInput,
  Timeline,
  CorrespondenceDetail,
  CorrespondenceReport,
  SuggestionState,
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

  journalDays = (id: number, from?: string, to?: string) => this.get<JournalDaySummary[]>(`/profiles/${id}/journal/days`, { from, to });
  journalDay = (id: number, date: string) => this.get<JournalDayPage>(`/profiles/${id}/journal/days/${date}`);
  journalVocabulary = (id: number) => this.get<JournalParameter[]>(`/profiles/${id}/journal/vocabulary`);
  journalAddText = (id: number, date: string, text: string) => this.send<JournalText>('POST', `/profiles/${id}/journal/days/${date}/texts`, { text });
  journalSaveText = (id: number, textId: number, text: string) => this.send<JournalText>('PUT', `/profiles/${id}/journal/texts/${textId}`, { text });
  journalDeleteText = (id: number, textId: number) => this.send<void>('DELETE', `/profiles/${id}/journal/texts/${textId}`);
  journalReread = (id: number, textId: number) => this.send<void>('POST', `/profiles/${id}/journal/texts/${textId}/read`);
  journalObserve = (id: number, date: string, code: string, value: number) =>
    this.send<JournalDayPage>('POST', `/profiles/${id}/journal/days/${date}/observations`, { code, value });
  journalEdit = (id: number, obs: number, e: { value?: number; rejected?: boolean }) => this.send<JournalDayPage>('PUT', `/profiles/${id}/journal/observations/${obs}`, e);
  journalAccept = (id: number, obs: number) => this.send<JournalDayPage>('POST', `/profiles/${id}/journal/observations/${obs}/accept`, {});
  journalOnset = (id: number, date: string, time: string | null) => this.send<void>('PUT', `/profiles/${id}/journal/days/${date}/onset`, { time });
  journalConsent = (llm: boolean) => this.send<{ llm: boolean }>('PUT', '/settings/journal', { llm });
  llmCalls = () => this.get<LlmCalls>('/dev/llm');
  llmCall = (id: number) => this.get<{ request: string; response: string | null; partial: string | null }>(`/dev/llm/${id}`);
  mock = (id: number) => this.get<{ count: number }>('/dev/mock', { profile: id });
  deleteMock = (id: number) => this.send<{ count: number }>('DELETE', '/dev/mock', null, { profile: id });
  correspondences = (id: number, clean: boolean) => this.get<CorrespondenceReport>(`/profiles/${id}/journal/correspondences`, { clean });
  correspondence = (id: number, corr: string, clean: boolean) => this.get<CorrespondenceDetail>(`/profiles/${id}/journal/correspondences/${corr}`, { clean });
  suggestions = (id: number) => this.get<SuggestionState>(`/profiles/${id}/journal/suggestions`);

  retention = () => this.get<RetentionState>('/settings/retention');
  saveRetention = (r: Retention) => this.send<{ settings: Retention; removed: number }>('PUT', '/settings/retention', r);
  clearCache = () => this.send<{ removed: number }>('DELETE', '/settings/cache', null);
  narratorSettings = () => this.get<NarratorSettings>('/settings/narrator');
  narratorModels = (endpoint?: string) => this.get<{ id: string; name: string }[]>('/settings/narrator/models', { endpoint });
  saveNarratorSettings = (s: Partial<NarratorSettings> & { apiKey?: string; clearKey?: boolean }) =>
    this.send<NarratorSettings>('PUT', '/settings/narrator', s);
  themes = (id: number, at: string) => this.get<ThemeView[]>(`/profiles/${id}/themes`, { at });
  upcoming = (id: number) => this.get<Upcoming[]>(`/profiles/${id}/upcoming`, {});
  glance = (id: number, kind: string, subject: string, v?: number | null) => this.get<GlanceDoc>(`/profiles/${id}/glances/${kind}/${subject}`, { v });
  glanceBoard = (id: number, at: string) => this.get<{ enabled: boolean; levels: GlanceLevel[] }>(`/profiles/${id}/glances/board`, { at });
  path = (body: string, from: string, to: string, n: number) => this.get<PathPoint[]>('/ephemeris/path', { body, from, to, n });
  glanceFreshness = (id: number, kind: string, subject: string) => this.get<Freshness>(`/profiles/${id}/glances/${kind}/${subject}/freshness`);
  glanceJob = (id: number, kind: string, subject: string, attempt: number, from: number) =>
    this.get<{ job: NarrationJob | null }>(`/profiles/${id}/glances/${kind}/${subject}/job`, { attempt, from });
  writeGlance = (id: number, kind: string, subject: string) => this.send<NarrationJob>('POST', `/profiles/${id}/glances/${kind}/${subject}`);
  event = (id: number, key: string) => this.get<DEvent>(`/profiles/${id}/events/${key}`);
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
