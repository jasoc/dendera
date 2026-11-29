import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, signal } from '@angular/core';
import { Glyph } from '../components/glyph';
import { glyphKeys, glyphUrl } from '../core/glyphs';
import { forgetPictures } from '../core/icon-paint';
import { Aspect, DEFAULT_LOOK, Look, PROFILES, Tune, look, resolve, setLook, tune, withTune } from '../core/icon-tune';
import { bodyUrl } from '../core/sky-icons';

const ASPECTS: { key: Aspect; label: string; min?: number; max: number }[] = [
  { key: 'volume', label: 'Icone: volume', max: 2 },
  { key: 'detail', label: 'Icone: dettagli meccanici', max: 2 },
  { key: 'color', label: 'Icone: colore', max: 2 },
  { key: 'size', label: 'Icone: misura', min: 0.6, max: 1.6 },
  { key: 'edge', label: 'Contorno (tutto)', max: 2.5 },
  { key: 'round', label: 'Pianeti: rotondità', max: 2 },
  { key: 'planets', label: 'Pianeti: dettagli', max: 3 },
  { key: 'planetColor', label: 'Pianeti: colore', max: 2 },
];

/** Every single value: label, least, most, step. A value of `Tune` without a line here does not compile. */
const VALUES: Record<keyof Tune, [string, number, number, number?]> = {
  angle: ['Direzione della luce (gradi)', 0, 360, 1],
  fill: ['Riempimento', 0, 1], mono: ['Tinta unica', 0, 1], saturation: ['Saturazione', 0, 2], brightness: ['Luminosità', 0.5, 1.5], contrast: ['Gradiente generale', 0, 5, 0.05],
  edge: ['Spessore', 0, 4, 0.05], edgeDark: ['Dal colore al grigio', 0, 1], edgeBright: ['Luminoso', 0, 1],
  shade: ['Ombra', 0, 1], shadeReach: ['Ombra: quanto entra', 0.1, 2.5], shadeSoft: ['Ombra: morbidezza', 0.1, 2.5], light: ['Luce', 0, 1], lightReach: ['Luce: quanto entra', 0.1, 2.5],
  hair: ['Filo di luce', 0, 1], rim: ['Controluce', 0, 1], gloss: ['Riflesso', 0, 1.5], brushed: ['Metallo spazzolato', 0, 1], shadow: ['Ombra portata', 0, 1],
  seam: ['Fuga incisa', 0, 1], seam2: ['Seconda fuga', 0, 1], notches: ['Tacche delle ghiere', 0, 36, 1], notchInk: ['Tacche: intensità', 0, 1], rivets: ['Rivetti delle ghiere', 0, 16, 1],
  joints: ['Giunti dei tubi', 0, 1], jointGap: ['Giunti: distanza', 1, 8, 0.1], slots: ['Taglio delle viti', 0, 1], wheelTeeth: ['Denti: Astrologia', 0, 5, 0.1],
  ringTeeth: ['Denti: ghiere', 0, 4, 0.1], sunTeeth: ['Denti: Sole', 0, 2, 0.05], plate: ['Medaglione', 0, 1, 1], iconSize: ['Misura', 0.6, 1.6, 0.05],
  pLight: ['Luce', 0, 1], pLightSize: ['Luce: ampiezza', 0.1, 1.2], pShade: ['Ombra', 0, 1], pShadeStart: ['Ombra: dove inizia', 0, 0.95], pShadeDark: ['Ombra: quanto nera', 0, 1],
  pLimb: ['Bordo della sfera scurito', 0, 1], pLimbStart: ['Bordo scurito: da dove', 0, 0.98], pRim: ['Controluce', 0, 1],
  pEdge: ['Contorno: spessore', 0, 4, 0.05], pEdgeDark: ['Contorno: dal colore al grigio', 0, 1], pEdgeBright: ['Contorno: luminoso', 0, 1],
  pFill: ['Riempimento', 0, 1], pDetail: ['Livello di dettaglio', 0, 3, 1], pTexture: ['Grana', 0, 1], pSaturation: ['Saturazione', 0, 2], pBrightness: ['Luminosità', 0.5, 1.5],
};
const GROUPS: { name: string; keys: (keyof Tune)[] }[] = [
  { name: 'Luce (tutto)', keys: ['angle'] },
  { name: 'Icone · colore e misura', keys: ['fill', 'mono', 'saturation', 'brightness', 'contrast', 'iconSize'] },
  { name: 'Icone · contorno', keys: ['edge', 'edgeDark', 'edgeBright'] },
  { name: 'Icone · volume', keys: ['shade', 'shadeReach', 'shadeSoft', 'light', 'lightReach', 'hair', 'rim', 'shadow'] },
  { name: 'Icone · materiale', keys: ['gloss', 'brushed', 'seam', 'seam2', 'plate'] },
  { name: 'Icone · meccanica', keys: ['notches', 'notchInk', 'rivets', 'joints', 'jointGap', 'slots', 'wheelTeeth', 'ringTeeth', 'sunTeeth'] },
  { name: 'Pianeti · volume', keys: ['pLight', 'pLightSize', 'pShade', 'pShadeStart', 'pShadeDark', 'pLimb', 'pLimbStart', 'pRim'] },
  { name: 'Pianeti · contorno', keys: ['pEdge', 'pEdgeDark', 'pEdgeBright'] },
  { name: 'Pianeti · superficie e colore', keys: ['pFill', 'pDetail', 'pTexture', 'pSaturation', 'pBrightness'] },
];

