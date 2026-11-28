/**
 * The visual catalogue: how every signal kind and every fact is drawn. Each kind declares its timeline lane, its
 * colour, its icon (Material Symbols) and its 3D primitive. A kind emitted by an influence without an entry here is a
 * bug: tests/Dendera.Core.Tests/FrontendContractTests.cs checks this file against the registered influences.
 */
export type Lane = 'ephemeris' | 'curve' | 'event' | 'state';
export type Sky3d =
  | 'planet'
  | 'moon-phase'
  | 'sun'
  | 'retrograde-mark'
  | 'aspect-line'
  | 'transit-beam'
  | 'star'
  | 'sign-band'
  | 'gate'
  | 'aurora'
  | 'mist'
  | 'horizon'
  | 'clock'
  | 'none';

export interface Visual {
  lane: Lane;
  color: string;
  icon: string;
  sky: Sky3d;
}

const SKY = '#d4b066';
const MOON = '#e9e2d2';
const WEATHER = '#6688d8';
const SPACE = '#d99a4e';
const AIR = '#9cc47a';
const CAL = '#c9a86a';
const HD = '#8f86d6';
const LIFE = '#e0b878';

export const KIND_VISUALS: Record<string, Visual> = {
  placement: { lane: 'ephemeris', color: SKY, icon: 'orbit', sky: 'planet' },
  retrograde: { lane: 'event', color: '#d0643f', icon: 'undo', sky: 'retrograde-mark' },
  station: { lane: 'event', color: '#d0643f', icon: 'pause_circle', sky: 'retrograde-mark' },
  'slow-motion': { lane: 'state', color: '#8f86d6', icon: 'slow_motion_video', sky: 'retrograde-mark' },
  decan: { lane: 'state', color: CAL, icon: 'filter_3', sky: 'sign-band' },
  'fixed-star': { lane: 'event', color: '#f1ebdf', icon: 'star', sky: 'star' },
  'planetary-hour': { lane: 'state', color: CAL, icon: 'schedule', sky: 'clock' },
  'lunar-mansion': { lane: 'state', color: MOON, icon: 'nightlight', sky: 'moon-phase' },
  nakshatra: { lane: 'state', color: MOON, icon: 'nightlight', sky: 'moon-phase' },
  septennial: { lane: 'state', color: LIFE, icon: 'hourglass', sky: 'none' },
  profection: { lane: 'state', color: LIFE, icon: 'hourglass', sky: 'none' },
  dasha: { lane: 'state', color: LIFE, icon: 'hourglass', sky: 'none' },
  ganzhi: { lane: 'state', color: CAL, icon: 'calendar_month', sky: 'none' },
  dignity: { lane: 'state', color: SKY, icon: 'workspace_premium', sky: 'planet' },
  'solar-hour': { lane: 'state', color: CAL, icon: 'schedule', sky: 'clock' },
  'sidereal-placement': { lane: 'state', color: SKY, icon: 'orbit', sky: 'planet' },
  'solar-wind': { lane: 'curve', color: SPACE, icon: 'air', sky: 'aurora' },
  'imf-bz': { lane: 'curve', color: SPACE, icon: 'explore', sky: 'aurora' },
  'xray-flare': { lane: 'curve', color: SPACE, icon: 'flare', sky: 'sun' },
  'air-quality': { lane: 'curve', color: AIR, icon: 'masks', sky: 'mist' },
  pollen: { lane: 'curve', color: AIR, icon: 'local_florist', sky: 'mist' },
  uv: { lane: 'curve', color: SPACE, icon: 'wb_sunny', sky: 'sun' },
  'decumbiture-moon': { lane: 'event', color: MOON, icon: 'healing', sky: 'moon-phase' },
  'illness-day': { lane: 'event', color: '#d0643f', icon: 'healing', sky: 'none' },
  'retrograde-count': { lane: 'curve', color: '#d0643f', icon: 'undo', sky: 'retrograde-mark' },
  'sky-aspect': { lane: 'event', color: SKY, icon: 'hub', sky: 'aspect-line' },
  'transit-aspect': { lane: 'event', color: CAL, icon: 'my_location', sky: 'transit-beam' },
  'lunar-phase': { lane: 'curve', color: MOON, icon: 'dark_mode', sky: 'moon-phase' },
  'lunar-distance': { lane: 'curve', color: MOON, icon: 'straighten', sky: 'moon-phase' },
  photoperiod: { lane: 'curve', color: '#e3c27a', icon: 'wb_twilight', sky: 'sun' },
  'photoperiod-change': { lane: 'state', color: '#e3c27a', icon: 'wb_twilight', sky: 'sun' },
  eclipse: { lane: 'event', color: '#e3c27a', icon: 'brightness_5', sky: 'sun' },
  geomagnetic: { lane: 'curve', color: SPACE, icon: 'satellite_alt', sky: 'aurora' },
  pressure: { lane: 'curve', color: WEATHER, icon: 'compress', sky: 'mist' },
  'pressure-change': { lane: 'curve', color: WEATHER, icon: 'compress', sky: 'mist' },
  'temperature-swing': { lane: 'curve', color: WEATHER, icon: 'thermostat', sky: 'mist' },
  humidity: { lane: 'curve', color: WEATHER, icon: 'water_drop', sky: 'mist' },
  muggy: { lane: 'state', color: WEATHER, icon: 'water_drop', sky: 'mist' },
  'day-phase': { lane: 'state', color: '#e3c27a', icon: 'routine', sky: 'horizon' },
  dryness: { lane: 'state', color: WEATHER, icon: 'water_drop', sky: 'mist' },
  wind: { lane: 'curve', color: WEATHER, icon: 'air', sky: 'mist' },
  temperature: { lane: 'curve', color: WEATHER, icon: 'thermostat', sky: 'mist' },
  schumann: { lane: 'curve', color: '#56b3a8', icon: 'graphic_eq', sky: 'aurora' },
  'solar-term': { lane: 'state', color: CAL, icon: 'eco', sky: 'sign-band' },
  'organ-clock': { lane: 'state', color: CAL, icon: 'schedule', sky: 'clock' },
  'hd-gate': { lane: 'event', color: HD, icon: 'hexagon', sky: 'gate' },
};

