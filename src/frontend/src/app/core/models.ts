import type { Sex } from './figures';

/** API contracts of /api/v2 (Dendera.Api/Endpoints/Views.cs, Dtos.cs). Texts arrive localized. */

export interface Profile {
  id: number;
  name: string;
  birthLocal: string;
  birthUtcOffsetMinutes: number;
  birthUtc: string;
  birthTimeKnown: boolean;
  birthPlace: string;
  birthLatitude: number;
  birthLongitude: number;
  birthTimeZone: string | null;
  currentPlace: string;
  currentLatitude: number;
  currentLongitude: number;
  currentTimeZone: string | null;
  houseSystem: string;
  schools: string[];
  language: string;
  /** Sex at birth; null only on profiles older than the field (the app asks for it). */
  sex: Sex | null;
}

export type ProfileInput = Omit<Profile, 'id' | 'birthUtc'>;

export interface Place {
  name: string;
  region: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
  timeZone: string | null;
}

export interface Frequency {
  count: number;
  years: number;
  everyDays: number | null;
  label: string | null;
  once: boolean;
}

export type Family = 'fact' | 'reading';
export type Valence = 'tension' | 'support' | 'fluid' | 'mixed' | 'neutral';

export interface DEvent {
  id: string;
  family: Family;
  rule: string;
  ruleKey: string;
  owner: string;
  school: string | null;
  kind: string;
  title: string;
  name: string;
  why: string;
  detail: string;
  source: string;
  subjects: Record<string, string>;
  start: string;
  end: string;
  peaks: string[];
  passesLabel: string | null;
  maxIntensity: number;
  value: number | null;
  unit: string | null;
  openStart: boolean;
  openEnd: boolean;
  valence: Valence | null;
  valenceLabel: string | null;
  quality: string | null;
  weight: number;
  zones: string[];
  frequency: Frequency | null;
  factIds: string[];
  signalKeys: string[];
  /** Deterministic importance: 1 epoch, 2 season, 3 days, 4 detail. */
  tier: number;
  score: number;
  parentFactId: string | null;
}

export interface SignalView {
  key: string;
  kind: string;
  source: string;
  label: string;
  detail: string;
  intensity: number;
  value: number | null;
  unit: string | null;
  tags: Record<string, string>;
}

/** Samples are [unixMs, intensity, value]. */
export interface Track {
  key: string;
  kind: string;
  source: string;
  label: string;
  unit: string | null;
  tags: Record<string, string>;
  samples: [number, number, number | null][];
}

export interface CoverageView {
  influence: string;
  status: 'full' | 'partial' | 'none';
  label: string;
  from: string | null;
  to: string | null;
}

export interface NatalPoint {
  id: string;
  name: string;
  longitude: number;
  position: string;
  house: number;
  retrograde: boolean;
}

export interface SkyBody {
  id: string;
  name: string;
  longitude: number;
  speed: number;
  sign: string;
  position: string;
  house: number | null;
  retrograde: boolean;
  latitude?: number;
}

export interface NodeLight {
  node: string;
  light: number;
  valence: Valence;
  events: string[];
}

export interface HdView {
  definedCenters: string[];
  natalGates: number[];
}

export interface Moment {
  at: string;
  sky: SkyBody[];
  natal: NatalPoint[];
  natalCusps: number[];
  signals: SignalView[];
  events: DEvent[];
  lights: NodeLight[];
  coverage: CoverageView[];
  humanDesign: HdView;
  frequenciesReady: boolean;
  angles: { asc: number; mc: number; lst: number; latitude: number; longitude: number; obliquity: number };
  helio?: { body: string; x: number; y: number; z: number }[];
}

export interface Timeline {
  from: string;
  to: string;
  stepHours: number;
  tracks: Track[];
  events: DEvent[];
  coverage: CoverageView[];
  sources: { source: string; ok: boolean; samples: number; error: string | null }[];
  frequenciesReady: boolean;
  natal: NatalPoint[];
}

