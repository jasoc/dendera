import { ChangeDetectionStrategy, Component, OnDestroy, computed, signal } from '@angular/core';
import { refreshTheme } from '../core/theme';

interface Face {
  font: string;
  size: number;
  weight: number;
  spacing: number;
  word: number;
  line: number;
  upper: boolean;
  effect: 'none' | 'inciso' | 'oro' | 'contorno' | 'maiuscoletto';
  /** Variable axes ("wdth" 100). */
  axes: Record<string, number>;
  weights: number[];
  missing: string;
  axisList: { tag: string; min: number; max: number }[];
  error: string;
}
interface Pair { title: Face; text: Face }
type Slot = keyof Pair;

const NEEDED = 'àèéìòù°′';
const KEY = 'dendera.debug.theme';
const EFFECTS = ['none', 'inciso', 'oro', 'contorno', 'maiuscoletto'] as const;
const face = (font: string, size: number, weight: number): Face =>
  ({ font, size, weight, spacing: 0, word: 0, line: 1.25, upper: false, effect: 'none', axes: {}, weights: [], missing: '', axisList: [], error: '' });
const start = (): Pair => ({ title: face('Unbounded', 30, 600), text: { ...face('Space Grotesk', 15, 400), line: 1.6 } });

/**
 * Debug, development only: the theme's type. Two slots (titles, paragraphs), any Google Font loaded at run time, on a
 * real sample at phone and full width, up to four pairs side by side. Nothing changes the app unless tried on purpose.
 */
