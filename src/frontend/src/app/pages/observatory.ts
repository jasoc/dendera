import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { Icon } from '../components/icon';
import { I18n, TPipe } from '../core/i18n';
import { Store } from '../core/store';
import { visualOf } from '../core/visuals';

/**
 * The observatory: every influence and every signal it emits, with its value at the chosen instant, its source, its
 * licence and the dates it covers. Facts only: what the schools make of them is in the encyclopedia.
 */
@Component({
  selector: 'app-observatory',
  imports: [TPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header>
        <p class="kicker">{{ 'observatory.kicker' | t }}</p>
        <h1>{{ 'observatory.title' | t }}</h1>
        <p class="lede">{{ 'observatory.lede' | t: { date: store.instant() } }}</p>
      </header>

      @for (i of influences(); track i.id) {
        <section class="influence">
          <div class="head">
            <app-icon [name]="icon(i)" [size]="22" />
            <div>
              <h2>{{ i.name }}@if (i.reliability === 'derived') { <span class="derived">{{ 'observatory.derived' | t }}</span> }</h2>
              <p class="desc">{{ i.description }}</p>
              <p class="meta">
                {{ i.providerName }} · {{ i.license }} ·
                @if (i.stored) { {{ 'observatory.stored' | t }} } @else { {{ 'observatory.covers' | t: { from: year(i.coverageFrom), to: year(i.coverageTo) } }} }
                · <span [class.bad]="coverage(i.id) === 'none'">{{ coverageLabel(i.id) }}</span>
              </p>
            </div>
          </div>
          <div class="signals">
            @for (s of signalsOf(i.id); track s.key) {
              <div class="signal" [style.--c]="color(s.kind)">
                <span class="dot"></span>
                <div>
                  <b>{{ s.label }}</b>
                  <span>{{ s.detail }}</span>
                </div>
                <div class="meter"><i [style.width.%]="s.intensity * 100"></i></div>
              </div>
            } @empty {
              <p class="muted">{{ 'observatory.silent' | t }}</p>
            }
          </div>
          <details>
            <summary>{{ 'observatory.kinds' | t: { n: i.kinds.length } }}</summary>
            <ul>
              @for (k of i.kinds; track k.kind) { <li><b>{{ k.name }}</b> — {{ k.description }}</li> }
            </ul>
          </details>
        </section>
      }

      <section class="influence">
        <h2>{{ 'observatory.facts' | t }}</h2>
        <p class="desc">{{ 'observatory.factsLede' | t }}</p>
        <div class="facts">
          @for (r of store.catalog()?.observatory ?? []; track r.key) {
            <details class="fact">
              <summary>{{ r.name }}</summary>
              <p>{{ r.why }}</p>
              <p class="meta">{{ r.source }}</p>
            </details>
          }
        </div>
      </section>
    </div>
  `,
  styles: `
    .page { max-width: 1000px; margin: 0 auto; padding: 36px 18px 80px; display: grid; gap: 18px; }
    header { display: grid; gap: 12px; }
    .kicker { margin: 0; font: 600 10.5px var(--font-ui); letter-spacing: .2em; text-transform: uppercase; color: var(--accent); }
    h1 { margin: 0; font: 500 clamp(32px, 4.5vw, 44px)/1.05 var(--font-title); letter-spacing: .01em; }
    .lede, .desc { margin: 0; color: var(--muted); max-width: 70ch; }
    .influence { background: var(--marble), var(--surface); border: 1px solid var(--line); border-radius: var(--r-l); padding: 14px 16px; display: grid; gap: 10px; }
    .head { display: flex; gap: 12px; align-items: flex-start; color: var(--accent); }
    .head > div { color: var(--text); display: grid; gap: 4px; }
    h2 { margin: 0; font: 500 22px var(--font-title); }
    .derived { margin-left: 8px; font: 10px var(--font-mono); text-transform: uppercase; color: var(--warn); border: 1px solid currentColor; border-radius: 4px; padding: 0 5px; }
    .meta { margin: 0; font: 12px var(--font-mono); color: var(--muted); }
    .bad { color: var(--danger); }
    .signals { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; }
    .signal { display: grid; grid-template-columns: 10px minmax(0, 1fr); gap: 4px 8px; align-items: start; border: 1px solid var(--line); border-radius: 8px; padding: 7px 9px; }
    .signal .dot { width: 9px; height: 9px; border-radius: 2px; transform: rotate(45deg); background: var(--c); margin-top: 5px; }
    .signal b { display: block; font-weight: 600; }
    .signal span { font-size: 12px; color: var(--muted); }
    .meter { grid-column: 2; height: 4px; background: var(--line-strong); border-radius: 2px; overflow: hidden; }
    .meter i { display: block; height: 100%; background: var(--c); }
    details summary { cursor: pointer; color: var(--accent); font-size: 13px; }
    ul { margin: 6px 0 0; padding-left: 18px; color: var(--muted); display: grid; gap: 4px; }
    .facts { display: grid; gap: 6px; }
    .fact p { margin: 4px 0; }
    .muted { color: var(--muted); margin: 0; }
  `,
})
export class Observatory {
  protected readonly store = inject(Store);
  private readonly i18n = inject(I18n);
  protected readonly influences = computed(() => this.store.catalog()?.influences ?? []);

  constructor() {
    // The observatory follows the shared instant: any date, now by default.
    effect(() => {
      this.store.profile();
      this.store.at();
      untracked(() => void this.store.refreshMoment());
    });
  }

  protected signalsOf(id: string) {
    return (this.store.moment()?.signals ?? []).filter((s) => s.source === id);
  }
  protected coverage(id: string) {
    return this.store.moment()?.coverage.find((c) => c.influence === id)?.status ?? 'full';
  }
  protected coverageLabel(id: string) {
    return this.store.moment()?.coverage.find((c) => c.influence === id)?.label ?? '';
  }
  protected year(d: string | null): string {
    return d ? String(new Date(d).getFullYear()) : this.i18n.t('observatory.today');
  }
  protected color(kind: string) {
    return visualOf(kind).color;
  }
  protected icon(i: { kinds: { kind: string }[] }) {
    return visualOf(i.kinds[0]?.kind ?? '').icon;
  }
}