/** Facts produced by clusters have no signal kind of their own. */
export const FACT_VISUALS: Record<string, Visual> = {
  cluster: { lane: 'event', color: '#d0643f', icon: 'pause_circle', sky: 'retrograde-mark' },
};

export function visualOf(kind: string): Visual {
  return KIND_VISUALS[kind] ?? FACT_VISUALS[kind] ?? { lane: 'state', color: '#8ea6bd', icon: 'sensors', sky: 'none' };
}

/** The pigments of the design system (styles.scss): carnelian, malachite, lapis, gold. */
export const VALENCE_COLORS: Record<string, string> = {
  tension: '#d0643f',
  support: '#5aa883',
  fluid: '#6688d8',
  mixed: '#d4b066',
  neutral: '#a49c8b',
};

export const SCHOOL_COLORS: Record<string, string> = {
  'traditional-astrology': '#d4b066',
  biometeorology: '#56b3a8',
  chronobiology: '#9cc47a',
  'human-design': '#8f86d6',
  tcm: '#c8553d',
  'tantric-yoga': '#d98fb0',
};

export function schoolColor(id: string | null): string {
  return (id && SCHOOL_COLORS[id]) || '#a49c8b';
}

export const PLANET_COLORS: Record<string, string> = {
  sun: '#e3c27a',
  moon: '#dfe8ff',
  mercury: '#9fe0c8',
  venus: '#ff9ccf',
  mars: '#ff6a4d',
  jupiter: '#f6a85c',
  saturn: '#d8c79a',
  uranus: '#6ee7ff',
  neptune: '#7d96ff',
  pluto: '#c48bff',
  'north-node': '#9aa7c0',
};

export const GLYPHS: Record<string, string> = {
  sun: '☉', moon: '☽', mercury: '☿', venus: '♀', mars: '♂', jupiter: '♃', saturn: '♄', uranus: '♅', neptune: '♆',
  pluto: '♇', 'north-node': '☊', asc: 'AC', mc: 'MC',
  aries: '♈', taurus: '♉', gemini: '♊', cancer: '♋', leo: '♌', virgo: '♍', libra: '♎', scorpio: '♏',
  sagittarius: '♐', capricorn: '♑', aquarius: '♒', pisces: '♓',
};

export const SIGNS = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'];

/** Text variation selector: zodiac and planet glyphs as text, not emoji. */
export const glyph = (id: string) => (GLYPHS[id] ?? id) + '︎';
