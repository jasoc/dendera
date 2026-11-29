/**
 * The visual catalogue: how every signal kind and every fact is drawn. Each kind declares its timeline lane, its
 * colour and its 3D primitive; its icon is the `kind:` glyph of `glyphs.ts`. A kind emitted by an influence without an entry here is a
 * bug: tests/Dendera.Core.Tests/FrontendContractTests.cs checks this file against the registered influences.
 */
import type { SkyOverlay } from '../components/sky/layer';

export type Lane = 'ephemeris' | 'curve' | 'event' | 'state';
/** The layer of the 3D that shows it (`components/sky/layer.ts`); bodies = the Sun, Moon and planets, always there. */
export type Sky3d = SkyOverlay | 'bodies' | 'none';

export interface Visual {
  lane: Lane;
  color: string;
  sky: Sky3d;
  /** Where the observatory shows it, and with which drawing (`core/instruments.ts`). */
  section: ObservatorySection;
  instrument: string;
}

export type ObservatorySection = 'moti' | 'luna' | 'luce' | 'campo' | 'aria' | 'risonanza' | 'calendari' | 'vita';
export const SECTIONS: ObservatorySection[] = ['moti', 'luna', 'luce', 'campo', 'aria', 'risonanza', 'calendari', 'vita'];

const SKY = '#d4b066';
const MOON = '#e9e2d2';
const WEATHER = '#6688d8';
const SPACE = '#d99a4e';
const AIR = '#9cc47a';
const CAL = '#c9a86a';
const HD = '#8f86d6';
const LIFE = '#e0b878';

