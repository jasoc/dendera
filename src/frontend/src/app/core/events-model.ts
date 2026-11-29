import { DEvent } from './models';

/** A fact with the readings that read it, or readings without a fact born from the same signals. */
export interface Cause {
  id: string;
  fact: DEvent | null;
  readings: DEvent[];
  /** The readings said together: the same valence on the same part, by how many schools. */
  meanings: Meaning[];
  tier: number;
  weight: number;
  title: string;
  lead: DEvent;
}
export interface Meaning { valence: string; where: Where; schools: string[]; readings: DEvent[] }

export type Lens = 'chi' | 'dove' | 'quando' | 'scuole';
export const LENSES: Lens[] = ['chi', 'dove', 'quando', 'scuole'];

export type Where = 'head' | 'breathing' | 'heart' | 'digestion' | 'fluids' | 'structure' | 'legs' | 'vitality' | 'psyche' | 'life';
export const WHERES: Where[] = ['head', 'breathing', 'heart', 'digestion', 'fluids', 'structure', 'legs', 'vitality', 'psyche', 'life'];

/** Body nodes → the ten columns. A node not here takes its parent's, else its seat's. */
export const WHERE_OF: Record<string, Where> = {
  head: 'head', brain: 'head', throat: 'breathing', lungs: 'breathing', breath: 'breathing', shoulders: 'structure',
  heart: 'heart', circulation: 'heart', stomach: 'digestion', liver: 'digestion', gut: 'digestion', 'solar-plexus': 'digestion', digestion: 'digestion',
  kidneys: 'fluids', pelvis: 'fluids', fluids: 'fluids', lymph: 'fluids', jinye: 'fluids', xue: 'heart',
  skeleton: 'structure', muscles: 'structure', sinews: 'structure', skin: 'structure', legs: 'legs', thighs: 'legs', feet: 'legs',
  'nervous-system': 'head', sleep: 'vitality', vitality: 'vitality', qi: 'vitality', yin: 'vitality', yang: 'vitality', jing: 'vitality',
  ida: 'vitality', pingala: 'vitality', sushumna: 'vitality', 'physical-body': 'vitality', 'etheric-body': 'vitality', 'astral-body': 'psyche', ego: 'psyche',
  sanguine: 'psyche', choleric: 'psyche', melancholic: 'psyche', phlegmatic: 'psyche', anger: 'psyche', joy: 'psyche', worry: 'psyche', pensiveness: 'psyche',
  grief: 'psyche', fear: 'psyche', fright: 'psyche', imagination: 'psyche', reason: 'psyche', memory: 'psyche', mood: 'psyche',
  shen: 'psyche', hun: 'psyche', po: 'psyche', yi: 'psyche', zhi: 'psyche',
  'domain-1': 'life', 'domain-2': 'life', 'domain-3': 'life', 'domain-4': 'life', 'domain-5': 'life', 'domain-6': 'life',
  'domain-7': 'life', 'domain-8': 'life', 'domain-9': 'life', 'domain-10': 'life', 'domain-11': 'life', 'domain-12': 'life',
};

type NodeOf = (id: string) => { parent: string | null; seat: string | null } | undefined;

export function whereOf(id: string, node: NodeOf): Where {
  const n = node(id);
  return WHERE_OF[id] ?? (n?.parent && WHERE_OF[n.parent]) ?? (n?.seat && WHERE_OF[n.seat]) ?? 'vitality';
}

const SLOWNESS = ['moon', 'sun', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];

/** What acts when no planet does, by signal kind. */
export const ACTOR_OF: Record<string, string> = {
  'lunar-phase': 'moon', 'lunar-distance': 'moon', 'lunar-mansion': 'moon', nakshatra: 'moon', 'decumbiture-moon': 'moon',
  photoperiod: 'light', 'photoperiod-change': 'light', 'day-phase': 'light', uv: 'light', eclipse: 'light',
  geomagnetic: 'field', 'solar-wind': 'field', 'imf-bz': 'field', 'xray-flare': 'field', schumann: 'field',
  pressure: 'air', 'pressure-change': 'air', temperature: 'air', 'temperature-swing': 'air', humidity: 'air', muggy: 'air', dryness: 'air', wind: 'air', 'air-quality': 'air', pollen: 'air',
  'solar-term': 'calendars', 'organ-clock': 'calendars', 'planetary-hour': 'calendars', 'solar-hour': 'calendars', ganzhi: 'calendars', decan: 'calendars',
  septennial: 'life', 'jing-cycle': 'life', profection: 'life', dasha: 'life', 'illness-day': 'life',
};
export const ACTORS = [...[...SLOWNESS].reverse(), 'light', 'field', 'air', 'calendars', 'life'];

export function actorOf(e: DEvent): string {
  if (ACTOR_OF[e.kind]) return ACTOR_OF[e.kind];
  const bodies = ['transitBody', 'bodyA', 'bodyB', 'body'].flatMap((k) => e.subjects[k]?.split(',') ?? []).filter((b) => SLOWNESS.includes(b));
  if (bodies.length) return bodies.reduce((a, b) => (SLOWNESS.indexOf(b) > SLOWNESS.indexOf(a) ? b : a));
  return 'calendars';
}

