import { ChangeDetectionStrategy, Component, effect, inject, isDevMode, signal, untracked } from '@angular/core';
import { Api } from '../core/api';
import { TPipe } from '../core/i18n';
import { Store } from '../core/store';

/** Development: says that some of what is shown is made up, and deletes it. */
@Component({
  selector: 'app-mock-banner',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (count()) { <span>{{ 'mock.text' | t: { n: count() } }}</span> <button type="button" (click)="remove()">{{ 'mock.delete' | t }}</button> }`,
  styles: `
    :host { display: flex; gap: 12px; justify-content: center; align-items: center; font: 500 12px var(--font-ui); color: var(--gold); }
    :host:not(:empty) { padding: 4px 16px; }
    button { border: 0; background: none; color: inherit; text-decoration: underline; cursor: pointer; font: inherit; min-height: 28px; }
  `,
})
export class MockBanner {
  private readonly api = inject(Api);
  private readonly store = inject(Store);
  protected readonly count = signal(0);

  constructor() {
    if (!isDevMode()) return;
    effect(() => {
      const id = this.store.profile()?.id;
      untracked(() => {
        if (id) this.api.mock(id).then((m) => this.count.set(m.count)).catch(() => undefined);
      });
    });
  }

  protected async remove(): Promise<void> {
    const id = this.store.profile()?.id;
    if (!id) return;
    await this.api.deleteMock(id);
    location.reload();
  }
}
