import { ChangeDetectionStrategy, Component, computed, effect, inject, output, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api';
import { TPipe } from '../../core/i18n';
import { DEvent, Suggestion, SuggestionState } from '../../core/models';
import { Nav } from '../../core/nav';
import { Store } from '../../core/store';
import { GlanceText } from './glance-text';

/** Dal diario: what may come in the next days because it already did, with its proof. A click lights it in the 3D. */
@Component({
  selector: 'app-suggestions',
  imports: [TPipe, GlanceText, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state(); as s) {
      @if (s.list.length) {
        <article class="d-corners sg-text"><app-glance-text kind="suggestions" subject="now" /></article>
        @for (x of s.list; track x.id + x.event.key) {
          <button type="button" class="sg" [class.on]="open() === x.id" (click)="press(x)" (mouseenter)="light.emit({ event: x.event, node: x.node })" (mouseleave)="light.emit(null)">
            <b>{{ x.title }}</b><span>{{ x.when }} · {{ x.event.title }}</span>
            <small>{{ x.evidence }} · {{ x.levelName }}@if (x.mock) { · {{ 'version.mock' | t }} }@if (x.seenBeforeWriting) { · {{ 'suggest.seen' | t }} }</small>
          </button>
          @if (open() === x.id) {
            <p class="sg-more"><a [routerLink]="['/diario', 'chi-ci-azzecca', x.id]">{{ 'suggest.proof' | t }}</a> <a [routerLink]="['/eventi', x.event.key]">{{ 'suggest.event' | t }}</a> <a [routerLink]="['/corpo', x.node]">{{ store.nodeName(x.node) }}</a></p>
          }
        }
      } @else {
        <p class="muted">{{ (s.days < s.needed ? 'suggest.tooFew' : 'suggest.none') | t: { n: s.days, min: s.needed } }}</p>
        <a routerLink="/diario" class="d-btn primary">{{ 'suggest.write' | t }}</a>
      }
      @if (s.score.hits + s.score.misses > 0) { <p class="muted">{{ 'suggest.score' | t: { hits: s.score.hits, all: s.score.hits + s.score.misses } }}</p> }
      <a routerLink="/diario/chi-ci-azzecca">{{ 'nav.chiCiAzzecca' | t }}</a>
    } @else { <p class="muted">{{ 'common.loading' | t }}</p> }
  `,
  styles: `
    :host { display: grid; gap: 10px; align-content: start; justify-items: start; }
    .sg-text { padding: 18px; width: 100%; background-color: var(--surface-raised); }
    .sg { display: grid; gap: 2px; width: 100%; text-align: left; font: inherit; color: var(--muted); background: none; border: 0; border-top: 1px solid var(--line); padding: 12px 4px; cursor: pointer; min-height: 56px; }
    .sg:hover b, .sg.on b { color: var(--primary); }
    .sg b { color: var(--white); font: 600 16px var(--font-ui); }
    .sg small { color: var(--faint); font-size: 12.5px; }
    .sg-more { margin: 0 4px 8px; display: flex; flex-wrap: wrap; gap: 16px; }
  `,
})
export class Suggestions {
  protected readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly nav = inject(Nav);
  readonly light = output<{ event: DEvent; node: string } | null>();
  protected readonly state = signal<SuggestionState | null>(null);
  protected readonly open = computed(() => (this.nav.place().parts[0] === 'dal-diario' ? (this.nav.place().parts[1] ?? null) : null));

  constructor() {
    effect(() => {
      const id = this.store.profile()?.id;
      untracked(() => {
        if (id) this.api.suggestions(id).then((s) => this.state.set(s)).catch(() => undefined);
      });
    });
    effect(() => {
      const x = this.state()?.list.find((s) => s.id === this.open());
      untracked(() => {
        if (x) this.nav.leaf.set(x.title);
        this.light.emit(x ? { event: x.event, node: x.node } : null);
      });
    });
  }

  protected press(x: Suggestion): void {
    this.nav.go(this.open() === x.id ? ['oggi', 'dal-diario'] : ['oggi', 'dal-diario', x.id]);
  }
}
