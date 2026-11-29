/** The design tokens (styles.scss) for what is painted: the timeline's canvas and the 3D. */
export type Ink = 'bg' | 'bg-2' | 'sky-day' | 'surface-solid' | 'surface-raised' | 'text' | 'muted' | 'faint' | 'accent' | 'primary' | 'gold' | 'white' | 'danger' | 'ok' | 'warn';

const cache = new Map<string, string>();

/** A token's colour, as #rrggbb. */
export function ink(name: Ink): string {
  let c = cache.get(name);
  if (!c) {
    c = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim() || '#ffffff';
    if (/^#[0-9a-f]{3}$/i.test(c)) c = '#' + [...c.slice(1)].map((x) => x + x).join('');
    cache.set(name, c);
  }
  return c;
}

/** A token's colour with an opacity. */
export function inkA(name: Ink, alpha: number): string {
  const n = parseInt(ink(name).slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** A canvas font in the app's type. */
export function fontOf(kind: 'ui' | 'mono', size: number, weight = 500): string {
  const key = `font-${kind}`;
  let f = cache.get(key);
  if (!f) {
    f = getComputedStyle(document.documentElement).getPropertyValue(`--${key}`).trim() || 'sans-serif';
    cache.set(key, f);
  }
  return `${weight} ${size}px ${f}`;
}

/** The tokens changed (theme lab): read them again. */
export function refreshTheme(): void {
  cache.clear();
}