export function causes(events: DEvent[], node: NodeOf): Cause[] {
  const facts = new Map(events.filter((e) => e.family === 'fact').map((e) => [e.id, e]));
  const byFact = new Map<string, DEvent[]>();
  const bySignal = new Map<string, DEvent[]>();
  const put = (m: Map<string, DEvent[]>, k: string, e: DEvent) => m.set(k, [...(m.get(k) ?? []), e]);
  for (const r of events) {
    if (r.family !== 'reading') continue;
    const parent = r.factIds.find((id) => facts.has(id));
    if (parent) put(byFact, parent, r);
    else put(bySignal, [...r.signalKeys].sort().join('|') || r.id, r);
  }
  const make = (id: string, fact: DEvent | null, readings: DEvent[]): Cause => {
    const list = [...readings].sort((a, b) => b.weight - a.weight);
    const lead = fact ?? list[0];
    const meanings = new Map<string, Meaning>();
    for (const r of list) {
      const wheres = new Set(r.zones.length ? r.zones.map((z) => whereOf(z, node)) : (['vitality'] as Where[]));
      for (const where of wheres) {
        const k = `${r.valence}|${where}`;
        const m = meanings.get(k) ?? { valence: r.valence ?? 'neutral', where, schools: [], readings: [] };
        if (r.school && !m.schools.includes(r.school)) m.schools.push(r.school);
        m.readings.push(r);
        meanings.set(k, m);
      }
    }
    return {
      id, fact, readings: list, lead, title: lead.title,
      meanings: [...meanings.values()].sort((a, b) => b.schools.length - a.schools.length || b.readings.length - a.readings.length),
      tier: Math.min(lead.tier, ...list.map((r) => r.tier)), weight: lead.score + list.reduce((s, r) => s + r.weight, 0) * 4,
    };
  };
  return [...[...facts.values()].map((f) => make(f.key, f, byFact.get(f.id) ?? [])), ...[...bySignal.values()].map((l) => make(l[0].key, null, l))].sort(order);
}

const order = (a: Cause, b: Cause) => a.tier - b.tier || b.weight - a.weight;

const DAY = 86400000;
export const peakNear = (e: DEvent, at: number, span = DAY) => e.peaks.some((p) => Math.abs(+new Date(p) - at) <= span);

/** What to look at first: at its peak now, once in a life, of a high tier, personal. */
export function matters(list: Cause[], at: number, max = 5): Cause[] {
  const s = (c: Cause) => (peakNear(c.lead, at) ? 60 : 0) + (c.lead.frequency?.once ? 50 : 0) + (4 - c.tier) * 20 + (c.lead.subjects['natalPoint'] ? 15 : 0);
  return list.filter((c) => s(c) >= 60).sort((a, b) => s(b) - s(a) || order(a, b)).slice(0, max);
}

export type When = 'culmine' | 'inizia' | 'finisce' | 'arrivo' | 'sottofondo';
export function whenOf(e: DEvent, at: number): When {
  const [s, en] = [+new Date(e.start), +new Date(e.end)];
  if (s > at) return 'arrivo';
  if (peakNear(e, at)) return 'culmine';
  if (!e.openEnd && en - at < DAY) return 'finisce';
  if (!e.openStart && at - s < DAY) return 'inizia';
  return 'sottofondo';
}

export interface Group { id: string; causes: Cause[]; tension: number; support: number }

/** The groups of a lens, in its own order when it has one, else the heaviest first. */
export function group(list: Cause[], lens: Lens, at: number, node: NodeOf, lineageOf: (school: string) => string): Group[] {
  const map = new Map<string, Cause[]>();
  const add = (k: string, c: Cause) => map.set(k, [...(map.get(k) ?? []), c]);
  for (const c of list) {
    if (lens === 'chi') add(actorOf(c.lead), c);
    else if (lens === 'quando') add(whenOf(c.lead, at), c);
    else if (lens === 'dove') for (const w of new Set(c.meanings.map((m) => m.where))) add(w, c);
    else {
      const schools = new Set(c.readings.map((r) => r.school!));
      // Independent lineages saying the same thing on the same part: a real crossing of sources.
      if (c.meanings.some((m) => new Set(m.schools.map(lineageOf)).size > 1)) add('accordo', c);
      for (const s of schools) add(s, c);
      if (!schools.size) add('fatti', c);
    }
  }
  const weigh = (cs: Cause[], v: string) => cs.reduce((s, c) => s + c.readings.filter((r) => r.valence === v).reduce((x, r) => x + r.weight, 0), 0);
  const out = [...map.entries()].map(([id, cs]) => ({ id, causes: cs.sort(order), tension: weigh(cs, 'tension'), support: weigh(cs, 'support') }));
  const fixed = lens === 'quando' ? ['culmine', 'inizia', 'finisce', 'arrivo', 'sottofondo'] : null;
  return out.sort((a, b) => fixed ? fixed.indexOf(a.id) - fixed.indexOf(b.id)
    : a.id === 'accordo' ? -1 : b.id === 'accordo' ? 1 : a.id === 'fatti' ? 1 : b.id === 'fatti' ? -1
    : order(a.causes[0], b.causes[0]) || b.causes.length - a.causes.length);
}
