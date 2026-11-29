import { FigureSpec, onFigure } from '../../core/figures';

/**
 * 3D anchors of the body nodes on an upright body (the figure faces +z; the person's right is −x); `anchorsOn` moves
 * them onto the painted figure. Inner layers sit near their seat, a little out so they can be told apart.
 */
const UPRIGHT: Record<string, [number, number, number]> = {
  brain: [0, 1.68, 0.02], head: [0, 1.63, 0.1], eyes: [0, 1.65, 0.1], ears: [0.1, 1.62, 0], nose: [0, 1.6, 0.11], mouth: [0, 1.56, 0.1],
  throat: [0, 1.47, 0.05], shoulders: [0.24, 1.3, 0], lungs: [-0.08, 1.3, 0.07], heart: [0.045, 1.26, 0.09], stomach: [0.04, 1.12, 0.09],
  'solar-plexus': [0, 1.15, 0.1], liver: [-0.075, 1.1, 0.08], gut: [0, 0.98, 0.09], kidneys: [0.06, 1.02, -0.08], pelvis: [0, 0.86, 0.09],
  thighs: [-0.1, 0.72, 0.06], knees: [0.1, 0.48, 0.06], calves: [-0.1, 0.25, 0.04], feet: [0.1, 0.05, 0.11],
  'nervous-system': [0, 1.4, -0.12], circulation: [0.12, 1.2, 0.04], skeleton: [0, 0.95, -0.11], skin: [-0.2, 1.0, 0.05], sinews: [0.16, 0.62, 0.03],
  muscles: [-0.12, 0.64, 0.07], lymph: [-0.07, 1.42, 0.05], sleep: [0, 1.8, 0], vitality: [0, 1.2, 0.18], digestion: [0.12, 1.05, 0.1],
  breath: [0.1, 1.34, 0.08], fluids: [-0.12, 0.95, 0.05], legs: [0, 0.4, 0],
  sanguine: [0.2, 1.24, 0.12], choleric: [-0.2, 1.1, 0.12], melancholic: [0.2, 1.08, 0.12], phlegmatic: [-0.2, 1.32, 0.12],
  anger: [-0.25, 1.12, 0.05], joy: [0.25, 1.28, 0.05], worry: [-0.25, 1.36, 0.03], pensiveness: [0.25, 1.14, 0.03], grief: [-0.27, 1.3, -0.02],
  fear: [0.25, 1.0, -0.05], fright: [0.27, 1.25, -0.02],
  imagination: [0, 1.72, 0.08], reason: [0, 1.72, 0], memory: [0, 1.7, -0.08], mood: [0, 1.3, 0.2],
  'zf-liver': [-0.09, 1.08, 0.12], 'zf-gallbladder': [-0.12, 1.06, 0.1], 'zf-heart': [0.06, 1.24, 0.12], 'zf-small-intestine': [0.05, 0.96, 0.11],
  'zf-pericardium': [0.08, 1.28, 0.1], 'zf-triple-burner': [0, 1.15, 0.13], 'zf-spleen': [0.1, 1.08, 0.08], 'zf-stomach': [0.04, 1.13, 0.12],
  'zf-lung': [-0.1, 1.31, 0.09], 'zf-large-intestine': [-0.06, 0.95, 0.11], 'zf-kidney': [-0.06, 1.02, -0.1], 'zf-bladder': [0, 0.84, 0.11],
  shen: [0.04, 1.26, 0.16], hun: [-0.08, 1.1, 0.16], po: [-0.08, 1.31, 0.14], yi: [0.05, 1.12, 0.15], zhi: [-0.04, 1.02, -0.14],
  qi: [0, 1.0, 0.22], xue: [0.08, 1.22, 0.16], yin: [-0.3, 0.9, 0], yang: [0.3, 0.9, 0], jing: [0.04, 1.0, -0.14], jinye: [-0.12, 0.92, 0.12],
  muladhara: [0, 0.8, -0.06], svadhisthana: [0, 0.9, -0.08], manipura: [0, 1.08, -0.1], anahata: [0, 1.27, -0.1], vishuddha: [0, 1.47, -0.06],
  ajna: [0, 1.64, 0.06], sahasrara: [0, 1.76, 0],
  ida: [-0.05, 1.2, -0.12], pingala: [0.05, 1.2, -0.12], sushumna: [0, 1.2, -0.13],
  vata: [0, 0.96, 0.13], pitta: [0.03, 1.1, 0.14], kapha: [0, 1.3, 0.14],
  kether: [0, 1.82, 0], chokmah: [-0.12, 1.7, 0], binah: [0.12, 1.7, 0], chesed: [-0.32, 1.25, 0], geburah: [0.32, 1.25, 0],
  tiphereth: [0, 1.26, 0.14], netzach: [-0.16, 0.85, 0.06], hod: [0.16, 0.85, 0.06], yesod: [0, 0.82, 0.1], malkuth: [0, 0.02, 0.1],
  'physical-body': [0, 0.6, 0.15], 'etheric-body': [-0.35, 1.0, 0], 'astral-body': [0.35, 1.0, 0], ego: [0, 1.9, 0],
  'domain-1': [-0.5, 1.4, 0], 'domain-2': [-0.55, 1.2, 0], 'domain-3': [-0.55, 1.0, 0], 'domain-4': [-0.5, 0.8, 0], 'domain-5': [-0.45, 0.6, 0],
  'domain-6': [-0.4, 0.4, 0], 'domain-7': [0.5, 1.4, 0], 'domain-8': [0.55, 1.2, 0], 'domain-9': [0.55, 1.0, 0], 'domain-10': [0.5, 0.8, 0],
  'domain-11': [0.45, 0.6, 0], 'domain-12': [0.4, 0.4, 0],
};

/** The anchors as drawn. The life domains are a ring around the person, not places on the body: they stay put. */
export function anchorsOn(f: FigureSpec): Record<string, [number, number, number]> {
  return Object.fromEntries(Object.entries(UPRIGHT).map(([id, [x, y, z]]) =>
    [id, (id.startsWith('domain-') ? [x, y, z] : [...onFigure(f, x, y, id), z]) as [number, number, number]]));
}
