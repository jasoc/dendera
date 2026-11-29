import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Api, errorText } from '../../core/api';
import { TPipe } from '../../core/i18n';
import { Freshness, GlanceDoc, NarrationJob } from '../../core/models';
import { partialJson } from '../../core/partial-json';
import { Store } from '../../core/store';
import { VersionPicker } from './version-picker';

interface Words { headline: string; paragraphs: { title: string | null; text: string; items: string[] }[]; journal: string[] }
const POLL = 400;
const GONE_AFTER = 5;

/**
 * The text of a document (day, week, story, event…) with its versions. It is never rewritten unless asked. While it is
 * being written it appears little by little; the writing goes on in the server, so a reload finds it again.
 */
@Component({
  selector: 'app-glance-text',
  imports: [VersionPicker, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (words(); as n) {
      <h3>{{ n.headline }}</h3>
      @if (!brief()) {
        @for (p of n.paragraphs; track $index) {
          @if (p.title) { <h4>{{ p.title }}</h4> }
          @for (line of lines(p.text); track $index) { <p>{{ line }}</p> }
          @if (p.items.length) { <ul>@for (i of p.items; track $index) { <li>{{ i }}</li> }</ul> }
        }
        @for (j of n.journal; track $index) { <p class="gt-journal">✎ {{ j }}</p> }
      }
    } @else if (fallback() && !job()) {
      <h3>{{ fallback() }}</h3>
    }
    @if (job(); as j) {
      <p class="gt-wait" role="status"><i></i>{{ (words() ? 'glance.writing' : 'glance.thinking') | t: { s: elapsed() } }}</p>
    }
    @if (error()) { <p class="gt-error">{{ error() }}</p> }
    @if (!brief()) {
      <app-version-picker (click)="$event.stopPropagation()" [versions]="doc()?.versions ?? []" [shown]="doc()?.narration?.number ?? null"
        [freshness]="job() ? null : freshness()" [enabled]="doc()?.enabled ?? false" [busy]="!!job() || starting()" (choose)="choose.emit($event); pick($event)" (rewrite)="rewrite()" />
    }
  `,
  styles: `
    :host { display: block; }
    h3 { margin: 0 0 6px; }
    h4 { margin: 22px 0 6px; font: var(--title-weight) 17px/1.35 var(--font-title); color: var(--white); }
    p { margin: 0 0 10px; line-height: 1.65; max-width: 70ch; }
    ul { margin: 0 0 12px; padding-left: 20px; display: grid; gap: 8px; line-height: 1.6; max-width: 68ch; }
    li::marker { color: var(--gold); }
    .gt-journal { color: var(--muted); }
    .gt-error { color: var(--danger); }
    .gt-wait { display: flex; align-items: center; gap: 10px; color: var(--muted); font-size: 13px; }
    .gt-wait i { width: 8px; height: 8px; border-radius: 50%; background: var(--gold); animation: gt-pulse 0.8s ease-in-out infinite alternate; }
    @keyframes gt-pulse { to { opacity: 0.2; } }
  `,
})
export class GlanceText implements OnDestroy {
  private readonly api = inject(Api);
  private readonly store = inject(Store);
  readonly kind = input.required<string>();
  readonly subject = input.required<string>();
  readonly fallback = input('');
  /** Only the headline (cards of the board). */
  readonly brief = input(false);
  readonly version = input<number | null>(null);
  readonly choose = output<number>();
  readonly loaded = output<GlanceDoc>();

  protected readonly doc = signal<GlanceDoc | null>(null);
  protected readonly freshness = signal<Freshness | null>(null);
  protected readonly starting = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The writing going on, without its text. */
  protected readonly job = signal<NarrationJob | null>(null);
  protected readonly elapsed = signal(0);
  /** What has arrived, and how many of its characters are already on the page. */
  private readonly arriving = signal<Words | null>(null);
  private readonly shown = signal(0);
  protected readonly words = computed<Words | null>(() => {
    const a = this.arriving();
    if (this.job()) return a && this.shown() > 0 ? cut(a, this.shown()) : null;
    return this.doc()?.narration ?? null;
  });
  private readonly schools = computed(() => this.store.profile()?.schools.join(',') ?? '');
  private readonly pid = computed(() => this.store.profile()?.id ?? null);
  private seq = 0;
  private raf = 0;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    effect(() => {
      const [id, kind, subject, v] = [this.pid(), this.kind(), this.subject(), this.version()];
      this.schools();
      untracked(() => {
        this.seq++;
        this.reset();
        this.error.set(null);
        this.freshness.set(null);
        this.doc.set(null);
        if (id !== null && subject) void this.load(id, kind, subject, v);
      });
    });
  }

  ngOnDestroy(): void {
    this.seq++;
    cancelAnimationFrame(this.raf);
  }

  private reset(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.job.set(null);
    this.arriving.set(null);
    this.shown.set(0);
  }

  private async load(id: number, kind: string, subject: string, v: number | null): Promise<void> {
    const seq = ++this.seq;
    try {
      const doc = await this.api.glance(id, kind, subject, v);
      if (seq !== this.seq) return;
      this.doc.set(doc);
      this.loaded.emit(doc);
      if (doc.writing && v === null) {
        await this.follow(id, kind, subject, seq);
        return;
      }
      if (this.brief() || !doc.narration) return;
      const f = await this.api.glanceFreshness(id, kind, subject);
      if (seq === this.seq) this.freshness.set(f);
    } catch (e) {
      if (seq === this.seq) this.error.set(errorText(e));
    }
  }

  /** Watches a writing to its end, then shows the kept text. */
  private async follow(id: number, kind: string, subject: string, seq: number): Promise<void> {
    let text = '';
    let attempt = 0;
    let misses = 0;
    while (seq === this.seq) {
      let j: NarrationJob | null = null;
      try {
        j = (await this.api.glanceJob(id, kind, subject, attempt, text.length)).job;
        misses = 0;
      } catch (e) {
        if (++misses >= GONE_AFTER) { this.error.set(errorText(e)); break; }
        await pause(POLL * 3);
        continue;
      }
      if (seq !== this.seq) return;
      if (!j) break; // the server forgot it (it restarted)
      if (j.attempt !== attempt) {
        attempt = j.attempt;
        this.arriving.set(null);
        this.shown.set(0);
      }
      text = text.slice(0, j.from) + j.text;
      this.job.set({ ...j, text: '' });
      this.elapsed.set(Math.max(0, Math.round((Date.now() - Date.parse(j.startedAt)) / 1000)));
      const w = words(partialJson(text));
      if (w) {
        this.arriving.set(w);
        this.reveal();
      }
      if (j.state === 'failed') { this.error.set(j.error); break; }
      if (j.state === 'done') {
        // What has arrived finishes appearing before the kept text takes its place.
        while (seq === this.seq && w && this.shown() < length(w)) await pause(60);
        break;
      }
      await pause(POLL);
    }
    if (seq !== this.seq) return;
    const doc = await this.api.glance(id, kind, subject, null).catch(() => null);
    if (seq !== this.seq) return;
    if (doc) {
      this.doc.set(doc);
      this.loaded.emit(doc);
    }
    this.reset();
  }

  /** Characters appear one after the other, faster when many are waiting. */
  private reveal(): void {
    if (this.raf) return;
    let last = performance.now();
    const step = (now: number) => {
      const total = length(this.arriving());
      const left = total - this.shown();
      if (left <= 0) { this.raf = 0; return; }
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const speed = Math.max(70, left * 0.9);
      this.shown.set(this.still ? total : Math.min(total, this.shown() + Math.max(1, Math.round(speed * dt))));
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  protected lines(text: string): string[] {
    return text.split(/\n+/).filter((l) => l.trim());
  }

  protected pick(v: number): void {
    const id = this.pid();
    if (id !== null) void this.load(id, this.kind(), this.subject(), v);
  }

  protected async rewrite(): Promise<void> {
    const id = this.pid();
    if (id === null || this.job()) return;
    this.starting.set(true);
    this.error.set(null);
    const [kind, subject] = [this.kind(), this.subject()];
    try {
      const j = await this.api.writeGlance(id, kind, subject);
      if (kind !== this.kind() || subject !== this.subject()) return;
      const seq = ++this.seq;
      this.reset();
      this.job.set({ ...j, text: '' });
      this.elapsed.set(0);
      void this.follow(id, kind, subject, seq);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.starting.set(false);
    }
  }
}

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const str = (x: unknown) => (typeof x === 'string' ? x : '');
const list = (x: unknown) => (Array.isArray(x) ? x : []);

/** A half-arrived answer as words; null while there is not even a headline. */
function words(x: unknown): Words | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (!str(o['headline'])) return null;
  return {
    headline: str(o['headline']),
    paragraphs: list(o['paragraphs']).filter((p) => p && typeof p === 'object')
      .map((p) => ({ title: str(p['title']) || null, text: str(p['text']), items: list(p['items']).map(str).filter(Boolean) })),
    journal: list(o['journal']).map(str).filter(Boolean),
  };
}

function length(w: Words | null): number {
  if (!w) return 0;
  return w.headline.length + w.paragraphs.reduce((s, p) => s + (p.title?.length ?? 0) + p.text.length + p.items.reduce((k, i) => k + i.length, 0), 0)
    + w.journal.reduce((s, j) => s + j.length, 0);
}

/** The first characters of a text, in reading order. */
function cut(w: Words, n: number): Words {
  const take = (s: string) => {
    const t = s.slice(0, Math.max(0, n));
    n -= s.length;
    return t;
  };
  const all = (l: string[]) => l.map(take).filter(Boolean);
  return {
    headline: take(w.headline),
    paragraphs: w.paragraphs.map((p) => ({ title: take(p.title ?? '') || null, text: take(p.text), items: all(p.items) })).filter((p) => p.title || p.text || p.items.length),
    journal: all(w.journal),
  };
}
