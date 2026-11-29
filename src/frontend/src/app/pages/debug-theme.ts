import { ChangeDetectionStrategy, Component, OnDestroy, computed, signal } from '@angular/core';
import { copyText } from '../core/clipboard';
import { refreshTheme } from '../core/theme';

/** The same fields, in the same order, as the line of `src/_font.scss`. */
interface FontToken {
  family: string;
  wght: string;
  title: string;
  titleWght: string;
  size: number;
  weight: number;
  line: number;
  spacing: number;
  titleWeight: number;
  titleLine: number;
  titleSpacing: number;
  titleCase: 'none' | 'uppercase';
}

const VARS = ['--font-ui', '--font-title', '--text-size', '--text-weight', '--text-line', '--text-spacing', '--title-weight', '--title-line', '--title-spacing', '--title-case'];
const SLIDERS: { key: 'size' | 'weight' | 'line' | 'spacing' | 'titleWeight' | 'titleLine' | 'titleSpacing'; label: string; min: number; max: number; step: number }[] = [
  { key: 'size', label: 'Text size (px)', min: 12, max: 20, step: 0.5 }, { key: 'weight', label: 'Text weight', min: 100, max: 900, step: 10 },
  { key: 'line', label: 'Text line height', min: 1.2, max: 2, step: 0.05 }, { key: 'spacing', label: 'Text spacing (em)', min: -0.04, max: 0.08, step: 0.005 },
  { key: 'titleWeight', label: 'Title weight', min: 100, max: 900, step: 10 }, { key: 'titleLine', label: 'Title line height', min: 0.95, max: 1.6, step: 0.05 },
  { key: 'titleSpacing', label: 'Title spacing (em)', min: -0.06, max: 0.2, step: 0.005 },
];
const WGHT = ['100..900', '200..900', '300..800', '300..700', '400..900', '400..800', '400..700', '100;200;300;400;500;600;700;800;900', '300;400;500;700', '400;700', '400'];

/** The weights of the fonts loaded here. */
const LOADED = new Map([['Noto Sans', '100..900'], ['Space Grotesk', '300..700']]);

/** What the widgets say, in turn. */
const TITLES = ['Stanotte Luna piena e aria fradicia', 'Saturno si ferma, e tu con lui', 'Una settimana che lavora sotto', 'Plutone è in cima al tuo cielo', 'Giornata quieta: il cielo non chiede niente', 'La pressione scende, la testa lo sa'];
const TEXTS = [
  "La Luna si tira il mare, e tu sei fatto d'acqua: sonno leggero, qualche gonfiore, pensieri che tornano. Domattina passa.",
  'Saturno torna per la terza volta sul tuo Sole: quello che hai retto finora chiede una forma stabile. Non è una punizione, è una misura.',
  'Per la medicina cinese è il tempo del Rene: freddo, riposo, cibo caldo. Nel tuo Human Design il centro sacrale è definito: la risposta viene dalla pancia.',
  'Il vento solare corre a 620 km/s e il campo della Terra si piega. Chi dorme poco lo sente prima: nervi scoperti, sogni vividi, cuore che accelera.',
  'Tra marzo e giugno Nettuno scioglie un confine: un lavoro, un legame, un modo di vederti. Più lo trattieni, più pesa; più lo guardi, più si chiarisce.',
];
const EVENTS = [['Mercurio opposto al tuo Sole', '12 nov → 3 dic · 3 passaggi'], ['Pressione −9 hPa in 24 ore', 'oggi, 14:00 – 22:00'], ['Giove trigono Marte natale', '10 nov → 6 ago 2027'], ['Luna nuova in Sagittario', 'mercoledì 9, 01:52'], ['Urano si ferma a 1°14′', 'una volta ogni 4 anni']];
const NUMBERS = [['Kp', '4,7'], ['Vento solare', '618 km/s'], ['Pressione', '1.012 hPa'], ['Luce', '9h 48m'], ['Umidità', '83%'], ['Luna', '356.410 km']];
const NOTES = ['com’è il sonno', 'quando comincia il mal di testa', 'che sogno resta al mattino', 'dove senti la tensione'];

