import * as THREE from 'three';
import { Moment } from '../../core/models';
import { ink } from '../../core/theme';
import { GroupLayer, SkyContext, SkyOverlay } from './layer';
import { glowTexture } from './primitives';

const WEATHER_RULES = new Set(['pressure-swing', 'temperature-swing', 'humid-air', 'heat', 'cold', 'air-episode']);

/** The overlays that show by themselves: a disturbed field (Kp ≥ 4, wind ≥ 500, a flare of class M), a weather fact. */
export function activeOverlays(m: Moment | null): Set<SkyOverlay> {
  const on = new Set<SkyOverlay>();
  if (!m) return on;
  const v = (k: string) => m.signals.find((s) => s.kind === k)?.value ?? 0;
  if (v('geomagnetic') >= 4 || v('solar-wind') >= 500 || v('xray-flare') >= 1e-5) on.add('magnetic');
  if (m.events.some((e) => e.family === 'fact' && WEATHER_RULES.has(e.rule))) on.add('weather');
  return on;
}

/** The air around the person: mist by humidity, streaks by wind, warm or cold by temperature. */
export class WeatherLayer extends GroupLayer {
  key = 'weather' as const;
  private readonly glow = glowTexture();
  private mist: THREE.Sprite[] = [];
  private streaks: { line: THREE.Line; y: number; off: number; r: number }[] = [];
  private speed = 0;

  protected draw(c: SkyContext): void {
    this.mist = [];
    this.streaks = [];
    const v = (k: string) => c.moment?.signals.find((s) => s.kind === k)?.value ?? null;
    const [humidity, wind, temp] = [v('humidity'), v('wind'), v('temperature')];
    if (humidity === null && wind === null) return;
    const warm = new THREE.Color(ink('accent')).lerp(new THREE.Color(ink('primary')), THREE.MathUtils.clamp(((temp ?? 15) - 2) / 30, 0, 1));
    const n = Math.round(THREE.MathUtils.clamp(((humidity ?? 0) - 45) / 55, 0, 1) * 16);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: warm, transparent: true, opacity: 0.13, depthWrite: false }));
      s.userData['a'] = a;
      s.userData['r'] = 1 + ((i * 0.37) % 1) * 1.3;
      s.position.set(Math.cos(a) * s.userData['r'], 0.1 + ((i * 0.61) % 1) * 0.8, Math.sin(a) * s.userData['r']);
      s.scale.set(1.8, 0.5, 1);
      this.mist.push(s);
      this.group.add(s);
    }
    this.speed = wind ?? 0;
    const k = Math.round(THREE.MathUtils.clamp(this.speed / 40, 0, 1) * 22);
    for (let i = 0; i < k; i++) {
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 14 }, (_, j) => new THREE.Vector3(j * 0.06, Math.sin(j * 0.5) * 0.02, 0))),
        new THREE.LineBasicMaterial({ color: ink('text'), transparent: true, opacity: 0.35, depthWrite: false }));
      this.streaks.push({ line: l, y: 0.2 + ((i * 0.618) % 1) * 1.9, off: (i * 0.371) % 1, r: ((i * 0.77) % 1) * 3 - 1.5 });
      this.group.add(l);
    }
  }

  frame(c: SkyContext): void {
    for (const s of this.mist) {
      const a = (s.userData['a'] as number) + c.time * 0.03;
      s.position.x = Math.cos(a) * s.userData['r'];
      s.position.z = Math.sin(a) * s.userData['r'];
    }
    for (const s of this.streaks) {
      const u = (c.time * (0.06 + this.speed * 0.006) + s.off) % 1;
      s.line.position.set(-3 + u * 6, s.y, s.r);
    }
  }

  legend(c: SkyContext): string | null {
    const list = ['temperature', 'humidity', 'wind', 'pressure'].flatMap((k) => c.moment?.signals.find((s) => s.kind === k)?.detail ?? []);
    return list.length ? list.join(' · ') : null;
  }
}