export const KIND_VISUALS: Record<string, Visual> = {
  placement: { lane: 'ephemeris', color: SKY, sky: 'bodies', section: 'moti', instrument: 'wheel' },
  retrograde: { lane: 'event', color: '#d0643f', sky: 'trails', section: 'moti', instrument: 'speeds' },
  station: { lane: 'event', color: '#d0643f', sky: 'atmosphere', section: 'moti', instrument: 'speeds' },
  'slow-motion': { lane: 'state', color: '#8f86d6', sky: 'trails', section: 'moti', instrument: 'speeds' },
  decan: { lane: 'state', color: CAL, sky: 'ecliptic', section: 'moti', instrument: 'decans' },
  'fixed-star': { lane: 'event', color: '#f1ebdf', sky: 'stars', section: 'moti', instrument: 'stars' },
  'planetary-hour': { lane: 'state', color: CAL, sky: 'atmosphere', section: 'calendari', instrument: 'clock' },
  'lunar-mansion': { lane: 'state', color: MOON, sky: 'bodies', section: 'luna', instrument: 'mansions' },
  nakshatra: { lane: 'state', color: MOON, sky: 'bodies', section: 'luna', instrument: 'mansions' },
  'jing-cycle': { lane: 'state', color: LIFE, sky: 'none', section: 'vita', instrument: 'life' },
  septennial: { lane: 'state', color: LIFE, sky: 'none', section: 'vita', instrument: 'life' },
  profection: { lane: 'state', color: LIFE, sky: 'none', section: 'vita', instrument: 'houses' },
  dasha: { lane: 'state', color: LIFE, sky: 'none', section: 'vita', instrument: 'life' },
  ganzhi: { lane: 'state', color: CAL, sky: 'none', section: 'calendari', instrument: 'pillars' },
  dignity: { lane: 'state', color: SKY, sky: 'bodies', section: 'moti', instrument: 'wheel' },
  'solar-hour': { lane: 'state', color: CAL, sky: 'clock', section: 'luce', instrument: 'clock' },
  'sidereal-placement': { lane: 'state', color: SKY, sky: 'bodies', section: 'moti', instrument: 'wheel' },
  'solar-wind': { lane: 'curve', color: SPACE, sky: 'magnetic', section: 'campo', instrument: 'stream' },
  'imf-bz': { lane: 'curve', color: SPACE, sky: 'magnetic', section: 'campo', instrument: 'needle' },
  'xray-flare': { lane: 'curve', color: SPACE, sky: 'atmosphere', section: 'campo', instrument: 'flare' },
  'air-quality': { lane: 'curve', color: AIR, sky: 'weather', section: 'aria', instrument: 'air' },
  pollen: { lane: 'curve', color: AIR, sky: 'weather', section: 'aria', instrument: 'air' },
  uv: { lane: 'curve', color: SPACE, sky: 'light', section: 'luce', instrument: 'uv' },
  'decumbiture-moon': { lane: 'event', color: MOON, sky: 'bodies', section: 'luna', instrument: 'moon' },
  'illness-day': { lane: 'event', color: '#d0643f', sky: 'none', section: 'vita', instrument: 'life' },
  'retrograde-count': { lane: 'curve', color: '#d0643f', sky: 'trails', section: 'moti', instrument: 'count' },
  'sky-aspect': { lane: 'event', color: SKY, sky: 'aspects', section: 'moti', instrument: 'aspects' },
  'transit-aspect': { lane: 'event', color: CAL, sky: 'influences', section: 'moti', instrument: 'transits' },
  'lunar-phase': { lane: 'curve', color: MOON, sky: 'bodies', section: 'luna', instrument: 'moon' },
  'lunar-distance': { lane: 'curve', color: MOON, sky: 'bodies', section: 'luna', instrument: 'distance' },
  photoperiod: { lane: 'curve', color: '#e3c27a', sky: 'light', section: 'luce', instrument: 'arc' },
  'photoperiod-change': { lane: 'state', color: '#e3c27a', sky: 'light', section: 'luce', instrument: 'arc' },
  eclipse: { lane: 'event', color: '#e3c27a', sky: 'light', section: 'luce', instrument: 'eclipse' },
  geomagnetic: { lane: 'curve', color: SPACE, sky: 'magnetic', section: 'campo', instrument: 'kp' },
  pressure: { lane: 'curve', color: WEATHER, sky: 'weather', section: 'aria', instrument: 'barometer' },
  'pressure-change': { lane: 'curve', color: WEATHER, sky: 'weather', section: 'aria', instrument: 'barometer' },
  'temperature-swing': { lane: 'curve', color: WEATHER, sky: 'weather', section: 'aria', instrument: 'thermometer' },
  humidity: { lane: 'curve', color: WEATHER, sky: 'weather', section: 'aria', instrument: 'drop' },
  muggy: { lane: 'state', color: WEATHER, sky: 'weather', section: 'aria', instrument: 'drop' },
  'day-phase': { lane: 'state', color: '#e3c27a', sky: 'light', section: 'luce', instrument: 'arc' },
  dryness: { lane: 'state', color: WEATHER, sky: 'weather', section: 'aria', instrument: 'drop' },
  wind: { lane: 'curve', color: WEATHER, sky: 'weather', section: 'aria', instrument: 'vane' },
  temperature: { lane: 'curve', color: WEATHER, sky: 'weather', section: 'aria', instrument: 'thermometer' },
  schumann: { lane: 'curve', color: '#56b3a8', sky: 'resonance', section: 'risonanza', instrument: 'resonance' },
  'solar-term': { lane: 'state', color: CAL, sky: 'ecliptic', section: 'calendari', instrument: 'terms' },
  'organ-clock': { lane: 'state', color: CAL, sky: 'clock', section: 'calendari', instrument: 'clock' },
  'hd-gate': { lane: 'event', color: HD, sky: 'hd', section: 'calendari', instrument: 'gates' },
};

/** Facts produced by clusters have no signal kind of their own. */
export const FACT_VISUALS: Record<string, Visual> = {
  cluster: { lane: 'event', color: '#d0643f', sky: 'bodies', section: 'moti', instrument: 'speeds' },
};

export function visualOf(kind: string): Visual {
  return KIND_VISUALS[kind] ?? FACT_VISUALS[kind] ?? { lane: 'state', color: '#8ea6bd', sky: 'none', section: 'vita', instrument: 'life' };
}

/** The pigments of the design system (styles.scss): crimson, malachite, azure, gold. */
export const VALENCE_COLORS: Record<string, string> = {
  tension: '#f0616d',
  support: '#5aa883',
  fluid: '#8fb3ee',
  mixed: '#dcb96e',
  neutral: '#a7b0c2',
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

/** How a long story is drawn, by the rule of its strongest fact (`components/glance/mini-orbit.ts`). */
export type StoryScene = 'loop' | 'orbit' | 'pair' | 'eclipse' | 'phase' | 'crowd';
export const STORY_SCENES: Record<string, StoryScene> = {
  transit: 'loop',
  station: 'loop',
  ingress: 'loop',
  'fixed-star': 'loop',
  retrograde: 'orbit',
  'sky-aspect': 'pair',
  eclipse: 'eclipse',
  'new-moon': 'phase',
  'full-moon': 'phase',
  perigee: 'phase',
  'stations-cluster': 'crowd',
  'retrograde-crowd': 'crowd',
};
