import { ChangeDetectionStrategy, Component, OnDestroy, computed, signal } from '@angular/core';
import { CodeView } from '../components/code-view';
import { Glyph } from '../components/glyph';
import { copyText } from '../core/clipboard';
import { glyphKeys } from '../core/glyphs';
import { tune } from '../core/icon-tune';
import { wear, worn } from '../core/lab-style';
import { bodyUrl } from '../core/sky-icons';

/** The looks kept for reference (`src/themes/icons/`), from the plainest to the richest. */
const LOOKS = [{'id': 'sagoma', 'name': 'Sagoma'}, {'id': 'linea', 'name': 'Linea'}, {'id': 'flat', 'name': 'Flat'}, {'id': 'bordato', 'name': 'Flat bordato'}, {'id': 'velo', 'name': 'Velo'}, {'id': 'misurato', 'name': 'Misurato'}, {'id': 'argilla', 'name': 'Argilla'}, {'id': 'smalto', 'name': 'Smalto'}, {'id': 'illustrato', 'name': 'Illustrato'}, {'id': 'metallo', 'name': 'Metallo'}, {'id': 'meccanico', 'name': 'Meccanico'}, {'id': 'astrolabio', 'name': 'Astrolabio'}];
const FAMILIES: Record<string, string> = { school: 'Schools', influence: 'Influences', kind: 'Signals and facts', overlay: '3D layers' };
const BODIES = ['sun', 'moon', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'north-node'];

/** Debug, development only: the look of the icons as free CSS, with every icon beside it. Export gives the file to keep. */
@Component({
  selector: 'app-debug-icons',
  imports: [Glyph, CodeView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="di">
      <header>
        <select aria-label="Reference looks" (change)="choose($any($event.target).value)"><option value="">Start from…</option>@for (l of looks; track l.id) { <option [value]="l.id">{{ l.name }}</option> }</select>
        <span></span>
        <button type="button" class="d-btn" (click)="reset()">Reset</button>
        <button type="button" class="d-btn" (click)="kept.set(true)">{{ kept() ? 'Applied' : 'Apply to the whole app' }}</button>
        <button type="button" class="d-btn primary" (click)="export()">{{ copied() ? 'Copied' : 'Export' }}</button>
      </header>
      <p>Export copies the CSS. Paste it over the whole of <code>src/frontend/src/icons.css</code>.</p>
      <div class="di-body">
        <app-code-view language="css" [editable]="true" [value]="css()" (edited)="edit($event)" />
        <section>
          <label>Size <input type="range" min="24" max="140" step="4" [value]="big()" (input)="big.set($any($event.target).valueAsNumber)" /></label>
          <h2>Planets</h2>
          <div class="di-grid" [style.--w]="cell()">
            @for (b of bodies; track b) { <figure><div><img [src]="body(b)" alt="" [width]="big()" [height]="big()" /><img [src]="body(b)" alt="" width="22" height="22" /></div><figcaption>{{ b }}</figcaption></figure> }
          </div>
          @for (f of families; track f.name) {
            <h2>{{ f.name }}</h2>
            <div class="di-grid" [style.--w]="cell()">
              @for (k of f.keys; track k) { <figure><div><app-glyph [key]="k" [size]="big()" /><app-glyph [key]="k" [size]="20" /></div><figcaption>{{ k.split(':')[1] }}</figcaption></figure> }
            </div>
          }
        </section>
      </div>
    </div>
  `,
  styles: `
    .di { padding: 16px; display: grid; gap: 12px; }
    header { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    header span { flex: 1; }
    p { margin: 0; color: var(--muted); font-size: 13px; }
    code { color: var(--gold); font-family: var(--font-mono); }
    .di-body { display: grid; grid-template-columns: minmax(300px, 2fr) 3fr; gap: 16px; height: calc(100dvh - 250px); min-height: 480px; }
    app-code-view { min-width: 0; }
    section { overflow: auto; min-width: 0; }
    label { display: flex; gap: 10px; align-items: center; }
    h2 { margin: 18px 0 10px; font-size: 15px; }
    .di-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--w), 1fr)); gap: 14px 10px; }
    figure { margin: 0; display: grid; gap: 4px; align-content: end; }
    figure div { display: flex; align-items: flex-end; gap: 6px; }
    figcaption { font: 11px var(--font-mono); color: var(--muted); }
    @media (max-width: 820px) { .di-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: 44dvh auto; height: auto; } section { overflow: visible; } }
  `,
})
export class DebugIcons implements OnDestroy {
  protected readonly looks = LOOKS;
  protected readonly bodies = BODIES;
  protected readonly families = Object.entries(FAMILIES).map(([id, name]) => ({ name, keys: glyphKeys().filter((k) => k.startsWith(id + ':')) }));
  protected readonly big = signal(64);
  protected readonly cell = computed(() => `${Math.round(this.big() * Math.max(1, tune().iconSize)) + 44}px`);
  protected readonly css = signal(worn('icons') ?? '');
  /** Applied: the look stays after leaving the page, until a reload. */
  protected readonly kept = signal(worn('icons') !== null);
  protected readonly copied = signal(false);
  private timer = 0;

  constructor() {
    if (!this.css()) this.css.set(now());
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
    if (!this.kept()) wear(document, 'icons', null);
  }

  protected body(id: string): string {
    return bodyUrl(id, 125);
  }

  protected async choose(id: string): Promise<void> {
    if (!id) return;
    const css = await fetch(`themes/icons/${id}.css`).then((r) => (r.ok ? r.text() : '')).catch(() => '');
    if (css) this.edit(css);
  }

  protected edit(css: string): void {
    this.css.set(css);
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => wear(document, 'icons', css), 300);
  }

  /** Back to the look the app was built with, everywhere. */
  protected reset(): void {
    clearTimeout(this.timer);
    wear(document, 'icons', null);
    this.kept.set(false);
    this.css.set(now());
  }

  protected export(): void {
    void copyText(this.css()).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    });
  }
}

/** The look in use, whole. */
function now(): string {
  const rows = Object.entries(tune()).map(([k, v]) => `  --icon-${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}: ${v};`);
  return `/* Icons and planets: every value of their look; read by core/icon-tune.ts. */\n:root {\n${rows.join('\n')}\n}\n`;
}
