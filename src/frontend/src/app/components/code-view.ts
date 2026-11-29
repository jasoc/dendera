import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, effect, input, output, signal, viewChild } from '@angular/core';

/** Debug only: loaded at run time, so nothing of it is in the bundle. */
const BASE = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs';
let loading: Promise<any> | null = null;

function monaco(): Promise<any> {
  return (loading ??= new Promise<any>((ok, no) => {
    const w = window as any;
    // The workers come from another origin: a small local one imports them.
    w.MonacoEnvironment = {
      getWorkerUrl: () => URL.createObjectURL(new Blob([`self.MonacoEnvironment={baseUrl:'${BASE}/../'};importScripts('${BASE}/base/worker/workerMain.js');`], { type: 'text/javascript' })),
    };
    const s = document.createElement('script');
    s.src = `${BASE}/loader.js`;
    s.onload = () => { w.require.config({ paths: { vs: BASE } }); w.require(['vs/editor/editor.main'], () => ok(w.monaco), no); };
    s.onerror = () => no(new Error('monaco'));
    document.head.append(s);
  }).catch((e) => { loading = null; throw e; }));
}

/** A Monaco editor, read-only unless told; plain text when it cannot be loaded. */
@Component({
  selector: 'app-code-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #host class="cv" [hidden]="failed()"></div>@if (failed()) { @if (editable()) { <textarea spellcheck="false" [value]="value()" (input)="edited.emit($any($event.target).value)"></textarea> } @else { <pre>{{ value() }}</pre> } }`,
  styles: `
    :host { display: block; }
    .cv { height: 100%; }
    textarea { width: 100%; height: 100%; font: 12.5px/1.6 var(--font-mono); }
    pre { margin: 0; padding: 14px; height: 100%; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: 12.5px/1.6 var(--font-mono); }
  `,
})
export class CodeView implements OnDestroy {
  readonly value = input('');
  readonly language = input('json');
  readonly editable = input(false);
  readonly edited = output<string>();
  protected readonly failed = signal(false);
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly editor = signal<any>(null);
  private api: any = null;
  private gone = false;

  constructor() {
    afterNextRender(async () => {
      try {
        this.api = await monaco();
        if (this.gone) return;
        this.editor.set(this.api.editor.create(this.host().nativeElement, {
          readOnly: !this.editable(), theme: 'vs-dark', automaticLayout: true, wordWrap: 'on', minimap: { enabled: false }, fontSize: 13,
          scrollBeyondLastLine: false, stickyScroll: { enabled: true }, unicodeHighlight: { ambiguousCharacters: false },
        }));
        const ed = this.editor();
        ed.onDidChangeModelContent(() => { if (ed.getValue() !== this.value()) this.edited.emit(ed.getValue()); });
      } catch {
        this.failed.set(true);
      }
    });
    effect(() => {
      const e = this.editor();
      const [value, language] = [this.value(), this.language()];
      if (!e) return;
      const model = e.getModel();
      this.api.editor.setModelLanguage(model, language);
      if (model.getValue() !== value) model.setValue(value);
    });
  }

  ngOnDestroy(): void {
    this.gone = true;
    this.editor()?.getModel()?.dispose();
    this.editor()?.dispose();
  }
}
