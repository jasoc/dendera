import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Api, errorText } from '../../core/api';
import { Freshness, GlanceDoc } from '../../core/models';
import { Store } from '../../core/store';
import { VersionPicker } from './version-picker';

/** The text of a document (day, week, story, event…) with its versions. It is never rewritten unless asked. */
@Component({
  selector: 'app-glance-text',
  imports: [VersionPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (doc()?.narration; as n) {
      <h3>{{ n.headline }}</h3>
      @if (!brief()) {
        @for (p of n.paragraphs; track $index) { <p>{{ p.text }}</p> }
        @for (j of n.journal; track $index) { <p class="gt-journal">✎ {{ j }}</p> }
      }
    } @else if (fallback()) {
      <h3>{{ fallback() }}</h3>
    }
    @if (error()) { <p class="gt-error">{{ error() }}</p> }
    @if (!brief()) {
      <app-version-picker (click)="$event.stopPropagation()" [versions]="doc()?.versions ?? []" [shown]="doc()?.narration?.number ?? null"
        [freshness]="freshness()" [enabled]="doc()?.enabled ?? false" [busy]="busy()" (choose)="choose.emit($event); pick($event)" (rewrite)="rewrite()" />
    }
  `,
  styles: `
    :host { display: block; }
    h3 { margin: 0 0 6px; }
    p { margin: 0 0 8px; }
    .gt-journal { color: var(--muted); }
    .gt-error { color: var(--danger); }
  `,
})
export class GlanceText {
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
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly schools = computed(() => this.store.profile()?.schools.join(',') ?? '');
  private readonly pid = computed(() => this.store.profile()?.id ?? null);
  private seq = 0;

  constructor() {
    effect(() => {
      const [id, kind, subject, v] = [this.pid(), this.kind(), this.subject(), this.version()];
      this.schools();
      untracked(() => {
        this.error.set(null);
        this.freshness.set(null);
        this.doc.set(null);
        if (id !== null && subject) void this.load(id, kind, subject, v);
      });
    });
  }

  private async load(id: number, kind: string, subject: string, v: number | null): Promise<void> {
    const seq = ++this.seq;
    try {
      const doc = await this.api.glance(id, kind, subject, v);
      if (seq !== this.seq) return;
      this.doc.set(doc);
      this.loaded.emit(doc);
      if (this.brief() || !doc.narration) return;
      const f = await this.api.glanceFreshness(id, kind, subject);
      if (seq === this.seq) this.freshness.set(f);
    } catch (e) {
      if (seq === this.seq) this.error.set(errorText(e));
    }
  }

  protected pick(v: number): void {
    const id = this.pid();
    if (id !== null) void this.load(id, this.kind(), this.subject(), v);
  }

  protected async rewrite(): Promise<void> {
    const id = this.pid();
    if (id === null) return;
    this.busy.set(true);
    this.error.set(null);
    const [kind, subject] = [this.kind(), this.subject()];
    try {
      await this.api.writeGlance(id, kind, subject);
      if (kind === this.kind() && subject === this.subject()) await this.load(id, kind, subject, null);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
