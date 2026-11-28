import { Injectable, Pipe, PipeTransform, inject, signal } from '@angular/core';

export type Args = Record<string, string | number | Date | null | undefined>;

/** Locales the app ships. Only Italian exists for now; adding one means adding public/i18n/<lang>.json. */
export const LOCALES = ['it'] as const;
export type Locale = (typeof LOCALES)[number];

const STORAGE_KEY = 'dendera.lang';

/**
 * Runtime i18n: JSON bundles in public/i18n/<lang>.json (nested, read with dotted keys), switchable without a
 * reload. Messages use the same ICU subset as the backend (Dendera.Core/I18n/Localizer.cs): {name},
 * {n, number, 0.0}, {n, plural, =0 {…} one {…} other {# …}}, {v, select, a {…} other {…}}, {t, date, short|long}.
 * A missing key renders as ⟦key⟧ so it shows up. Texts that come from the backend (rules, schools, events) arrive
 * already localized for the requested language.
 */
@Injectable({ providedIn: 'root' })
export class I18n {
  readonly locale = signal<Locale>('it');
  private readonly messages = signal<Record<string, string>>({});
  /** Bumped when a bundle loads, so pure pipes re-render. */
  readonly version = signal(0);

  async init(): Promise<void> {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch {
      /* private mode */
    }
    const wanted = (LOCALES as readonly string[]).includes(saved ?? '') ? (saved as Locale) : 'it';
    await this.use(wanted);
  }

  async use(locale: Locale): Promise<void> {
    const res = await fetch(`i18n/${locale}.json`, { cache: 'no-cache' });
    const json = await res.json();
    this.messages.set(flatten(json));
    this.locale.set(locale);
    document.documentElement.lang = locale;
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      /* ignore */
    }
    this.version.update((v) => v + 1);
  }

  has(key: string): boolean {
    return key in this.messages();
  }

  t(key: string, args: Args = {}): string {
    const m = this.messages()[key];
    return m === undefined ? `⟦${key}⟧` : format(m, args, this.intlLocale());
  }

  intlLocale(): string {
    return this.locale() === 'it' ? 'it-IT' : this.locale();
  }

  date(d: Date | string | number, style: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }): string {
    return new Intl.DateTimeFormat(this.intlLocale(), style).format(new Date(d));
  }

  number(n: number, digits = 2): string {
    return new Intl.NumberFormat(this.intlLocale(), { maximumFractionDigits: digits }).format(n);
  }
}

/** {{ 'key' | t }} or {{ 'key' | t: { n: 3 } }}. Impure so a language switch re-renders. */
@Pipe({ name: 't', pure: false })
export class TPipe implements PipeTransform {
  private readonly i18n = inject(I18n);
  transform(key: string, args?: Args): string {
    this.i18n.version();
    return this.i18n.t(key, args);
  }
}

function flatten(obj: unknown, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  } else if (Array.isArray(obj)) {
    obj.forEach((v, i) => flatten(v, `${prefix}.${i}`, out));
  } else if (obj !== undefined && obj !== null) {
    out[prefix] = String(obj);
  }
  return out;
}

export function format(s: string, args: Args, locale: string, hash?: number): string {
  let out = '';
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "'" && (s[i + 1] === '{' || s[i + 1] === '}' || s[i + 1] === "'")) {
      out += s[i + 1];
      i += 2;
      if (s[i - 1] !== "'" && s[i] === "'") i++;
      continue;
    }
    if (c === '#' && hash !== undefined) {
      out += new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(hash);
      i++;
      continue;
    }
    if (c !== '{') {
      out += c;
      i++;
      continue;
    }
    // {name, type, style-or-options}
    const end = matching(s, i);
    const body = s.slice(i + 1, end);
    i = end + 1;
    const first = body.indexOf(',');
    const name = (first < 0 ? body : body.slice(0, first)).trim();
    const value = args[name];
    if (first < 0) {
      out += plain(value, locale);
      continue;
    }
    const rest = body.slice(first + 1);
    const second = rest.indexOf(',');
    const type = (second < 0 ? rest : rest.slice(0, second)).trim();
    const style = second < 0 ? '' : rest.slice(second + 1).trim();
    if (type === 'number') {
      const n = Number(value);
      const digits = style.includes('.') ? style.split('.')[1].length : 2;
      out += Number.isFinite(n)
        ? new Intl.NumberFormat(locale, { minimumFractionDigits: style.includes('.') ? digits : 0, maximumFractionDigits: digits }).format(n)
        : plain(value, locale);
    } else if (type === 'date') {
      const d = value instanceof Date ? value : new Date(String(value));
      out += new Intl.DateTimeFormat(locale, style === 'long' ? { dateStyle: 'long' } : { day: 'numeric', month: 'short' }).format(d);
    } else if (type === 'plural' || type === 'select') {
      const opts = options(style);
      const n = Number(value);
      let chosen: string | undefined;
      if (type === 'plural' && Number.isFinite(n)) chosen = opts[`=${n}`] ?? opts[n === 1 ? 'one' : 'other'] ?? opts['other'];
      else chosen = opts[String(value)] ?? opts['other'];
      if (chosen !== undefined) out += format(chosen, args, locale, type === 'plural' ? n : hash);
    } else {
      out += plain(value, locale);
    }
  }
  return out;
}

function matching(s: string, open: number): number {
  let depth = 0;
  for (let j = open; j < s.length; j++) {
    if (s[j] === "'" && (s[j + 1] === '{' || s[j + 1] === '}')) {
      j++;
      continue;
    }
    if (s[j] === '{') depth++;
    else if (s[j] === '}') {
      depth--;
      if (depth === 0) return j;
    }
  }
  return s.length - 1;
}

function options(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < s.length) {
    while (i < s.length && /\s/.test(s[i])) i++;
    const start = i;
    while (i < s.length && s[i] !== '{' && !/\s/.test(s[i])) i++;
    const key = s.slice(start, i);
    while (i < s.length && s[i] !== '{') i++;
    if (i >= s.length) break;
    const end = matching(s, i);
    out[key] = s.slice(i + 1, end);
    i = end + 1;
  }
  return out;
}

function plain(v: unknown, locale: string): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(v);
  if (v instanceof Date) return new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(v);
  return String(v);
}
