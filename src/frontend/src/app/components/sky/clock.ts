import * as THREE from 'three';
import { iconTexture } from '../../core/sky-icons';
import { ink } from '../../core/theme';
import { GroupLayer, SkyContext } from './layer';
import { line, sprite, textTexture } from './primitives';

/** The twelve organs of the Chinese clock, from 23h (two solar hours each). */
const ORGANS = ['gallbladder', 'liver', 'lung', 'large-intestine', 'stomach', 'spleen', 'heart', 'small-intestine', 'bladder', 'kidney', 'pericardium', 'triple-burner'];
const R = 0.95;

/** The hours at the person's feet: the Chinese organ clock, and the planet that rules the hour. */
export class ClockLayer extends GroupLayer {
  key = 'clock' as const;

  protected draw(c: SkyContext): void {
    const organ = c.moment?.signals.find((s) => s.kind === 'organ-clock')?.tags['organ'];
    const hour = c.moment?.signals.find((s) => s.kind === 'planetary-hour');
    const solar = Number(c.moment?.signals.find((s) => s.kind === 'solar-hour')?.tags['hour'] ?? NaN);
    // Midnight to the north, noon to the south: the hand follows the Sun.
    const at = (h: number, r: number) => new THREE.Vector3(Math.sin((h / 24) * 2 * Math.PI) * r, 0.02, -Math.cos((h / 24) * 2 * Math.PI) * r);
    ORGANS.forEach((o, i) => {
      const on = o === organ;
      const from = 23 + i * 2;
      line(Array.from({ length: 13 }, (_, k) => at(from + 0.1 + k * 0.15, R)), on ? ink('primary') : ink('accent'), on ? 1 : 0.35, this.group);
      const t = sprite(textTexture(String((from + 1) % 24), on ? ink('primary') : ink('muted')), '#ffffff', on ? 0.16 : 0.1, on ? 1 : 0.6);
      t.position.copy(at(from + 1, R + 0.12)).setY(0.06);
      this.group.add(t);
    });
    if (!Number.isNaN(solar)) line([at(solar, 0.5), at(solar, R)], ink('gold'), 0.9, this.group);
    if (hour?.tags['ruler']) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(hour.tags['ruler']), transparent: true, depthWrite: false, sizeAttenuation: false }));
      s.scale.setScalar(0.03);
      s.position.copy(at(Number.isNaN(solar) ? 12 : solar, R + 0.3)).setY(0.1);
      this.group.add(s);
    }
  }

  legend(c: SkyContext): string | null {
    const list = ['organ-clock', 'planetary-hour'].flatMap((k) => c.moment?.signals.find((s) => s.kind === k)?.label ?? []);
    return list.length ? list.join(' · ') : null;
  }
}
