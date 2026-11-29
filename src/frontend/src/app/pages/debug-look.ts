import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, signal, viewChild } from '@angular/core';
import { CodeView } from '../components/code-view';
import { copyText } from '../core/clipboard';
import { wear, worn } from '../core/lab-style';

const THEMES = [{ id: 'dendera', name: 'Dendera' }, { id: 'night', name: 'Night' }, { id: 'flat-gold', name: 'Flat gold' }];
/** Debug, development only: the theme as free CSS, on the real app in a frame. Export gives the file to keep. */
@Component({
  selector: 'app-debug-look',
  imports: [CodeView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dl">
      <header>
        @for (t of themes; track t.id) { <button type="button" class="d-btn" (click)="choose(t.id)">{{ t.name }}</button> }
        <span></span>
        <button type="button" class="d-btn" (click)="reset()">Reset</button>
        <button type="button" class="d-btn" (click)="apply()">{{ applied() ? 'Applied' : 'Apply to the whole app' }}</button>
        <button type="button" class="d-btn primary" (click)="export()">{{ copied() ? 'Copied' : 'Export' }}</button>
      </header>
      <p>Export copies the CSS. Paste it over the whole of <code>src/frontend/src/theme.css</code>.</p>
      <div class="dl-body">
        <app-code-view language="css" [editable]="true" [value]="css()" (edited)="edit($event)" />
        <iframe #frame src="/oggi" title="Preview" (load)="framed()"></iframe>
      </div>
    </div>
  `,
  styles: `
    .dl { padding: 16px; display: grid; gap: 12px; }
    header { display: flex; flex-wrap: wrap; gap: 8px; }
    header span { flex: 1; }
    p { margin: 0; color: var(--muted); font-size: 13px; }
    code { color: var(--gold); font-family: var(--font-mono); }
    .dl-body { display: grid; grid-template-columns: minmax(320px, 2fr) 3fr; gap: 12px; height: calc(100dvh - 250px); min-height: 480px; }
    app-code-view { min-width: 0; }
    iframe { width: 100%; height: 100%; border: 1px solid var(--line-strong); border-radius: 12px; background: var(--bg); }
    @media (max-width: 820px) { .dl-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: 46dvh 70dvh; height: auto; } }
  `,
})
export class DebugLook implements OnDestroy {
  protected readonly themes = THEMES;
  protected readonly css = signal('');
  protected readonly applied = signal(worn('theme') !== null);
  protected readonly copied = signal(false);
  private readonly frame = viewChild.required<ElementRef<HTMLIFrameElement>>('frame');
  private timer = 0;

  constructor() {
    const tried = worn('theme');
    if (tried) this.css.set(tried);
    else void this.choose('dendera');
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }

  protected async choose(id: string): Promise<void> {
    const css = await fetch(`themes/${id}.css`).then((r) => (r.ok ? r.text() : '')).catch(() => '');
    if (css) this.edit(css);
  }

  protected edit(css: string): void {
    this.css.set(css);
    this.applied.set(false);
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.framed(), 400);
  }

  protected framed(): void {
    const doc = this.frame().nativeElement.contentDocument;
    if (doc?.head && this.css()) wear(doc, 'theme', this.css());
  }

  /** Back to the theme the app was built with, everywhere. */
  protected reset(): void {
    wear(document, 'theme', null);
    const doc = this.frame().nativeElement.contentDocument;
    if (doc?.head) wear(doc, 'theme', null);
    this.applied.set(false);
  }

  /** Until the page is reloaded. */
  protected apply(): void {
    wear(document, 'theme', this.css());
    this.applied.set(true);
  }

  protected export(): void {
    void copyText(this.css()).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    });
  }
}