const CARDS = PROFILES.map((p, i) => ({
  ...p,
  n: i + 1,
  pictures: withTune(resolve({ ...DEFAULT_LOOK, profile: p.id }), () => [
    ...['jupiter', 'saturn', 'earth'].map((b) => bodyUrl(b)),
    ...['school:traditional-astrology', 'school:biometeorology', 'kind:dignity', 'kind:pressure'].map((k) => glyphUrl(k)),
  ]),
}));

const FAMILIES: Record<string, string> = { school: 'Scuole', influence: 'Influenze', kind: 'Segnali e fatti', overlay: 'Strati del 3D' };
const BODIES = ['sun', 'moon', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'north-node'];
const GROUNDS = ['#06080b', '#131920', '#2f477e', '#7a3a2a', '#e9e2d2'];

/**
 * Debug, development only (`app.routes.ts`): every icon on one page, with the profiles, the sliders and every single value
 * of `core/icon-tune.ts`. It only shows: leaving the page puts the default look back, and nothing is stored. Being a tool and
 * not the product, its labels are not in the i18n files.
 */
@Component({
  selector: 'app-debug-icons',
  imports: [Glyph],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dbg">
      <aside class="dbg-side">
        <div class="dbg-head">
          <button type="button" class="dbg-btn" (click)="reset()">Reset</button>
          <button type="button" class="dbg-btn dbg-export" (click)="copy()">{{ copied() ? 'Copiato negli appunti' : 'Esporta' }}</button>
        </div>
        <div class="dbg-scroll">
          <details open>
            <summary>Profili</summary>
            <div class="dbg-cards">
              @for (c of cards; track c.id) {
                <button type="button" class="dbg-card" [class.on]="look().profile === c.id" (click)="choose(c.id)">
                  <span><b>{{ c.n }} · {{ c.name }}</b> {{ c.note }}</span>
                  <span class="dbg-pics">@for (u of c.pictures; track $index) { <img [src]="u" alt="" width="30" height="30"> }</span>
                </button>
              }
            </div>
          </details>
          <details open>
            <summary>Cursori rapidi</summary>
            @for (a of aspects; track a.key) {
              <label class="dbg-row" [class.changed]="look()[a.key] !== 1">
                <span (dblclick)="aspect(a.key, 1)">{{ a.label }}</span><output>{{ look()[a.key] }}</output>
                <input type="range" [min]="a.min ?? 0" [max]="a.max" step="0.05" [value]="look()[a.key]" (input)="aspect(a.key, $any($event.target).valueAsNumber)">
              </label>
            }
          </details>
          <p class="dbg-note">Parametri singoli: vincono su profilo e cursori rapidi. Doppio clic sul nome per lasciarli.</p>
          @for (g of groups; track g.name) {
            <details>
              <summary>{{ g.name }}@if (touched(g.keys); as n) { <i>{{ n }}</i> }</summary>
              @for (k of g.keys; track k) {
                <label class="dbg-row" [class.changed]="isOver(k)">
                  <span (dblclick)="value(k, null)">{{ values[k][0] }}</span>
                  <input type="number" [min]="values[k][1]" [max]="values[k][2]" [step]="values[k][3] ?? 0.01" [value]="t()[k]" (change)="value(k, $any($event.target).valueAsNumber)">
                  <input type="range" [min]="values[k][1]" [max]="values[k][2]" [step]="values[k][3] ?? 0.01" [value]="t()[k]" (input)="value(k, $any($event.target).valueAsNumber)">
                </label>
              }
            </details>
          }
        </div>
      </aside>
      <section class="dbg-sheet" [style.background]="ground()" [class.pale]="ground() === '#e9e2d2'">
        <div class="dbg-tools">
          <label>Anteprima <input type="range" min="24" max="160" step="4" [value]="big()" (input)="big.set($any($event.target).valueAsNumber)"> {{ big() }} px</label>
          <span>Sfondo @for (c of grounds; track c) { <button type="button" class="dbg-ground" [class.on]="ground() === c" [style.background]="c" (click)="ground.set(c)" [attr.aria-label]="c"></button> }</span>
        </div>
        <h2>Pianeti e Luna</h2>
        <div class="dbg-grid" [style.--w]="cell()">
          @for (b of bodies; track b) {
            <figure><div><img [src]="body(b)" alt="" [width]="big()" [height]="big()"><img [src]="body(b)" alt="" width="28" height="28"><img [src]="body(b)" alt="" width="16" height="16"></div><figcaption>{{ b }}</figcaption></figure>
          }
        </div>
        <div class="dbg-phases">@for (p of phases; track p) { <img [src]="body('moon', p)" alt="" width="48" height="48"> }</div>
        @for (f of families; track f.name) {
          <h2>{{ f.name }}</h2>
          <div class="dbg-grid" [style.--w]="cell()">
            @for (k of f.keys; track k) {
              <figure><div><app-glyph [key]="k" [size]="big()" /><app-glyph [key]="k" [size]="28" /><app-glyph [key]="k" [size]="16" /></div><figcaption>{{ k.split(':')[1] }}</figcaption></figure>
            }
          </div>
        }
      </section>
    </div>
  `,
  styles: `
    .dbg { display: grid; grid-template-columns: 372px minmax(0, 1fr); align-items: start; }
    .dbg-side { position: sticky; top: var(--topbar-h, 67px); height: calc(100dvh - var(--topbar-h, 67px)); display: flex; flex-direction: column; gap: 8px; padding: 12px; background: var(--surface-solid); border-right: 1px solid var(--line-strong); color: var(--text); font: 12.5px var(--font-ui); box-sizing: border-box; }
    .dbg-head { display: flex; gap: 6px; flex: none; }
    .dbg-btn { height: 36px; padding: 0 16px; border-radius: 8px; border: 1px solid var(--line-strong); background: transparent; color: var(--text); font: 600 12px var(--font-ui); cursor: pointer; }
    .dbg-export { flex: 1; background: var(--accent); color: var(--accent-ink); border-color: transparent; }
    .dbg-scroll { overflow: auto; flex: 1; min-height: 0; padding-right: 6px; }
    details { border-top: 1px solid var(--line); padding: 4px 0; }
    summary { cursor: pointer; padding: 5px 0; font-weight: 700; color: var(--accent); }
    summary i { font: 600 11px var(--font-mono); color: var(--gold); margin-left: 6px; }
    .dbg-note { margin: 8px 0; color: var(--muted); }
    .dbg-cards { display: grid; gap: 4px; max-height: 296px; overflow: auto; padding-right: 4px; }
    .dbg-card { display: grid; gap: 4px; text-align: left; padding: 7px 8px; border-radius: 10px; border: 1px solid var(--line); background: transparent; color: var(--muted); font: 11.5px var(--font-ui); cursor: pointer; }
    .dbg-card b { color: var(--text); font-size: 12.5px; margin-right: 4px; }
    .dbg-card:hover { background: var(--accent-soft); }
    .dbg-card.on { border-color: var(--primary); background: var(--primary-soft); }
    .dbg-card.on b { color: var(--accent); }
    .dbg-pics { display: flex; gap: 10px; }
    .dbg-row { display: grid; grid-template-columns: minmax(0, 1fr) 68px; gap: 0 8px; align-items: center; padding: 3px 0; }
    .dbg-row > span { color: var(--muted); }
    .dbg-row output { text-align: right; font: 12px var(--font-mono); color: var(--muted); }
    .dbg-row.changed > span, .dbg-row.changed output { color: var(--gold); }
    .dbg-row input[type='range'] { grid-column: 1 / -1; width: 100%; margin: 0; accent-color: var(--accent); height: 20px; }
    .dbg-row input[type='number'] { background: var(--bg); color: var(--text); border: 1px solid var(--line-strong); border-radius: 6px; padding: 2px 5px; font: 12px var(--font-mono); width: 100%; box-sizing: border-box; }
    .dbg-sheet { padding: 16px 24px 80px; min-height: calc(100dvh - var(--topbar-h, 67px)); box-sizing: border-box; }
    .dbg-sheet.pale { color: #222; }
    .dbg-tools { display: flex; flex-wrap: wrap; gap: 10px 28px; align-items: center; font: 12.5px var(--font-ui); color: var(--muted); }
    .dbg-tools label, .dbg-tools span { display: inline-flex; align-items: center; gap: 8px; }
    .dbg-tools input { accent-color: var(--accent); width: 160px; }
    .dbg-ground { width: 26px; height: 26px; border-radius: 50%; border: 1px solid var(--line-strong); cursor: pointer; padding: 0; }
    .dbg-ground.on { outline: 2px solid var(--accent); outline-offset: 2px; }
    h2 { margin: 22px 0 10px; font: 600 15px var(--font-title); color: inherit; }
    .dbg-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--w), 1fr)); gap: 14px 12px; }
    figure { margin: 0; display: grid; gap: 6px; align-content: end; }
    figure div { display: flex; align-items: flex-end; gap: 6px; }
    figcaption { font: 11px var(--font-mono); color: var(--muted); }
    .dbg-phases { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
    @media (max-width: 820px) {
      .dbg { grid-template-columns: minmax(0, 1fr); }
      .dbg-side { top: 0; height: 52dvh; z-index: 2; border-right: 0; border-bottom: 1px solid var(--line-strong); }
      .dbg-sheet { padding: 16px; }
    }
  `,
})
export class DebugIcons implements OnDestroy {
  protected readonly cards = CARDS;
  protected readonly aspects = ASPECTS;
  protected readonly groups = GROUPS;
  protected readonly values = VALUES;
  protected readonly bodies = BODIES;
  protected readonly grounds = GROUNDS;
  protected readonly phases = [0, 30, 60, 90, 125, 150, 180, 215, 250, 270, 300, 330];
  protected readonly families = Object.entries(FAMILIES).map(([id, name]) => ({ name, keys: glyphKeys().filter((k) => k.startsWith(id + ':')) }));
  protected readonly look = look;
  protected readonly t = computed(() => tune());
  protected readonly big = signal(72);
  protected readonly ground = signal(GROUNDS[0]);
  protected readonly cell = computed(() => `${Math.round(this.big() * Math.max(1, this.t().iconSize)) + 76}px`);
  protected readonly copied = signal(false);
  private next: Look | null = null;

  constructor() {
    effect(() => {
      tune();
      forgetPictures();
    });
  }

  ngOnDestroy(): void {
    this.next = null;
    setLook(DEFAULT_LOOK);
  }

  protected body(id: string, phase = 125): string {
    return bodyUrl(id, phase);
  }

  protected isOver(k: keyof Tune): boolean {
    return look().over?.[k] !== undefined;
  }

  protected touched(keys: (keyof Tune)[]): number {
    return keys.filter((k) => this.isOver(k)).length;
  }

  protected choose(profile: string): void {
    setLook({ ...DEFAULT_LOOK, profile });
  }

  /** The chosen profile as it was made. */
  protected reset(): void {
    this.choose(look().profile);
  }

  protected aspect(key: Aspect, value: number): void {
    this.change((l) => ({ ...l, [key]: value }));
  }

  /** A single value, or nothing to go back to the profile's. */
  protected value(key: keyof Tune, value: number | null): void {
    if (value !== null && !Number.isFinite(value)) return;
    this.change((l) => {
      const over = { ...l.over };
      if (value === null) delete over[key];
      else over[key] = value;
      const { over: _, ...rest } = l;
      return Object.keys(over).length ? { ...rest, over } : rest;
    });
  }

  protected async copy(): Promise<void> {
    const text = JSON.stringify(look());
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // no clipboard on a plain http address: the old way
      const area = document.createElement('textarea');
      area.value = text;
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
  }

  /** At most one repaint per frame. */
  private change(f: (l: Look) => Look): void {
    if (!this.next) requestAnimationFrame(() => {
      const n = this.next;
      this.next = null;
      if (n) setLook(n);
    });
    this.next = f(this.next ?? look());
  }
}