@Component({
  selector: 'app-debug-theme',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dt">
      <header>
        <h1>Laboratorio dei caratteri</h1>
        <div class="dt-row">
          @for (p of pairs(); track $index) { <button type="button" class="d-btn" [class.primary]="current() === $index" (click)="current.set($index)">Prova {{ $index + 1 }}</button> }
          @if (pairs().length < 4) { <button type="button" class="d-btn" (click)="add()">+ Aggiungi</button> }
          @if (pairs().length > 1) { <button type="button" class="d-btn" (click)="drop()">Togli</button> }
          <button type="button" class="d-btn" (click)="phone.set(!phone())">{{ phone() ? 'Larghezza piena' : 'Telefono' }}</button>
          <button type="button" class="d-btn" (click)="apply()">Prova in tutta l'app</button>
          <button type="button" class="d-btn" (click)="restore()">Ripristina l'app</button>
          <button type="button" class="d-btn" (click)="copy()">{{ copied() ? 'Copiato' : 'Esporta SCSS' }}</button>
        </div>
      </header>
      <div class="dt-slots">
        @for (slot of slots; track slot) {
          @let f = pair()[slot];
          <fieldset>
            <legend>{{ slot === 'title' ? 'Titoli' : 'Paragrafi' }}</legend>
            <label>Font (nome o link Google Fonts)<input [value]="f.font" (change)="load(slot, $any($event.target).value)" /></label>
            @if (f.error) { <p class="err">{{ f.error }}</p> }
            <p class="meta">Pesi: {{ f.weights.length ? f.weights.join(', ') : '?' }} · Glifi mancanti: {{ f.missing || 'nessuno' }}</p>
            @for (s of sliders; track s.key) {
              <label class="sl">{{ s.label }} <b>{{ f[s.key] }}</b><input type="range" [min]="s.min" [max]="s.max" [step]="s.step" [value]="f[s.key]" (input)="set(slot, s.key, +$any($event.target).value)" /></label>
            }
            @for (a of f.axisList; track a.tag) {
              <label class="sl">{{ a.tag }} <b>{{ f.axes[a.tag] ?? a.min }}</b><input type="range" [min]="a.min" [max]="a.max" step="1" [value]="f.axes[a.tag] ?? a.min" (input)="axis(slot, a.tag, +$any($event.target).value)" /></label>
            }
            <label class="ck"><input type="checkbox" [checked]="f.upper" (change)="set(slot, 'upper', $any($event.target).checked)" /> Maiuscolo</label>
            @if (slot === 'title') {
              <label>Effetto<select (change)="set(slot, 'effect', $any($event.target).value)">@for (x of effects; track x) { <option [value]="x" [selected]="x === f.effect">{{ x }}</option> }</select></label>
            }
          </fieldset>
        }
      </div>
      <div class="dt-samples" [class.phone]="phone()">
        @for (p of pairs(); track $index) {
          <article class="d-corners">
            <p class="d-kicker">Oggi · Prova {{ $index + 1 }}</p>
            <h2 [style]="css(p.title)" [attr.data-effect]="p.title.effect">Stanotte Luna piena e aria fradicia</h2>
            <p [style]="css(p.text)">La Luna si tira il mare, e tu sei fatto d'acqua: sonno leggero e qualche gonfiore. Plutone in cima al cielo, a 2°14′ dal tuo Medio Cielo, resta fino a metà febbraio.</p>
            <h3 [style]="css(p.title, 0.62)" [attr.data-effect]="p.title.effect">Perché conta</h3>
            <p [style]="css(p.text)">È già la terza volta che Saturno ripassa lì: più di così, di solito, non insiste. Sì, può pesare sulle ginocchia.</p>
            <button type="button" class="d-btn primary">Genera con l'AI</button>
          </article>
        }
      </div>
      <pre>{{ scss() }}</pre>
    </div>
  `,
  styles: `
    .dt { padding: 24px 16px 90px; display: grid; gap: 18px; }
    h1 { margin: 0 0 12px; font: 600 24px var(--font-ui); }
    .dt-row { display: flex; flex-wrap: wrap; gap: 8px; }
    .dt-slots { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; }
    fieldset { border: 1px solid var(--line-strong); border-radius: var(--r-m); display: grid; gap: 8px; padding: 14px; }
    label { display: grid; gap: 4px; font-size: 13px; }
    .sl { grid-template-columns: 120px 56px 1fr; align-items: center; }
    .ck { display: flex; align-items: center; gap: 8px; }
    .meta { margin: 0; color: var(--faint); font-size: 12px; }
    .err { margin: 0; color: var(--danger); font-size: 13px; }
    .dt-samples { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
    .dt-samples.phone { grid-template-columns: repeat(auto-fill, 390px); }
    article { padding: 22px 20px; background-color: var(--surface); }
    article h2, article h3 { margin: 8px 0; }
    article p { margin: 0 0 12px; }
    [data-effect='inciso'] { text-shadow: 0 1px 0 rgba(255, 255, 255, 0.25), 0 -1px 0 rgba(0, 0, 0, 0.9); color: var(--muted) !important; }
    [data-effect='oro'] { color: transparent !important; background: linear-gradient(#f6e3b4, var(--gold) 55%, #9c7a38); background-clip: text; -webkit-background-clip: text; }
    [data-effect='contorno'] { color: transparent !important; -webkit-text-stroke: 1px var(--white); }
    [data-effect='maiuscoletto'] { font-variant-caps: small-caps; }
    pre { white-space: pre-wrap; color: var(--muted); font: 12px var(--font-mono); }
  `,
})
export class DebugTheme implements OnDestroy {
  protected readonly slots: Slot[] = ['title', 'text'];
  protected readonly effects = EFFECTS;
  protected readonly sliders = [
    { key: 'size' as const, label: 'Misura', min: 10, max: 72, step: 1 }, { key: 'weight' as const, label: 'Peso', min: 100, max: 900, step: 50 },
    { key: 'spacing' as const, label: 'Spaziatura (em)', min: -0.08, max: 0.4, step: 0.01 }, { key: 'word' as const, label: 'Parole (em)', min: -0.2, max: 0.6, step: 0.02 },
    { key: 'line' as const, label: 'Interlinea', min: 0.9, max: 2.2, step: 0.05 },
  ];
  protected readonly pairs = signal<Pair[]>(saved());
  protected readonly current = signal(0);
  protected readonly pair = computed(() => this.pairs()[this.current()]);
  protected readonly phone = signal(false);
  protected readonly copied = signal(false);
  private readonly links: HTMLLinkElement[] = [];

  protected readonly scss = computed(() => {
    const p = this.pair();
    const rule = (f: Face) => Object.entries(this.css(f)).map(([k, v]) => `  ${k}: ${v};`).join('\n');
    return `:root {\n  --font-title: '${p.title.font}', sans-serif;\n  --font-display: '${p.title.font}', sans-serif;\n  --font-ui: '${p.text.font}', system-ui, sans-serif;\n}\n.d-title {\n${rule(p.title)}\n}\np {\n${rule(p.text)}\n}`;
  });

  constructor() {
    this.pairs().forEach((p, i) => this.slots.forEach((s) => void this.load(s, p[s].font, i)));
  }

  ngOnDestroy(): void {
    // The app keeps a font only when it was asked to try it.
    if (!document.documentElement.style.getPropertyValue('--font-ui')) this.links.forEach((l) => l.remove());
  }

  protected css(f: Face, scale = 1): Record<string, string> {
    const axes = Object.entries(f.axes).map(([k, v]) => `'${k}' ${v}`).join(', ');
    return {
      'font-family': `'${f.font}', sans-serif`, 'font-size': `${Math.round(f.size * scale)}px`, 'font-weight': String(f.weight), 'letter-spacing': `${f.spacing}em`,
      'word-spacing': `${f.word}em`, 'line-height': String(f.line), 'text-transform': f.upper ? 'uppercase' : 'none', ...(axes ? { 'font-variation-settings': axes } : {}),
    };
  }

  private patch(i: number, slot: Slot, p: Partial<Face>): void {
    this.pairs.update((list) => list.map((x, k) => (k === i ? { ...x, [slot]: { ...x[slot], ...p } } : x)));
    try { localStorage.setItem(KEY, JSON.stringify(this.pairs())); } catch { /* not kept */ }
  }
  protected set(slot: Slot, key: keyof Face, value: number | boolean | string): void {
    this.patch(this.current(), slot, { [key]: value });
  }
  protected axis(slot: Slot, tag: string, v: number): void {
    this.patch(this.current(), slot, { axes: { ...this.pair()[slot].axes, [tag]: v } });
  }
  protected add(): void {
    this.pairs.update((l) => [...l, structuredClone(this.pair())]);
    this.current.set(this.pairs().length - 1);
  }
  protected drop(): void {
    this.pairs.update((l) => l.filter((_, i) => i !== this.current()));
    this.current.set(0);
  }

  /** Loads a font by name or link: the stylesheet says its weights and axes, the file which glyphs it has. */
  protected async load(slot: Slot, input: string, i = this.current()): Promise<void> {
    const m = /family=([^&:]+)/.exec(input) ?? /specimen\/([^?/]+)/.exec(input);
    const font = decodeURIComponent((m?.[1] ?? input).replace(/\+/g, ' ')).trim();
    if (!/^[\w ]{2,60}$/.test(font)) return this.patch(i, slot, { error: 'Nome non valido' });
    const fam = font.replace(/ /g, '+');
    let css = '';
    let ok = '';
    // The widest request first; Google refuses weights a family does not have.
    for (const q of [`${fam}:wght@100..900`, `${fam}:wght@200..900`, `${fam}:wght@300..700`, `${fam}:wght@400..900`, `${fam}:wght@100;200;300;400;500;600;700;800;900`, `${fam}:wght@400;500;600;700`, `${fam}:wght@400;700`, fam]) {
      const url = `https://fonts.googleapis.com/css2?family=${q}&display=swap`;
      try {
        const r = await fetch(url);
        if (!r.ok) continue;
        css = await r.text();
        ok = url;
        break;
      } catch { /* offline */ }
    }
    if (!ok) return this.patch(i, slot, { error: `«${font}» non si carica da Google Fonts` });
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: ok });
    document.head.append(link);
    this.links.push(link);
    const weights = new Set<number>();
    for (const w of css.matchAll(/font-weight:\s*(\d+)(?:\s+(\d+))?/g)) for (let k = +w[1]; k <= +(w[2] ?? w[1]); k += 100) weights.add(k);
    const ranges = [...css.matchAll(/unicode-range:\s*([^;]+);/g)].flatMap((x) => x[1].split(',')).map((x) => x.trim().replace('U+', '').split('-').map((h) => parseInt(h, 16)));
    const missing = [...NEEDED].filter((c) => ranges.length && !ranges.some(([a, b]) => c.charCodeAt(0) >= a && c.charCodeAt(0) <= (b ?? a))).join(' ');
    const axisList = [...css.matchAll(/font-stretch:\s*([\d.]+)%\s+([\d.]+)%/g)].slice(0, 1).map((x) => ({ tag: 'wdth', min: +x[1], max: +x[2] }));
    this.patch(i, slot, { font, weights: [...weights].sort((a, b) => a - b), missing, axisList, error: '' });
  }

  protected apply(): void {
    const s = document.documentElement.style;
    s.setProperty('--font-title', `'${this.pair().title.font}', sans-serif`);
    s.setProperty('--font-display', `'${this.pair().title.font}', sans-serif`);
    s.setProperty('--font-ui', `'${this.pair().text.font}', system-ui, sans-serif`);
    refreshTheme();
  }
  protected restore(): void {
    for (const k of ['--font-title', '--font-display', '--font-ui']) document.documentElement.style.removeProperty(k);
    refreshTheme();
  }
  protected copy(): void {
    void navigator.clipboard.writeText(this.scss()).then(() => this.copied.set(true)).catch(() => undefined);
  }
}

function saved(): Pair[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Pair[] | null;
    if (list?.length) return list.slice(0, 4);
  } catch { /* none */ }
  return [start()];
}