/** Debug, development only: the app's font. Nothing changes the app until it is applied; export gives the one line to keep. */
@Component({
  selector: 'app-debug-theme',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="df">
      <header>
        <button type="button" class="d-btn" (click)="reset()">Reset</button>
        <button type="button" class="d-btn" (click)="apply()">{{ applied() ? 'Applied' : 'Apply to the whole app' }}</button>
        <button type="button" class="d-btn primary" (click)="export()">{{ copied() ? 'Copied' : 'Export' }}</button>
      </header>
      <p class="df-how">Export copies the line below. Paste it over the only line of <code>src/frontend/src/_font.scss</code>.</p>
      <pre>{{ line() }}</pre>
      <div class="df-set">
        <label>Text: Google Font (name or link)<input [value]="token().family" (change)="load('text', $any($event.target).value)" /></label>
        <label>Headers: Google Font (name or link)<input [value]="token().title" (change)="load('title', $any($event.target).value)" /></label>
        @if (error()) { <p class="df-err">{{ error() }}</p> }
        @for (s of sliders; track s.key) {
          <label class="df-sl"><span>{{ s.label }}</span><b>{{ token()[s.key] }}</b><input type="range" [min]="s.min" [max]="s.max" [step]="s.step" [value]="token()[s.key]" (input)="set(s.key, $any($event.target).valueAsNumber)" /></label>
        }
        <label class="df-ck"><input type="checkbox" [checked]="token().titleCase === 'uppercase'" (change)="set('titleCase', $any($event.target).checked ? 'uppercase' : 'none')" /> Uppercase titles</label>
      </div>
      <div class="df-wall" [style]="style()">
        <article class="df-w df-hero d-corners"><small>Oggi</small><h1>{{ pick(titles, 0) }}</h1><p>{{ pick(texts, 0) }}</p><p>{{ pick(texts, 3) }}</p></article>
        <article class="df-w"><h2 class="d-etched">{{ pick(titles, 1) }}</h2><p>{{ pick(texts, 1) }}</p></article>
        <article class="df-w df-quote"><p>«{{ pick(texts, 2) }}»</p></article>
        <article class="df-w"><h3>Nel cielo succede questo</h3><ul>@for (i of [0, 1, 2]; track i) { <li>{{ pick(events, i)[0] }}</li> }</ul></article>
        <article class="df-w df-rows">@for (i of [1, 2, 3]; track i) { <div><b>{{ pick(events, i)[0] }}</b><small>{{ pick(events, i)[1] }}</small></div> }</article>
        <article class="df-w df-nums">@for (i of [0, 1, 2, 3]; track i) { <div><small>{{ pick(numbers, i)[0] }}</small><strong>{{ pick(numbers, i)[1] }}</strong></div> }</article>
        <article class="df-w df-ui"><button type="button" class="d-btn primary">Rifai</button><button type="button" class="d-btn">Vai a questo giorno</button><span class="d-chip">{{ pick(events, 4)[0] }}</span><small>✎ {{ pick(notes, 0) }}</small></article>
        <article class="df-w df-small"><h3>{{ pick(titles, 4) }}</h3><p>{{ pick(texts, 4) }}</p><small>àèéìòù ÀÈÉ 1°14′ ℞ → ★</small></article>
      </div>
    </div>
  `,
  styles: `
    .df { padding: 18px 16px 90px; display: grid; gap: 14px; }
    header { display: flex; flex-wrap: wrap; gap: 8px; }
    .df-how { margin: 0; color: var(--muted); font-size: 13px; }
    code, pre { font-family: var(--font-mono); font-size: 12.5px; color: var(--gold); }
    pre { margin: 0; padding: 12px 14px; background: var(--bg-2); border-radius: 10px; white-space: pre-wrap; }
    .df-set { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 8px 28px; }
    .df-set label { display: grid; gap: 4px; font-size: 13px; }
    .df-set .df-sl { grid-template-columns: 130px 48px 1fr; align-items: center; }
    .df-set .df-ck { display: flex; align-items: center; gap: 8px; }
    .df-err { margin: 0; color: var(--danger); font-size: 13px; }
    .df-wall { columns: 3 320px; column-gap: 14px; margin-top: 10px; font-family: var(--font-ui); font-size: var(--text-size); font-weight: var(--text-weight); line-height: var(--text-line); letter-spacing: var(--text-spacing); }
    .df-w { break-inside: avoid; margin-bottom: 14px; padding: 18px 20px; background-color: var(--surface); border: 1px solid var(--line); border-radius: var(--r-m); }
    .df-w p { margin: 0 0 10px; }
    .df-w ul { margin: 0; padding-left: 18px; display: grid; gap: 6px; }
    h1, h2, h3 { margin: 0 0 10px; font-family: var(--font-title); font-weight: var(--title-weight); line-height: var(--title-line); letter-spacing: var(--title-spacing); text-transform: var(--title-case); }
    h1 { font-size: 30px; } h2 { font-size: 23px; } h3 { font-size: 17px; }
    .df-hero { border-radius: 0; background-color: var(--surface-raised); }
    small { color: var(--muted); font-size: 12.5px; }
    .df-quote { font-size: 19px; border-color: var(--gold); }
    .df-rows div { display: grid; padding: 8px 0; border-top: 1px solid var(--line); }
    .df-rows div:first-child { border-top: 0; }
    .df-rows b { color: var(--white); font-weight: 600; }
    .df-nums { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .df-nums div { display: grid; }
    strong { font: var(--title-weight) 22px/1.3 var(--font-ui); color: var(--white); font-variant-numeric: tabular-nums; }
    .df-ui { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .df-ui .d-btn, .df-ui .d-chip { font-family: var(--font-ui); }
    .df-small { font-size: 13px; }
  `,
})
export class DebugTheme implements OnDestroy {
  protected readonly sliders = SLIDERS;
  protected readonly titles = TITLES;
  protected readonly texts = TEXTS;
  protected readonly events = EVENTS;
  protected readonly numbers = NUMBERS;
  protected readonly notes = NOTES;
  protected readonly token = signal(current());
  protected readonly error = signal('');
  protected readonly copied = signal(false);
  protected readonly applied = signal(false);
  private readonly turn = signal(0);
  private readonly timer = window.setInterval(() => this.turn.update((t) => t + 1), 4000);

  protected readonly line = computed(() => {
    const t = this.token();
    return `$font: (family: '${t.family}', wght: '${t.wght}', title: '${t.title}', title-wght: '${t.titleWght}', size: ${t.size}px, weight: ${t.weight}, line: ${t.line}, spacing: ${t.spacing}em, title-weight: ${t.titleWeight}, title-line: ${t.titleLine}, title-spacing: ${t.titleSpacing}em, title-case: ${t.titleCase});`;
  });
  protected readonly style = computed(() => {
    const t = this.token();
    return {
      '--font-ui': `'${t.family}', system-ui, sans-serif`, '--font-title': `'${t.title}', '${t.family}', sans-serif`, '--text-size': `${t.size}px`, '--text-weight': `${t.weight}`, '--text-line': `${t.line}`, '--text-spacing': `${t.spacing}em`,
      '--title-weight': `${t.titleWeight}`, '--title-line': `${t.titleLine}`, '--title-spacing': `${t.titleSpacing}em`, '--title-case': t.titleCase,
    } as Record<string, string>;
  });

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  /** A widget's words change every few seconds. */
  protected pick<T>(list: T[], i: number): T {
    return list[(i + this.turn()) % list.length];
  }

  protected set(key: keyof FontToken, value: number | string): void {
    this.token.update((t) => ({ ...t, [key]: value }));
    this.applied.set(false);
  }

  /** Back to what the app was built with, everywhere. */
  protected reset(): void {
    for (const v of VARS) document.documentElement.style.removeProperty(v);
    refreshTheme();
    this.applied.set(false);
    this.error.set('');
    this.token.set(current());
  }

  /** Until the page is reloaded. */
  protected apply(): void {
    for (const [k, v] of Object.entries(this.style())) document.documentElement.style.setProperty(k, v);
    refreshTheme();
    this.applied.set(true);
  }

  protected export(): void {
    void copyText(this.line()).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    });
  }

  /** Loads a font with the widest range of weights it has. */
  protected async load(slot: 'text' | 'title', input: string): Promise<void> {
    const m = /family=([^&:]+)/.exec(input) ?? /specimen\/([^?/]+)/.exec(input);
    const family = decodeURIComponent((m?.[1] ?? input).replace(/\+/g, ' ')).trim();
    if (!/^[\w ]{2,60}$/.test(family)) { this.error.set('Not a font name'); return; }
    for (const wght of WGHT) {
      const href = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@${wght}&display=swap`;
      const ok = await fetch(href).then((r) => r.ok).catch(() => false);
      if (!ok) continue;
      document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href }));
      this.error.set('');
      LOADED.set(family, wght);
      this.token.update((t) => (slot === 'text' ? { ...t, family, wght } : { ...t, title: family, titleWght: wght }));
      this.applied.set(false);
      return;
    }
    this.error.set(`“${family}” does not load from Google Fonts`);
  }
}

/** The token in use, read back from the page. */
function current(): FontToken {
  const css = getComputedStyle(document.documentElement);
  const get = (v: string) => css.getPropertyValue(v).trim();
  const first = (v: string) => get(v).split(',')[0].replace(/['"]/g, '').trim();
  const num = (v: string, or: number) => { const n = parseFloat(get(v)); return Number.isFinite(n) ? n : or; };
  return {
    family: first('--font-ui'), wght: LOADED.get(first('--font-ui')) ?? '100..900', title: first('--font-title'), titleWght: LOADED.get(first('--font-title')) ?? '300..700', size: num('--text-size', 15), weight: num('--text-weight', 400), line: num('--text-line', 1.6),
    spacing: num('--text-spacing', 0), titleWeight: num('--title-weight', 650), titleLine: num('--title-line', 1.2), titleSpacing: num('--title-spacing', 0),
    titleCase: get('--title-case') === 'uppercase' ? 'uppercase' : 'none',
  };
}
