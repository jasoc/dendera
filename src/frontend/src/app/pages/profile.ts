import { ChangeDetectionStrategy, Component, afterNextRender, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorText } from '../core/api';
import { Sex, figureFor } from '../core/figures';
import { I18n, LOCALES, Locale, TPipe } from '../core/i18n';
import { NarratorSettings, Place, Profile, ProfileInput, RetentionState } from '../core/models';
import { Store } from '../core/store';

/** Profiles (birth data, where you live, schools, language) and the instance settings: the AI narrator. */
@Component({
  selector: 'app-profile',
  imports: [TPipe, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header>
        <p class="kicker">{{ 'profile.kicker' | t }}</p>
        <h1>{{ 'profile.title' | t }}</h1>
      </header>

      <section class="row">
        @for (p of store.profiles(); track p.id) {
          <button type="button" class="tab" [class.on]="p.id === store.profileId()" (click)="choose(p)">{{ p.name }}</button>
        }
        <button type="button" class="tab" [class.on]="!form().id" (click)="newProfile()">+ {{ 'profile.new' | t }}</button>
      </section>

      <section class="card" id="dati">
        <label>{{ 'profile.name' | t }} <input [ngModel]="form().name" (ngModelChange)="set({ name: $event })" /></label>
        <div class="two">
          <label>{{ 'profile.birthDate' | t }} <input type="datetime-local" [ngModel]="form().birthLocal" (ngModelChange)="set({ birthLocal: $event }); refreshOffset()" /></label>
          <label>{{ 'profile.offset' | t }} <input type="number" [ngModel]="form().birthUtcOffsetMinutes" (ngModelChange)="set({ birthUtcOffsetMinutes: +$event })" /></label>
        </div>
        <label>{{ 'profile.birthPlace' | t }}
          <input [ngModel]="birthQuery()" (ngModelChange)="search('birth', $event)" [placeholder]="'profile.searchPlace' | t" />
        </label>
        @if (results().length && searching() === 'birth') {
          <div class="results">@for (r of results(); track $index) { <button type="button" (click)="placeBirth(r)">{{ placeLabel(r) }}</button> }</div>
        }
        <p class="meta">{{ form().birthPlace }} ({{ form().birthLatitude.toFixed(3) }}, {{ form().birthLongitude.toFixed(3) }}) · {{ form().birthTimeZone }}</p>
        <label>{{ 'profile.currentPlace' | t }}
          <input [ngModel]="currentQuery()" (ngModelChange)="search('current', $event)" [placeholder]="'profile.searchPlace' | t" />
        </label>
        @if (results().length && searching() === 'current') {
          <div class="results">@for (r of results(); track $index) { <button type="button" (click)="placeCurrent(r)">{{ placeLabel(r) }}</button> }</div>
        }
        <p class="meta">{{ form().currentPlace }} ({{ form().currentLatitude.toFixed(3) }}, {{ form().currentLongitude.toFixed(3) }})</p>
        <div class="two">
          <label>{{ 'profile.houses' | t }}
            <select [ngModel]="form().houseSystem" (ngModelChange)="set({ houseSystem: $event })">
              <option value="Placidus">Placidus</option><option value="WholeSign">Whole Sign</option><option value="Porphyry">Porphyry</option>
            </select>
          </label>
          <label>{{ 'profile.language' | t }}
            <select [ngModel]="form().language" (ngModelChange)="set({ language: $event }); useLocale($event)">
              @for (l of locales; track l) { <option [value]="l">{{ 'locale.' + l | t }}</option> }
            </select>
          </label>
        </div>
        <label>{{ 'profile.sex' | t }}
          <select [ngModel]="form().sex ?? ''" (ngModelChange)="set({ sex: $event || null })">
            <option value="" disabled hidden>{{ 'profile.sexUnset' | t }}</option>
            @for (s of sexes; track s) { <option [value]="s">{{ 'profile.sexes.' + s | t }}</option> }
          </select>
        </label>
        <p class="meta">{{ (form().sex ? 'profile.sexHint' : 'profile.sexMissing') | t }}</p>
        @if (credit(); as c) { <p class="meta">{{ c | t }}</p> }
        <fieldset>
          <legend>{{ 'profile.schools' | t }}</legend>
          @for (s of store.catalog()?.schools ?? []; track s.id) {
            <label class="check"><input type="checkbox" [checked]="form().schools.includes(s.id)" (change)="toggle(s.id)" /> {{ s.name }}</label>
          }
        </fieldset>
        <div class="actions">
          <button type="button" class="d-btn primary" [disabled]="!form().sex" (click)="save()">{{ 'common.save' | t }}</button>
          @if (form().id) { <button type="button" class="d-btn danger" (click)="remove()">{{ 'profile.delete' | t }}</button> }
          @if (message()) { <span class="ok">{{ message() }}</span> }
          @if (error()) { <span class="error">{{ error() }}</span> }
        </div>
      </section>

      <section class="card" id="narratore">
        <h2>{{ 'narrator.title' | t }}</h2>
        <p class="lede">{{ 'narrator.lede' | t }}</p>
        <label>{{ 'narrator.endpoint' | t }} <input [(ngModel)]="endpoint" placeholder="https://openrouter.ai/api/v1" /></label>
        <label>{{ 'narrator.model' | t }}
          <input [(ngModel)]="model" list="narrator-models" [placeholder]="'narrator.modelHint' | t" />
          <datalist id="narrator-models">@for (m of models(); track m.id) { <option [value]="m.id">{{ m.name }}</option> }</datalist>
        </label>
        <div class="actions">
          <button type="button" class="d-btn" (click)="loadModels()">{{ 'narrator.loadModels' | t }}</button>
          @if (models().length) { <span class="meta">{{ 'narrator.modelsFound' | t: { n: models().length } }}</span> }
        </div>
        <label>{{ 'narrator.key' | t }} <input type="password" [(ngModel)]="apiKey" [placeholder]="narrator()?.hasKey ? ('narrator.keySaved' | t) : ''" autocomplete="off" /></label>
        <div class="two">
          <label>{{ 'narrator.window' | t }} <input type="number" min="1" max="14" [(ngModel)]="windowDays" /></label>
          <label>{{ 'narrator.cap' | t }} <input type="number" min="1" [(ngModel)]="cap" /></label>
        </div>
        <p class="meta">{{ (narrator()?.enabled ? 'narrator.on' : 'narrator.off') | t }} · {{ 'narrator.calls' | t: { n: narrator()?.callsThisMonth ?? 0, cap: narrator()?.monthlyCap ?? 0 } }}</p>
        <div class="actions">
          <button type="button" class="d-btn primary" (click)="saveNarrator()">{{ 'common.save' | t }}</button>
          @if (narrator()?.hasKey) { <button type="button" class="d-btn danger" (click)="clearKey()">{{ 'narrator.clearKey' | t }}</button> }
        </div>
      </section>

      <section class="card" id="avvisi">
        <h2>{{ 'profile.notifyTitle' | t }}</h2>
        <p class="muted">{{ 'profile.notifyLede' | t }}</p>
        <button type="button" class="d-btn" (click)="toggleNotify()">{{ (notify() ? 'profile.notifyOff' : 'profile.notifyOn') | t }}</button>
      </section>

      <section class="card" id="archivio">
        <h2>{{ 'retention.title' | t }}</h2>
        <p class="muted">{{ 'retention.lede' | t }}</p>
        @if (retention(); as r) {
          @for (k of retentionKeys; track k) {
            <label>{{ 'retention.' + k | t }}
              <input type="number" min="0" [ngModel]="$any(r.settings)[k]" (ngModelChange)="setRetention(k, $event)" />
            </label>
          }
          <p class="muted">{{ 'retention.stored' | t: { samples: r.stored.samples, days: r.stored.sampleDays, narrations: r.stored.narrations, readings: r.stored.readings, views: r.stored.views } }}</p>
          <div class="row-actions">
            <button type="button" class="d-btn primary" (click)="saveRetention()">{{ 'common.save' | t }}</button>
            <button type="button" class="d-btn" (click)="clearCache()">{{ 'retention.clearCache' | t }}</button>
            @if (retentionMsg()) { <span class="muted">{{ retentionMsg() }}</span> }
          </div>
        }
      </section>
    </div>
  `,
  styles: `
    .page { max-width: 760px; margin: 0 auto; padding: 20px 16px 60px; display: grid; gap: 16px; }
    .kicker { margin: 0; font: 600 10.5px var(--font-ui); letter-spacing: .2em; text-transform: uppercase; color: var(--accent); }
    h1 { margin: 0; font: 500 clamp(32px, 4.5vw, 44px)/1.05 var(--font-title); letter-spacing: .01em; }
    h2 { margin: 0; font: 600 10.5px var(--font-ui); letter-spacing: .2em; text-transform: uppercase; color: var(--accent); }
    .lede { margin: 0; color: var(--muted); }
    .row { display: flex; gap: 6px; flex-wrap: wrap; }
    .tab { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 999px; padding: 5px 12px; cursor: pointer; font: inherit; }
    .tab.on { border-color: var(--accent); color: var(--accent); }
    .card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-l); padding: 14px; display: grid; gap: 10px; }
    label { display: grid; gap: 4px; color: var(--muted); font-size: 13px; }
    input, select { background: rgba(255, 248, 232, 0.04); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 7px 9px; font: 14px var(--font-ui); color-scheme: dark; }
    .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
    .results { display: grid; gap: 4px; }
    .results button { text-align: left; background: rgba(255, 248, 232, 0.04); border: 1px solid var(--line); color: var(--text); border-radius: 6px; padding: 6px 8px; cursor: pointer; font: inherit; }
    .meta { margin: 0; font: 12px var(--font-mono); color: var(--muted); }
    fieldset { border: 1px solid var(--line); border-radius: 8px; display: grid; gap: 6px; }
    legend { color: var(--muted); font-size: 13px; }
    .check { display: flex; gap: 8px; align-items: center; color: var(--text); }
    .actions { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    .primary { background: var(--accent); color: var(--accent-ink); border: 0; border-radius: 999px; padding: 7px 16px; font: 600 13px var(--font-ui); cursor: pointer; }
    .danger { background: transparent; color: var(--danger); border: 1px solid color-mix(in srgb, var(--danger) 50%, transparent); border-radius: 999px; padding: 6px 14px; cursor: pointer; font: inherit; }
    .ok { color: var(--ok); }
    .error { color: var(--danger); }
  `,
})
export class ProfilePage {
  /** A link to one part of the page. */
  readonly section = input<string>();
  protected readonly retention = signal<RetentionState | null>(null);
  protected readonly retentionMsg = signal<string | null>(null);
  protected readonly retentionKeys = ['signalsDays', 'narrationsDays', 'readingsDays', 'cacheDays'] as const;

  protected setRetention(k: string, v: number): void {
    this.retention.update((r) => (r ? { ...r, settings: { ...r.settings, [k]: Math.max(0, Number(v) || 0) } } : r));
  }

  protected async saveRetention(): Promise<void> {
    const r = this.retention();
    if (!r) return;
    const res = await this.apiRetention.saveRetention(r.settings);
    this.retentionMsg.set(this.i18nRetention.t('retention.saved', { n: res.removed }));
    this.retention.set(await this.apiRetention.retention());
  }

  protected async clearCache(): Promise<void> {
    const res = await this.apiRetention.clearCache();
    this.retentionMsg.set(this.i18nRetention.t('retention.cleared', { n: res.removed }));
    this.retention.set(await this.apiRetention.retention());
  }

  private readonly apiRetention = inject(Api);
  private readonly i18nRetention = inject(I18n);
  private readonly _retentionInit = this.apiRetention.retention().then((r) => this.retention.set(r)).catch(() => undefined);

  /** Browser notifications for "In arrivo" (only while the app is open: no push server yet). */
  protected readonly notify = signal(readNotify());

  protected async toggleNotify(): Promise<void> {
    if (this.notify()) {
      writeNotify(false);
      this.notify.set(false);
      return;
    }
    if (!('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    writeNotify(perm === 'granted');
    this.notify.set(perm === 'granted');
  }

  protected readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  protected readonly locales = LOCALES;
  protected readonly sexes: Sex[] = ['female', 'male', 'intersex'];
  protected readonly credit = computed(() => figureFor(this.form().sex)?.credit);
  protected readonly form = signal<ProfileInput & { id?: number }>(this.empty());
  protected readonly birthQuery = signal('');
  protected readonly currentQuery = signal('');
  protected readonly results = signal<Place[]>([]);
  protected readonly searching = signal<'birth' | 'current' | null>(null);
  protected readonly message = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly narrator = signal<NarratorSettings | null>(null);
  protected readonly models = signal<{ id: string; name: string }[]>([]);
  protected endpoint = '';
  protected model = '';
  protected apiKey = '';
  protected windowDays = 3;
  protected cap = 300;
  private timer = 0;

  constructor() {
    effect(() => {
      const p = this.store.profile();
      untracked(() => (p ? this.choose(p) : this.newProfile()));
    });
    afterNextRender(() => { const id = this.section(); if (id) document.getElementById(id)?.scrollIntoView(); });
    void this.api.narratorSettings().then((s) => this.applyNarrator(s));
  }

  protected choose(p: Profile): void {
    this.store.select(p.id);
    const { birthUtc: _ignored, ...rest } = p;
    this.form.set({ ...rest, birthLocal: p.birthLocal.slice(0, 16) });
    this.birthQuery.set(p.birthPlace);
    this.currentQuery.set(p.currentPlace);
  }

  protected newProfile(): void {
    this.form.set(this.empty());
    this.birthQuery.set('');
    this.currentQuery.set('');
  }

  protected set(p: Partial<ProfileInput>): void {
    this.form.update((f) => ({ ...f, ...p }));
    this.message.set(null);
  }

  protected toggle(id: string): void {
    const s = this.form().schools;
    this.set({ schools: s.includes(id) ? s.filter((x) => x !== id) : [...s, id] });
  }

  protected search(which: 'birth' | 'current', q: string): void {
    (which === 'birth' ? this.birthQuery : this.currentQuery).set(q);
    clearTimeout(this.timer);
    if (q.trim().length < 3) {
      this.results.set([]);
      return;
    }
    this.timer = window.setTimeout(async () => {
      this.searching.set(which);
      this.results.set(await this.api.geocode(q).catch(() => []));
    }, 350);
  }

  protected placeLabel(p: Place): string {
    return [p.name, p.region, p.country].filter(Boolean).join(', ');
  }

  protected placeBirth(p: Place): void {
    this.set({ birthPlace: this.placeLabel(p), birthLatitude: p.latitude, birthLongitude: p.longitude, birthTimeZone: p.timeZone ?? null });
    if (!this.form().currentPlace) this.placeCurrent(p);
    this.birthQuery.set(this.placeLabel(p));
    this.results.set([]);
    void this.refreshOffset();
  }

  protected placeCurrent(p: Place): void {
    this.set({ currentPlace: this.placeLabel(p), currentLatitude: p.latitude, currentLongitude: p.longitude, currentTimeZone: p.timeZone ?? null });
    this.currentQuery.set(this.placeLabel(p));
    this.results.set([]);
  }

  async refreshOffset(): Promise<void> {
    const f = this.form();
    if (!f.birthTimeZone || !f.birthLocal) return;
    try {
      const r = await this.api.timezoneOffset(f.birthTimeZone, f.birthLocal);
      this.set({ birthUtcOffsetMinutes: r.offsetMinutes });
    } catch {
      /* keep the manual value */
    }
  }

  protected useLocale(l: Locale): void {
    void this.i18n.use(l);
  }

  protected async save(): Promise<void> {
    this.error.set(null);
    try {
      const { id, ...input } = this.form();
      const saved = id ? await this.api.updateProfile(id, input) : await this.api.createProfile(input);
      this.store.upsert(saved);
      this.store.select(saved.id);
      this.message.set(this.i18n.t('profile.saved'));
    } catch (e) {
      this.error.set(errorText(e));
    }
  }

  protected async remove(): Promise<void> {
    const id = this.form().id;
    if (!id) return;
    await this.api.deleteProfile(id);
    this.store.remove(id);
  }

  protected async saveNarrator(): Promise<void> {
    const s = await this.api.saveNarratorSettings({
      endpoint: this.endpoint, model: this.model, apiKey: this.apiKey || undefined, windowDays: this.windowDays, monthlyCap: this.cap,
    });
    this.apiKey = '';
    this.applyNarrator(s);
    if (!this.models().length) void this.loadModels();
  }

  protected async loadModels(): Promise<void> {
    this.models.set(await this.api.narratorModels(this.endpoint).catch(() => []));
  }

  protected async clearKey(): Promise<void> {
    this.applyNarrator(await this.api.saveNarratorSettings({ clearKey: true }));
  }

  private applyNarrator(s: NarratorSettings): void {
    this.narrator.set(s);
    this.endpoint = s.endpoint ?? '';
    this.model = s.model ?? '';
    this.windowDays = s.windowDays;
    this.cap = s.monthlyCap;
  }

  private empty(): ProfileInput & { id?: number } {
    return {
      name: '', birthLocal: '1990-01-01T12:00', birthUtcOffsetMinutes: 60, birthTimeKnown: true, birthPlace: '', birthLatitude: 41.9,
      birthLongitude: 12.5, birthTimeZone: 'Europe/Rome', currentPlace: '', currentLatitude: 41.9, currentLongitude: 12.5,
      currentTimeZone: 'Europe/Rome', houseSystem: 'Placidus', schools: (this.store.catalog()?.schools ?? []).map((s) => s.id), language: 'it', sex: null,
    };
  }
}

function readNotify(): boolean {
  try {
    return localStorage.getItem('dendera.notify') === '1';
  } catch {
    return false;
  }
}

function writeNotify(on: boolean): void {
  try {
    localStorage.setItem('dendera.notify', on ? '1' : '0');
  } catch {
    /* ignore */
  }
}
