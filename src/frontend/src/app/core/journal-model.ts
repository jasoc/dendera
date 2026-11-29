/** The icon of each group of the journal's vocabulary (Material Symbols already loaded). */
export const GROUP_ICONS: Record<string, { icon: string }> = {
  sleep: { icon: 'nightlight' }, energy: { icon: 'wb_sunny' }, mood: { icon: 'routine' }, mind: { icon: 'hub' },
  pain: { icon: 'healing' }, gut: { icon: 'local_florist' }, breath: { icon: 'air' }, heart: { icon: 'graphic_eq' },
  skin: { icon: 'masks' }, fluids: { icon: 'water_drop' }, body: { icon: 'accessibility_new' }, cycle: { icon: 'dark_mode' },
  desire: { icon: 'flare' }, social: { icon: 'language' }, work: { icon: 'straighten' }, event: { icon: 'warning' },
  confounder: { icon: 'block' }, own: { icon: 'star' },
};

/** A day's tone (−1…+1) as a colour: bad, neutral, good; null = written but nothing said. */
export function toneColor(tone: number | null): string {
  if (tone === null) return '#7c879c';
  const bad = [240, 97, 109], mid = [167, 176, 194], good = [95, 180, 138];
  const [a, b, t] = tone < 0 ? [mid, bad, Math.min(1, -tone * 1.6)] : [mid, good, Math.min(1, tone * 1.6)];
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(',')})`;
}
