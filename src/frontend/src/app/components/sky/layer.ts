import * as THREE from 'three';
import type { FigureSpec } from '../../core/figures';
import type { DEvent, Moment, Relation } from '../../core/models';
import type { Store } from '../../core/store';
import type { I18n } from '../../core/i18n';
import type { SkyFrame } from './geometry';

/** Something picked in the 3D: a body node, a planet, a star, a Human Design centre. */
export interface SkyPick { kind: 'node' | 'planet' | 'star' | 'hd'; id: string; name: string }
export interface Pick { kind: 'node' | 'planet'; id: string; name: string; obj: THREE.Object3D }

/** Layers of the scene that can be switched off; with all of them off only the body, Sun, Moon and planets remain. */
export type SkyOverlay = 'nodes' | 'influences' | 'horizon' | 'ecliptic' | 'stars' | 'constellations' | 'equator' | 'hd' | 'magnetic' | 'light' | 'weather' | 'clock' | 'atmosphere' | 'trails' | 'aspects' | 'zodiac' | 'resonance';
/** Everything is on unless switched off by hand; `sky`: it gives way to the solar system. */
export const OVERLAYS: { key: SkyOverlay; sky: boolean }[] = [
  { key: 'nodes', sky: false },
  { key: 'influences', sky: false },
  { key: 'atmosphere', sky: false },
  { key: 'trails', sky: false },
  { key: 'aspects', sky: false },
  { key: 'magnetic', sky: false },
  { key: 'resonance', sky: false },
  { key: 'light', sky: false },
  { key: 'weather', sky: true },
  { key: 'clock', sky: true },
  { key: 'zodiac', sky: false },
  { key: 'horizon', sky: true },
  { key: 'ecliptic', sky: true },
  { key: 'stars', sky: true },
  { key: 'constellations', sky: true },
  { key: 'equator', sky: true },
  { key: 'hd', sky: false },
];

/** `sky` and `solar` are where a body must be (`solar` relative to the Sun); `skyAt` and `solarAt` where it is now. */
export interface SkyBody { sprite: THREE.Sprite; sky: THREE.Vector3; solar: THREE.Vector3; skyAt: THREE.Vector3; solarAt: THREE.Vector3; below: boolean; size: number; dim: boolean }

/** What a layer is drawn from. */
export interface SkyContext {
  sky: SkyFrame;
  moment: Moment | null;
  event: DEvent | null;
  node: string | null;
  relations: Relation[];
  store: Store;
  i18n: I18n;
  spec: FigureSpec;
  anchors: Record<string, [number, number, number]>;
  bodies: Map<string, SkyBody>;
  nodeSprites: Map<string, THREE.Sprite>;
  earth: THREE.Sprite;
  /** Where the Sun sits in the scene for the solar view. */
  solarOrigin: THREE.Vector3;
  camera: THREE.PerspectiveCamera;
  /** Seconds, 0…1 from sky to solar system, the overlays' fades. */
  time: number;
  morph: number;
  fade: (key: SkyOverlay) => number;
}

/** One layer of the scene: built from the moment, moved every frame, with its own things to pick. */
export interface SkyLayer {
  /** The overlay that switches it (several layers may share one); null = always there. */
  key: SkyOverlay | null;
  /** In the world, or on the figure (which always faces the camera). */
  onFigure?: boolean;
  group: THREE.Group;
  build(c: SkyContext): void;
  frame?(c: SkyContext): void;
  picks?(): Pick[];
  /** A short line for the legend; null when there is nothing to say. */
  legend?(c: SkyContext): string | null;
  dispose(): void;
}

/** A layer that empties its group before drawing again. */
export abstract class GroupLayer implements SkyLayer {
  abstract key: SkyOverlay | null;
  onFigure = false;
  readonly group = new THREE.Group();
  protected list: Pick[] = [];
  build(c: SkyContext): void {
    this.empty();
    this.list = [];
    this.draw(c);
  }
  protected abstract draw(c: SkyContext): void;
  picks(): Pick[] {
    return this.list;
  }
  protected empty(): void {
    for (const ch of [...this.group.children]) {
      this.group.remove(ch);
      ch.traverse((o) => {
        (o as THREE.Mesh).geometry?.dispose();
        const m = (o as THREE.Mesh).material;
        for (const x of Array.isArray(m) ? m : m ? [m] : []) x.dispose();
      });
    }
  }
  dispose(): void {
    this.empty();
  }
}
