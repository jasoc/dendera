import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorText } from '../core/api';
import { I18n, TPipe } from '../core/i18n';
import { JournalDay, TrackRecord } from '../core/models';
import { Store } from '../core/store';

const METRICS = ['energy', 'mood', 'sleep', 'focus', 'stress', 'gut', 'head', 'body'] as const;
type Metric = (typeof METRICS)[number];

/**
 * The journal: ten seconds a day, eight values from 1 to 5 and a note. It is the judge of every school: the track
 * record compares the days inside a school's predictions with the others.
 */
@Component({
  selector: 'app-journal',
  imports: [TPipe, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header>
        <p class="kicker">{{ 'journal.kicker' | t }}</p>
        <h1>{{ 'journal.title' | t }}</h1>
        <p class="lede">{{ 'journal.lede' | t }}</p>
      </header>

      <section class="entry">
        <label class="date">{{ 'journal.date' | t }} <input type="date" [ngModel]="day().date" (ngModelChange)="pickDate($event)" /></label>
        <div class="metrics">
          @for (m of metrics; track m) {
            <div class="metric">
              <span>{{ 'metric.' + m | t }}</span>
              <div class="dots">
                @for (v of [1, 2, 3, 4, 5]; track v) {
                  <button type="button" [class.on]="day()[m] === v" (click)="setMetric(m, v)">{{ v }}</button>
                }
              </div>
            </div>
          }
        </div>
        <label class="notes">{{ 'journal.notes' | t }}
          <textarea rows="3" [ngModel]="day().notes ?? ''" (ngModelChange)="patch({ notes: $event })"></textarea>
        </label>
        <label class="onset">{{ 'journal.onset' | t }}
          <input type="time" [ngModel]="day().illnessOnset ?? ''" (ngModelChange)="patch({ illnessOnset: $event || null })" />
        </label>
        <div class="actions">
          <button type="button" class="d-btn primary" (click)="save()">{{ 'common.save' | t }}</button>
          @if (saved()) { <span class="ok">{{ 'journal.saved' | t }}</span> }
          @if (error()) { <span class="error">{{ error() }}</span> }
        </div>
      </section>

      <section>
        <h2>{{ 'journal.trackRecord' | t }}</h2>
        @if (record(); as r) {
          <p class="lede">{{ 'journal.trackLede' | t: { days: r.journalDays, predictions: r.predictions } }}</p>
          @if (r.message) { <p class="muted">{{ r.message }}</p> }
          @for (f of r.findings; track f.ruleKey + f.metric) {
            @if (f.evidence !== 'none') {
              <p class="finding" [class.good]="f.better"><b>{{ f.ruleName }}</b> ({{ store.schoolName(f.school) }}) — {{ f.text }}: {{ f.meanIn }} vs {{ f.meanOut }}, {{ f.evidence }}</p>
            }
          } @empty { <p class="muted">{{ 'journal.noFindings' | t }}</p> }
        }
      </section>

      <section>
        <h2>{{ 'journal.history' | t }}</h2>
        @for (d of days(); track d.date) {
          <button type="button" class="past" (click)="day.set(d)">
            <b>{{ i18n.date(d.date + 'T12:00:00') }}</b>
            <span>@for (m of metrics; track m) { @if (d[m]) { {{ 'metric.' + m | t }} {{ d[m] }} · } }</span>
            @if (d.notes) { <i>{{ d.notes }}</i> }
          </button>
        } @empty { <p class="muted">{{ 'journal.empty' | t }}</p> }
      </section>
    </div>
  `,
  styles: `
    .page { max-width: 820px; margin: 0 auto; padding: 20px 16px 60px; display: grid; gap: 18px; }
    .kicker { margin: 0; font: 600 10.5px var(--font-ui); letter-spacing: .2em; text-transform: uppercase; color: var(--accent); }
    h1 { margin: 0; font: 500 clamp(32px, 4.5vw, 44px)/1.05 var(--font-title); letter-spacing: .01em; }
    h2 { margin: 0 0 8px; font: 600 10.5px var(--font-ui); letter-spacing: .2em; text-transform: uppercase; color: var(--accent); }
    .lede { margin: 0; color: var(--muted); }
    .entry { background: var(--marble), var(--surface); border: 1px solid var(--line); border-radius: var(--r-l); padding: 14px; display: grid; gap: 12px; }
    .metrics { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
    .metric { display: grid; gap: 4px; }
    .dots { display: flex; gap: 4px; }
    .dots button { width: 34px; height: 34px; border-radius: 50%; border: 1px solid var(--line-strong); background: transparent; color: var(--text); cursor: pointer; font: 600 13px var(--font-mono); }
    .dots button.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
    label { display: grid; gap: 4px; color: var(--muted); font-size: 13px; }
    input, textarea { background: rgba(255, 248, 232, 0.04); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 7px 9px; font: 14px var(--font-ui); color-scheme: dark; }
    .actions { display: flex; gap: 10px; align-items: center; }
    .primary { background: var(--accent); color: var(--accent-ink); border: 0; border-radius: 999px; padding: 7px 16px; font: 600 13px var(--font-ui); cursor: pointer; }
    .ok { color: var(--ok); }
    .error { color: var(--danger); }
    .finding { margin: 0; font-size: 13.5px; color: var(--danger); }
    .finding.good { color: var(--ok); }
    .past { display: grid; gap: 2px; text-align: left; background: var(--marble), var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; color: var(--text); cursor: pointer; font: inherit; margin-bottom: 6px; width: 100%; }
    .past span { font-size: 12px; color: var(--muted); }
    .past i { font-size: 12.5px; }
    .muted { color: var(--muted); margin: 0; }
  `,
})
export class Journal {
  protected readonly store = inject(Store);
  protected readonly i18n = inject(I18n);
  private readonly api = inject(Api);
  protected readonly metrics = METRICS;
  protected readonly days = signal<JournalDay[]>([]);
  protected readonly day = signal<JournalDay>(this.blank(this.today()));
  protected readonly record = signal<TrackRecord | null>(null);
  protected readonly saved = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const p = this.store.profile();
      untracked(() => void this.load(p?.id));
    });
  }

  private async load(id?: number): Promise<void> {
    if (!id) return;
    const [days, record] = await Promise.all([this.api.journal(id), this.api.trackRecord(id)]);
    this.days.set(days);
    this.record.set(record);
    this.day.set(days.find((d) => d.date === this.today()) ?? this.blank(this.today()));
  }

  protected pickDate(date: string): void {
    this.day.set(this.days().find((d) => d.date === date) ?? this.blank(date));
  }

  protected setMetric(m: Metric, v: number): void {
    this.patch({ [m]: this.day()[m] === v ? null : v } as Partial<JournalDay>);
  }

  protected patch(p: Partial<JournalDay>): void {
    this.day.update((d) => ({ ...d, ...p }));
    this.saved.set(false);
  }

  protected async save(): Promise<void> {
    const p = this.store.profile();
    if (!p) return;
    this.error.set(null);
    try {
      const saved = await this.api.saveJournal(p.id, this.day());
      this.days.update((list) => [saved, ...list.filter((d) => d.date !== saved.date)].sort((a, b) => b.date.localeCompare(a.date)));
      this.saved.set(true);
    } catch (e) {
      this.error.set(errorText(e));
    }
  }

  private today(): string {
    const d = new Date();
    const p = (x: number) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  private blank(date: string): JournalDay {
    return { date, energy: null, mood: null, sleep: null, focus: null, stress: null, gut: null, head: null, body: null, notes: null, illnessOnset: null };
  }
}
