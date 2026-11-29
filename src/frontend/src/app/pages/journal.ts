import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Glyph } from '../components/glyph';
import { Icon } from '../components/icon';
import { Api, errorText } from '../core/api';
import { I18n, TPipe } from '../core/i18n';
import { DEvent, JournalDayPage, JournalDaySummary, JournalObservation, JournalParameter, JournalText } from '../core/models';
import { Store } from '../core/store';
import { GROUP_ICONS, toneColor } from '../core/journal-model';

const SAVE_DELAY = 1200;

/** The journal: the person's words, what was read in them (always correctable), and the month at a glance. */
@Component({
  selector: 'app-journal',
  imports: [TPipe, FormsModule, RouterLink, Icon, Glyph],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="jr-head d-etched">
        <p class="d-kicker">{{ 'journal.kicker' | t }}</p>
        <h1 class="d-title">{{ 'journal.title' | t }}</h1>
        <a routerLink="/diario/chi-ci-azzecca">{{ 'nav.chiCiAzzecca' | t }}</a>
      </header>

      <section class="jr-cal">
        <header>
          <button type="button" class="d-btn" (click)="month(-1)" [attr.aria-label]="'journal.prevMonth' | t"><app-icon name="chevron_left" [size]="18" /></button>
          <b>{{ monthLabel() }}</b>
          <button type="button" class="d-btn" (click)="month(1)" [attr.aria-label]="'journal.nextMonth' | t"><app-icon name="chevron_right" [size]="18" /></button>
        </header>
        <div class="jr-grid">
          @for (c of cells(); track $index) {
            @if (c) {
              <a [routerLink]="['/diario', c.date]" queryParamsHandling="preserve" class="jr-cell" [class.on]="c.date === day()" [class.today]="c.date === today" [style.--tone]="c.color">
                <b>{{ c.n }}</b>
                <span>@for (g of c.icons; track $index) { <app-icon [name]="g" [size]="13" /> }</span>
              </a>
            } @else { <i></i> }
          }
        </div>
      </section>

      <section class="jr-day">
        <h2>{{ dayLabel() }}</h2>
        @if (page(); as p) {
          @for (t of p.texts; track t.id) {
            @if (editing() !== t.id) {
              <article class="jr-text">
                <p>@for (x of marked(t); track $index) { @if (x.mark) { <mark [title]="x.title">{{ x.s }}</mark> } @else { {{ x.s }} } }</p>
                <footer>
                  @if (t.at) { <span>{{ t.at.slice(0, 5) }}</span> }
                  @if (t.source === 'mock') { <span>{{ 'version.mock' | t }}</span> }
                  @if (t.extractError) { <span class="err">{{ t.extractError }}</span> }
                  @else if (t.source === 'user') { <span>{{ (t.extractedAt ? 'journal.read' : p.consent ? 'journal.reading' : 'journal.unread') | t }}</span> }
                  @if (t.source === 'user') {
                    <button type="button" (click)="edit(t)">{{ 'journal.edit' | t }}</button>
                    @if (p.consent) { <button type="button" (click)="reread(t)">{{ 'journal.reread' | t }}</button> }
                    <button type="button" (click)="remove(t)">{{ 'journal.delete' | t }}</button>
                  }
                </footer>
              </article>
            }
          }
          <textarea rows="5" [placeholder]="'journal.placeholder' | t" [ngModel]="draft()" (ngModelChange)="typed($event)" (blur)="flush()"></textarea>
          <p class="jr-state" aria-live="polite">{{ saveState() ? (saveState()! | t) : '' }}</p>
          @if (error()) { <p class="err">{{ error() }}</p> }

          <div class="jr-chips">
            @for (c of p.chips; track c) {
              <div class="jr-chip">
                <span>{{ name(c) }}?</span>
                <div class="d-seg">
                  @for (o of options(c); track o.v) { <button type="button" [class.on]="chipValue(c) === o.v" (click)="chip(c, o.v)">{{ o.key | t }}</button> }
                </div>
              </div>
            }
          </div>

          @if (said().length) {
            <h3>{{ 'journal.values' | t }}</h3>
            <ul class="jr-values">
              @for (o of said(); track o.id) {
                <li>
                  <app-icon [name]="icon(o.code)" [size]="17" />
                  <span>{{ name(o.code) }}</span>
                  <input type="number" [min]="0" [max]="max(o.code)" step="1" [ngModel]="o.value" (change)="setValue(o, $event)" [attr.aria-label]="name(o.code)" />
                  <small>{{ 'journal.scale.' + scale(o.code) | t }}</small>
                  <button type="button" (click)="reject(o)" [attr.aria-label]="'journal.reject' | t" [title]="'journal.reject' | t"><app-icon name="close" [size]="16" /></button>
                </li>
              }
            </ul>
          }
          @for (o of others(); track o.id) {
            <p class="jr-other">«{{ o.quote }}» <button type="button" class="d-btn" (click)="accept(o)">{{ 'journal.accept' | t }}</button>
              <button type="button" class="d-btn" (click)="reject(o)">{{ 'journal.ignore' | t }}</button></p>
          }
          @if (silent()) { <p class="muted">{{ 'journal.implied' | t: { n: silent() } }}</p> }

          <label class="jr-onset">{{ 'journal.onset' | t }} <input type="time" [ngModel]="p.onset ?? ''" (change)="onset($event)" /></label>
          <label class="jr-consent"><input type="checkbox" [checked]="p.consent" (change)="consent($event)" /> {{ 'journal.consent' | t }}</label>

          @if (facts().length) {
            <h3>{{ 'journal.facts' | t }}</h3>
            <ul class="jr-facts">@for (e of facts(); track e.id) { <li><app-glyph [key]="'kind:' + e.kind" [size]="22" /> {{ e.title }}</li> }</ul>
          }
        }
      </section>
    </div>
  `,
  styles: `
    .page { max-width: 1100px; margin: 0 auto; padding: 20px 16px 80px; display: grid; gap: 22px; grid-template-columns: minmax(0, 360px) minmax(0, 1fr); align-items: start; }
    .jr-head { grid-column: 1 / -1; display: grid; gap: 6px; }
    .jr-cal header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; text-transform: capitalize; }
    .jr-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
    .jr-cell { min-height: 46px; display: grid; align-content: space-between; padding: 4px 5px; border-radius: 10px; text-decoration: none; color: var(--text);
      background: color-mix(in srgb, var(--tone, transparent) 30%, var(--surface)); border: 1px solid transparent; }
    .jr-cell b { font: 500 12px var(--font-mono); }
    .jr-cell span { display: flex; color: var(--muted); height: 13px; overflow: hidden; }
    .jr-cell.today { border-color: var(--gold); }
    .jr-cell.on { border-color: var(--accent); }
    .jr-day { display: grid; gap: 14px; }
    h2 { margin: 0; font: var(--title-weight) 20px var(--font-title); }
    h2::first-letter { text-transform: uppercase; }
    h3 { margin: 6px 0 0; font: var(--title-weight) 14px var(--font-title); }
    .jr-text { padding: 14px 16px; border-radius: var(--r-m); background: var(--surface); border: 1px solid var(--line); }
    .jr-text p { margin: 0 0 8px; line-height: 1.6; white-space: pre-line; }
    .jr-text footer { display: flex; flex-wrap: wrap; gap: 12px; color: var(--faint); font-size: 12px; }
    .jr-text footer button { border: 0; background: none; padding: 0; color: var(--accent); cursor: pointer; font: inherit; }
    mark { background: none; color: inherit; text-decoration: underline; text-decoration-color: var(--gold); text-decoration-thickness: 2px; text-underline-offset: 4px; }
    textarea { width: 100%; resize: vertical; line-height: 1.6; font-size: 16px; }
    .jr-state { margin: -8px 0 0; min-height: 16px; color: var(--faint); font-size: 12px; }
    .err { color: var(--danger); }
    .jr-chips { display: grid; gap: 8px; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); }
    .jr-chip { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .jr-chip button { min-height: 36px; }
    .jr-values, .jr-facts { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
    .jr-values li { display: flex; align-items: center; gap: 10px; }
    .jr-values li span { flex: 1; }
    .jr-values input { width: 68px; }
    .jr-values small { width: 84px; color: var(--faint); }
    .jr-values button { border: 0; background: none; color: var(--faint); cursor: pointer; min-width: 36px; min-height: 36px; }
    .jr-facts li { display: flex; align-items: center; gap: 8px; }
    .jr-other { margin: 0; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .jr-onset, .jr-consent { display: flex; align-items: center; gap: 10px; color: var(--muted); font-size: 13px; }
    @media (max-width: 820px) { .page { grid-template-columns: minmax(0, 1fr); } .jr-day { order: -1; } .jr-head { order: -2; } }
  `,
})
export class Journal implements OnDestroy {
  readonly date = input<string>();
  protected readonly store = inject(Store);
  protected readonly i18n = inject(I18n);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly today = iso(new Date());
  protected readonly day = computed(() => (/^\d{4}-\d\d-\d\d$/.test(this.date() ?? '') ? this.date()! : this.today));
  protected readonly dayLabel = computed(() => this.i18n.date(this.day() + 'T12:00:00', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  private readonly first = signal(this.today.slice(0, 7));
  protected readonly monthLabel = computed(() => this.i18n.date(this.first() + '-01T12:00:00', { month: 'long', year: 'numeric' }));
  private readonly summaries = signal(new Map<string, JournalDaySummary>());
  private readonly vocabulary = signal(new Map<string, JournalParameter>());
  protected readonly page = signal<JournalDayPage | null>(null);
  protected readonly facts = signal<DEvent[]>([]);
  protected readonly draft = signal('');
  protected readonly editing = signal<number | null>(null);
  protected readonly saveState = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  private timer = 0;
  private poll = 0;
  private saving: Promise<void> = Promise.resolve();

  protected readonly cells = computed(() => {
    const [y, m] = this.first().split('-').map(Number);
    const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
    const count = new Date(y, m, 0).getDate();
    const list: ({ n: number; date: string; color: string; icons: string[] } | null)[] = Array(lead).fill(null);
    for (let n = 1; n <= count; n++) {
      const date = `${this.first()}-${String(n).padStart(2, '0')}`;
      const s = this.summaries().get(date);
      list.push({ n, date, color: s ? toneColor(s.tone) : 'transparent', icons: (s?.groups ?? []).slice(0, 3).map((g) => GROUP_ICONS[g]?.icon ?? 'star') });
    }
    return list;
  });
  private readonly counting = computed(() => (this.page()?.observations ?? []).filter((o) => o.counts));
  protected readonly said = computed(() => this.counting().filter((o) => o.source !== 'implied' && !(o.source === 'mock' && o.value === 0)));
  protected readonly others = computed(() => (this.page()?.observations ?? []).filter((o) => o.code === 'other' && o.status === 'proposed'));
  protected readonly silent = computed(() => this.counting().filter((o) => o.source === 'implied').length);

  constructor() {
    effect(() => {
      const id = this.store.profile()?.id;
      const day = this.day();
      untracked(() => {
        void this.flush();
        this.draft.set('');
        this.editing.set(null);
        this.page.set(null);
        this.facts.set([]);
        this.first.set(day.slice(0, 7));
        if (id) void this.load(id, day);
      });
    });
    effect(() => {
      const id = this.store.profile()?.id;
      const m = this.first();
      untracked(() => {
        if (id) void this.loadMonth(id, m);
      });
    });
    effect(() => {
      const id = this.store.profile()?.id;
      untracked(() => {
        if (id) this.api.journalVocabulary(id).then((v) => this.vocabulary.set(new Map(v.map((x) => [x.code, x])))).catch(() => undefined);
      });
    });
  }

  ngOnDestroy(): void {
    void this.flush();
    clearTimeout(this.poll);
  }

  private async load(id: number, day: string): Promise<void> {
    try {
      const page = await this.api.journalDay(id, day);
      if (day !== this.day()) return;
      this.page.set(page);
      this.watch();
      const m = await this.api.moment(id, new Date(`${day}T12:00:00`).toISOString());
      if (day === this.day()) this.facts.set(m.events.filter((e) => e.family === 'fact' && e.tier <= 3).sort((a, b) => b.score - a.score).slice(0, 8));
    } catch (e) {
      this.error.set(errorText(e));
    }
  }

  private async loadMonth(id: number, m: string): Promise<void> {
    const [y, mm] = m.split('-').map(Number);
    const list = await this.api.journalDays(id, `${m}-01`, iso(new Date(y, mm, 0))).catch(() => []);
    this.summaries.update((s) => { const n = new Map(s); for (const d of list) n.set(d.date, d); return n; });
  }

  /** While a text is being read, look again until it is done. */
  private watch(): void {
    clearTimeout(this.poll);
    const p = this.page();
    if (!p?.consent || !p.texts.some((t) => t.source === 'user' && !t.extractedAt && !t.extractError)) return;
    this.poll = window.setTimeout(() => {
      const id = this.store.profile()?.id;
      const day = this.day();
      if (id) void this.api.journalDay(id, day).then((x) => { if (day === this.day()) { this.page.set(x); this.watch(); } }).catch(() => undefined);
    }, 4000);
  }

  protected month(k: number): void {
    const [y, m] = this.first().split('-').map(Number);
    this.first.set(iso(new Date(y, m - 1 + k, 1)).slice(0, 7));
  }

  // ---------- writing ----------

  protected typed(s: string): void {
    this.draft.set(s);
    this.saveState.set('journal.saving');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), SAVE_DELAY);
  }

  /** Saves the box at once; saves queue up so a text is never created twice. */
  protected flush(): Promise<void> {
    clearTimeout(this.timer);
    const [text, day, id] = [this.draft(), this.page()?.date, this.store.profile()?.id];
    if (!text.trim() || !day || !id) return this.saving;
    this.saving = this.saving.then(async () => {
      const editing = this.page()?.date === day ? this.editing() : null;
      const known = this.page()?.texts.find((t) => t.id === editing);
      if (known?.text === text) return;
      try {
        const t = editing ? await this.api.journalSaveText(id, editing, text) : await this.api.journalAddText(id, day, text);
        if (this.page()?.date !== day) return;
        if (this.draft()) this.editing.set(t.id);
        this.page.update((p) => p && { ...p, texts: p.texts.some((x) => x.id === t.id) ? p.texts.map((x) => (x.id === t.id ? t : x)) : [...p.texts, t] });
        this.saveState.set('journal.saved');
        this.watch();
        void this.loadMonth(id, day.slice(0, 7));
      } catch (e) {
        this.error.set(errorText(e));
      }
    });
    return this.saving;
  }

  protected edit(t: JournalText): void {
    void this.flush().then(() => {
      this.editing.set(t.id);
      this.draft.set(t.text);
    });
  }

  protected reread(t: JournalText): void {
    void this.act(async (id) => { await this.api.journalReread(id, t.id); return this.api.journalDay(id, this.day()); });
  }

  protected remove(t: JournalText): void {
    if (confirm(this.i18n.t('journal.deleteAsk'))) void this.act(async (id) => { await this.api.journalDeleteText(id, t.id); return this.api.journalDay(id, this.day()); });
  }

  private async act(run: (id: number) => Promise<JournalDayPage>): Promise<void> {
    const id = this.store.profile()?.id;
    if (!id) return;
    this.error.set(null);
    try {
      this.page.set(await run(id));
      this.watch();
      void this.loadMonth(id, this.day().slice(0, 7));
    } catch (e) {
      this.error.set(errorText(e));
    }
  }

  // ---------- values ----------

  protected name(code: string): string {
    return this.vocabulary().get(code)?.name ?? code;
  }
  protected scale(code: string): string {
    return this.vocabulary().get(code)?.scale ?? 'level';
  }
  protected max(code: string): number {
    return { presence: 1, level: 4, minutes: 1440, hours: 24, count: 50 }[this.scale(code)] ?? 4;
  }
  protected icon(code: string): string {
    return GROUP_ICONS[this.vocabulary().get(code)?.group ?? '']?.icon ?? 'star';
  }
  protected options(code: string): { v: number; key: string }[] {
    return this.scale(code) === 'presence'
      ? [{ v: 0, key: 'journal.chip.no' }, { v: 1, key: 'journal.chip.yes' }]
      : [{ v: 0, key: 'journal.chip.no' }, { v: 1, key: 'journal.chip.some' }, { v: 3, key: 'journal.chip.strong' }];
  }
  protected chipValue(code: string): number | null {
    const o = this.counting().find((x) => x.code === code && x.source !== 'implied');
    return o ? (o.value === 0 ? 0 : this.scale(code) === 'presence' ? 1 : o.value >= 2 ? 3 : 1) : null;
  }
  protected chip(code: string, value: number): void {
    void this.act((id) => this.api.journalObserve(id, this.day(), code, value));
  }
  protected setValue(o: JournalObservation, e: Event): void {
    const value = Number((e.target as HTMLInputElement).value);
    void this.act((id) => this.api.journalEdit(id, o.id, { value }));
  }
  protected reject(o: JournalObservation): void {
    void this.act((id) => this.api.journalEdit(id, o.id, { rejected: true }));
  }
  protected accept(o: JournalObservation): void {
    void this.act(async (id) => {
      const p = await this.api.journalAccept(id, o.id);
      this.vocabulary.set(new Map((await this.api.journalVocabulary(id)).map((x) => [x.code, x])));
      return p;
    });
  }
  protected onset(e: Event): void {
    const v = (e.target as HTMLInputElement).value || null;
    void this.act(async (id) => { await this.api.journalOnset(id, this.day(), v && v.length === 5 ? `${v}:00` : v); return this.api.journalDay(id, this.day()); });
  }
  protected consent(e: Event): void {
    const on = (e.target as HTMLInputElement).checked;
    void this.act(async (id) => { await this.api.journalConsent(on); return this.api.journalDay(id, this.day()); });
  }

  /** A text cut where the reader quoted it. */
  protected marked(t: JournalText): { s: string; mark: boolean; title: string }[] {
    const spots = (this.page()?.observations ?? []).filter((o) => o.textId === t.id && o.quote && o.status !== 'rejected')
      .map((o) => ({ i: t.text.toLowerCase().indexOf(o.quote!.toLowerCase()), n: o.quote!.length, title: o.code === 'other' ? '' : this.name(o.code) }))
      .filter((s) => s.i >= 0).sort((a, b) => a.i - b.i);
    const out: { s: string; mark: boolean; title: string }[] = [];
    let at = 0;
    for (const s of spots) {
      if (s.i < at) continue;
      if (s.i > at) out.push({ s: t.text.slice(at, s.i), mark: false, title: '' });
      out.push({ s: t.text.slice(s.i, s.i + s.n), mark: true, title: s.title });
      at = s.i + s.n;
    }
    if (at < t.text.length) out.push({ s: t.text.slice(at), mark: false, title: '' });
    return out;
  }
}

function iso(d: Date): string {
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