export interface KindView {
  kind: string;
  name: string;
  description: string;
  curve: boolean;
}

export interface Influence {
  id: string;
  name: string;
  description: string;
  icon: string;
  providerKind: string;
  providerName: string;
  url: string;
  license: string;
  reliability: 'primary' | 'derived';
  kinds: KindView[];
  coverageFrom: string | null;
  coverageTo: string | null;
  stored: boolean;
  status: { ok: boolean; samples: number; error: string | null; checkedAt: string } | null;
}

export interface RuleView {
  key: string;
  id: string;
  owner: string;
  family: Family;
  name: string;
  why: string;
  detailTemplate: string | null;
  source: string;
  reads: {
    kind: string | null;
    fact: string | null;
    tags: Record<string, string[]>;
    minIntensity: number;
    clusterFact: string | null;
    clusterMinCount: number | null;
    clusterWithinDays: number | null;
  };
  lands: { zones: string[]; zonesFrom: string[]; valence: string; quality: string; weight: number } | null;
  everyDays: number | null;
  merge: string;
}

export interface Relation {
  id: string;
  school: string;
  from: string;
  to: string;
  kind: string;
  text: string;
}

export interface School {
  id: string;
  version: string;
  name: string;
  tradition: string;
  description: string;
  icon: string;
  lineage: string;
  lineageName: string;
  parents: string[];
  requires: string[];
  references: string[];
  correspondences: Record<string, string[]>;
  rules: RuleView[];
  relations: Relation[];
}

export interface BodyNode {
  id: string;
  layer: string;
  seat: string | null;
  parent: string | null;
  name: string;
  description: string;
}

export interface Catalog {
  locale: string;
  locales: string[];
  influences: Influence[];
  observatory: RuleView[];
  schools: School[];
  layers: { id: string; name: string }[];
  body: BodyNode[];
  lineages: { id: string; name: string; description: string }[];
  metrics: { id: string; name: string }[];
}

export interface JournalDay {
  date: string;
  energy: number | null;
  mood: number | null;
  sleep: number | null;
  focus: number | null;
  stress: number | null;
  gut: number | null;
  head: number | null;
  body: number | null;
  notes: string | null;
  illnessOnset: string | null;
}

export interface RuleFinding {
  ruleKey: string;
  school: string;
  ruleName: string;
  metric: string;
  metricName: string;
  daysIn: number;
  daysOut: number;
  meanIn: number;
  meanOut: number;
  difference: number;
  p: number;
  q: number;
  evidence: 'strong' | 'hint' | 'none';
  better: boolean;
  text: string;
}

export interface TrackRecord {
  journalDays: number;
  predictions: number;
  message: string | null;
  findings: RuleFinding[];
}

export interface NarratorSettings {
  endpoint: string | null;
  model: string | null;
  hasKey: boolean;
  windowDays: number;
  monthlyCap: number;
  callsThisMonth: number;
  enabled: boolean;
}

export interface Narration {
  kind: string;
  subject: string;
  language: string;
  model: string;
  createdAt: string;
  stale: boolean;
  headline: string;
  paragraphs: { text: string; cites: string[] }[];
  journal: string[];
}

/** An event worth knowing in the next days, with "tra N giorni". */
export interface Upcoming {
  event: DEvent;
  at: string;
  inDays: string;
}

/** A long story (deterministic theme) and its narrator card if written. */
export interface ThemeView {
  id: string;
  title: string;
  start: string;
  end: string;
  score: number;
  members: DEvent[];
  narration: Narration | null;
}

/** How long each kind of data is kept (days, 0 = forever). */
export interface Retention {
  signalsDays: number;
  narrationsDays: number;
  readingsDays: number;
  cacheDays: number;
}
export interface RetentionState {
  settings: Retention;
  stored: { samples: number; sampleDays: number; narrations: number; readings: number; views: number };
}

export interface GlanceState {
  enabled: boolean;
  auto: boolean;
  narration: Narration | null;
}
