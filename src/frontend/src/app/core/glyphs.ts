import { Tune, tune } from './icon-tune';
import { INK, Material, arc, ball, box, circ, cloud, crescent, drop, ell, gear, hex, icon, num, orb, pt, ring, shape, spark, svgUrl, tube, turn, well } from './icon-paint';

/**
 * Dendera's own icon pack, painted with `icon-paint.ts`: one main material and one or two accents per icon, the same Sun
 * (a disc in its rim), Moon, Earth and arrows everywhere. One glyph for every school, influence, signal kind and 3D
 * overlay, on a 48×48 grid with about 3 of margin; it must read at 14 px, so the outline alone has to say what it is.
 */
const range = (k: number) => Array.from({ length: k }, (_, i) => i);

// ---- shared motifs: one drawing of the Sun, the Moon, the Earth, the arrow… for the whole set ----
const sun = (x: number, y: number, r: number) =>
  (tune().sunTeeth ? shape(gear(x, y, r * 1.1, 12, r * 0.3 * tune().sunTeeth), 'amber', '', 'z') : orb(x, y, r * 1.2, 'amber')) + orb(x, y, r * 0.82, 'sun');
const moon = (x: number, y: number, r: number, a = -35, c: Material = 'ivory') => shape(crescent(x, y, r, a), c);
const earth = (x: number, y: number, r: number) => ball(x, y, r, 'azure');
const halfSun = (x: number, y: number, r: number) => shape(arc(x, y, r * 1.2, 180, 360) + 'Z', 'amber') + shape(arc(x, y, r * 0.82, 180, 360) + 'Z', 'sun');
const head = (x: number, y: number, a: number, s: number, c: Material) =>
  shape('M' + [pt(x, y, s, a), pt(x, y, s, a + 130), pt(x, y, s * 0.3, a + 180), pt(x, y, s, a - 130)].map((p) => p.join(' ')).join('L') + 'Z', c);
const therm = (x: number, fill: number, c: Material = 'ember') =>
  shape(`M${x - 5} 9a5 5 0 0 1 10 0v17.5a8.5 8.5 0 1 1-10 0Z`, 'ivory') + tube(`M${x} ${fill}V33`, 4, c, 'round', false) + ball(x, 34, 4.6, c);
const petal = (a: number, c: Material, w = 8.5, h = 26, y = 40) =>
  turn(a, shape(`M24 ${y}C${24 - w} ${y - h * 0.3} ${24 - w * 0.75} ${y - h * 0.72} 24 ${y - h}C${24 + w * 0.75} ${y - h * 0.72} ${24 + w} ${y - h * 0.3} 24 ${y}Z`, c), 24, y);
const heart = (x: number, y: number, s: number, c: Material) =>
  shape(
    `M${x} ${y + s}C${x - s * 1.6} ${y} ${x - s * 1.1} ${y - s} ${x - s * 0.5} ${y - s}Q${x - s * 0.1} ${y - s} ${x} ${num(y - s * 0.5)}Q${x + s * 0.1} ${y - s} ${x + s * 0.5} ${y - s}C${x + s * 1.1} ${y - s} ${x + s * 1.6} ${y} ${x} ${y + s}Z`,
    c,
  );
const wavy = (y: number, c: Material, w: number, a = 6) => tube(`M4 ${y}C9 ${y - a} 13 ${y - a} 18 ${y}S27 ${y + a} 31 ${y}S40 ${y - a} 44 ${y}`, w, c);
const bolt = (x: number, y: number, s: number, c: Material) =>
  shape(`M${x + 2 * s} ${y - 9 * s}L${x - 6 * s} ${y + 2 * s}H${x - 0.5 * s}L${x - 3 * s} ${y + 9 * s}L${x + 6 * s} ${y - 2.5 * s}H${x + 0.8 * s}Z`, c);
const gauge = (x: number, y: number, r: number, a: number, c: Material) =>
  ball(x, y, r, 'night') + ring(x, y, r, 4, c) + tube(`M${x} ${y}L${pt(x, y, r * 0.62, a)}`, 3.2, 'ember') + ball(x, y, 3, 'ivory');
const clock = (x: number, y: number, r: number, c: Material, a1: number, a2: number, face: Material = 'night') =>
  ball(x, y, r, face) + ring(x, y, r, 4, c) + tube(`M${pt(x, y, r * 0.62, a1)}L${x} ${y}L${pt(x, y, r * 0.5, a2)}`, 3.2, 'ivory');
const wind = (c1: Material, c2: Material, y = 0) => tube(`M5 ${17 + y}H27a6.2 6.2 0 1 0-6.2-6.2`, 4, c1) + tube(`M5 ${26 + y}H37a6.4 6.4 0 1 1-6.4 6.4`, 4, c2);

const glyphs = (): Record<string, string> => ({
  // ---- schools ----
  'school:traditional-astrology':
    shape(tune().wheelTeeth ? gear(24, 24, 20.8 - tune().wheelTeeth, 12, tune().wheelTeeth, 13.2) : circ(24, 24, 20.8) + circ(24, 24, 13.2), 'gold', 'fill-rule="evenodd"', 'y') +
    tube('M15 33L34.5 15.5', 2.6, 'steel') +
    orb(24, 24, 7.4, 'sun') +
    orb(35, 15, 4.6, 'azure') +
    orb(14.5, 33.5, 4, 'ember'),
  'school:biometeorology': sun(30, 17, 9.5) + shape(cloud(21, 30, 0.94), 'cyan') + shape(drop(37, 40, 4.4), 'azure'),
  'school:chronobiology':
    shape(arc(24, 24, 16, 90, 270) + 'Z', 'leaf', '', 'x') +
    shape(arc(24, 24, 16, -90, 90) + 'Z', 'indigo', '', 'x') +
    ring(24, 24, 18.5, 4.4, 'steel') +
    orb(16, 24, 4.8, 'amber') +
    moon(31.5, 24, 5.4, -35) +
    tube('M24 7.5V40.5', 2.8, 'ivory') +
    ball(24, 24, 3.4, 'gold'),
  'school:human-design':
    tube('M24 12V42', 5, 'indigo') +
    tube('M24 27 11 37M24 27 37 37', 4, 'indigo') +
    shape('M24 3L33 16H15Z', 'violet') +
    shape('M24 15L34 25 24 35 14 25Z', 'gold') +
    shape('M4 30.5L15 37 4 43.5Z', 'rose') +
    shape('M44 30.5L33 37 44 43.5Z', 'rose') +
    shape(box(17.5, 36.5, 13, 9, 2.2), 'violet'),
  'school:tcm':
    orb(24, 24, 16.5, 'ivory', 'x') +
    `<path d="M24 7.5a16.5 16.5 0 0 0 0 33 8.250 8.250 0 0 0 0-16.5 8.250 8.250 0 0 1 0-16.5Z" fill="url(#~ember.l)" filter="url(#~ember.x)" stroke="${INK}" stroke-width=".7"/>` +
    ring(24, 24, 18.5, 4.4, 'gold') +
    ball(24, 15.8, 3, 'ember') +
    ball(24, 32.2, 3, 'gold'),
  'school:tantric-yoga':
    petal(-70, 'violet', 8, 24) + petal(70, 'violet', 8, 24) + petal(-37, 'rose', 8.5, 28) + petal(37, 'rose', 8.5, 28) + petal(0, 'rose', 9.5, 31) + orb(24, 35, 4.4, 'gold'),

  // ---- influences ----
  'influence:ephemeris':
    tube(ell(24, 24, 20, 8.5, -28), 2.8, 'gold') +
    sun(24, 24, 7) +
    tube('M13.5 37.2A20 8.5 -28 0 0 41.66 14.61', 2.8, 'gold') +
    orb(40, 18.5, 4.8, 'azure') +
    orb(8.5, 36, 3.8, 'ember'),
  'influence:tcm-calendar':
    tube('M24 3V9', 3, 'gold') +
    shape(box(16.5, 8, 15, 5, 1.8), 'gold') +
    shape('M14 12.5H34C41 18 41 29 34 34.5H14C7 29 7 18 14 12.5Z', 'ember') +
    `<path d="M24 13.5V33.5M18.5 13.5C14.5 19 14.5 28 18.5 33.5M29.5 13.5C33.5 19 33.5 28 29.5 33.5" fill="none" stroke="~ember.4" stroke-width="1.8" opacity=".7"/>` +
    shape(box(16.5, 33.5, 15, 5, 1.8), 'gold') +
    tube('M24 39.5V45', 3, 'gold'),
  'influence:human-design': shape(hex(24, 24, 20.5) + hex(24, 24, 14), 'violet', 'fill-rule="evenodd"', 'y') + shape(hex(24, 24, 9.5), 'gold') + orb(24, 24, 4, 'ember'),
  'influence:planetary-hours': clock(23, 25.5, 17, 'gold', -90, 25) + ball(38, 9.5, 6, 'azure'),
  'influence:lunar-stations': moon(20, 26, 17, -35) + orb(35, 8, 3.8, 'azure') + orb(41.5, 18.5, 3, 'azure') + orb(41.5, 30, 2.4, 'azure'),
  'influence:life-times':
    shape('M13 7H35C35 16 28 19 26 24C28 29 35 32 35 41H13C13 32 20 29 22 24C20 19 13 16 13 7Z', 'cyan') +
    `<path d="M16.5 13H31.5C30 17.5 26 19.5 24 24C22 19.5 18 17.5 16.5 13Z" fill="url(#~amber.l)" filter="url(#~amber.y)"/><path d="M15 40C16 34.5 21 33 24 30C27 33 32 34.5 33 40Z" fill="url(#~amber.l)" filter="url(#~amber.y)"/>` +
    shape(box(9, 4, 30, 5.5, 2.4), 'gold') +
    shape(box(9, 38.5, 30, 5.5, 2.4), 'gold'),
  'influence:decumbiture':
    moon(32, 13.5, 9, -35) + tube('M5.5 16V43', 4.4, 'gold') + tube('M42.5 32V43', 4.4, 'gold') + shape(box(6, 28, 36, 10, 3), 'ember') + orb(13, 23.5, 5, 'ivory'),
  'influence:noaa-swpc':
    shape(arc(3, 24, 17, -90, 90) + 'Z', 'amber') +
    shape(arc(3, 24, 11.5, -90, 90) + 'Z', 'sun') +
    tube('M27 12C33 9 37 15 44 11', 4, 'ember') +
    tube('M27 24H44', 4, 'amber') +
    tube('M27 36C33 39 37 33 44 37', 4, 'ember'),
  'influence:air-quality': wind('cyan', 'leaf', 2) + orb(39, 11, 4, 'amber') + orb(9, 39, 3.6, 'amber') + orb(19, 41.5, 2.8, 'gold'),
  'influence:gfz':
    tube('M15 5C0 13 0 35 15 43M33 5C48 13 48 35 33 43', 3.8, 'teal') + tube('M20.5 11C9 17 9 31 20.5 37M27.5 11C39 17 39 31 27.5 37', 2.8, 'cyan') + earth(24, 24, 9.5),
  'influence:open-meteo':
    sun(33, 13, 7) + shape(cloud(22.5, 22, 1.0), 'ivory') + shape(drop(14, 41, 3.8), 'azure') + shape(drop(25, 43, 3.8), 'azure') + shape(drop(36, 41, 3.8), 'azure'),
  'influence:schumann':
    tube(
      'M' +
        range(121)
          .map((i) => {
            const a = i * 3,
              r = 17.5 + 3 * Math.cos((a * 8 * Math.PI) / 180);
            return pt(24, 24, r, a).join(' ');
          })
          .join('L') +
        'Z',
      3.6,
      'teal',
    ) + earth(24, 24, 9.5),

  // ---- sky kinds ----
  'kind:placement':
    shape(`M24 24L${pt(24, 24, 15.5, -100)}A15.5 15.5 0 0 1 ${pt(24, 24, 15.5, -40)}Z`, 'amber') +
    ring(24, 24, 18, 4.4, 'gold') +
    ball(24, 24, 4, 'ivory') +
    orb(...pt(24, 24, 18, -70), 5.5, 'azure'),
  'kind:sidereal-placement': ring(24, 24, 18, 4, 'indigo') + shape(spark(24, 24, 14, 0.2), 'ivory') + ball(...pt(24, 24, 18, -45), 5.5, 'azure'),
  'kind:dignity':
    shape('M6 15L15 23 24 9 33 23 42 15 38.5 35H9.5Z', 'gold') +
    shape(box(8, 34, 32, 8, 2), 'steel') +
    orb(24, 38, 2.4, 'gold') +
    orb(6.5, 14, 3.6, 'ember') +
    orb(24, 8, 4.2, 'ember') +
    orb(41.5, 14, 3.6, 'ember'),
  'kind:solar-hour':
    shape(ell(26, 39, 19, 5.5), 'teal') +
    `<path d="M24 38.5L43 41.5L40 36.5Z" fill="~teal.4"/>` +
    shape('M17 39L19.5 13L24 6L28.5 13L31 39Z', 'gold') +
    `<path d="M24 6L28.5 13L31 39H24Z" fill="~gold.4" opacity=".4"/>` +
    sun(9, 11, 4.8),
  'kind:decan': shape(box(5, 12, 11, 28, 3), 'indigo') + shape(box(32, 12, 11, 28, 3), 'indigo') + shape(box(18.5, 6, 11, 36, 3), 'gold') + ball(24, 14.5, 3, 'amber'),
  'kind:fixed-star': shape(spark(22, 26, 21, 0.15), 'ivory') + ball(22, 26, 3.8, 'gold') + shape(spark(39, 10, 8, 0.17), 'azure'),
  'kind:retrograde': tube('M15 15H27a11 11 0 0 1 0 22H11', 5.5, 'ember') + head(12, 15, 180, 10, 'ember') + ball(11, 37, 5, 'amber'),
  'kind:slow-motion': ball(6.5, 24, 3, 'indigo') + ball(13.5, 24, 5, 'indigo') + ball(21, 24, 7.5, 'violet') + ball(31, 24, 12.5, 'violet'),
  'kind:station': orb(24, 24, 18, 'ember', 'x') + ring(24, 24, 18.5, 4, 'steel') + shape(box(16.5, 16, 5.5, 16, 1.6), 'ivory') + shape(box(26, 16, 5.5, 16, 1.6), 'ivory'),
  'kind:retrograde-count':
    tube('M18 11H30a8 8 0 0 1 0 16H22', 4.6, 'ember') + head(14.5, 11, 180, 8.5, 'ember') + orb(10, 39, 4.8, 'ember') + orb(24, 39, 4.8, 'amber') + orb(38, 39, 4.8, 'gold'),
  'kind:sky-aspect': tube('M24 10L9 37H39Z', 3.2, 'steel') + orb(24, 10, 6.5, 'amber') + orb(9, 37, 6.5, 'azure') + orb(39, 37, 6.5, 'rose'),
  'kind:transit-aspect':
    ring(19, 29, 14, 4, 'gold') + `<path d="M34 10L40 15L20 31L17 27.5Z" fill="~azure.1" opacity=".55"/>` + ball(19, 29, 5, 'ivory') + ball(38, 11, 7, 'azure'),
  'kind:lunar-phase': ball(24, 24, 19, 'night') + shape('M24 5A19 19 0 0 1 24 43A9.5 19 0 0 0 24 5Z', 'ivory'),
  'kind:lunar-distance': tube(ell(24, 24, 20, 12.5, -18), 2.8, 'steel') + earth(17.5, 26, 6) + orb(42, 18, 5, 'ivory'),
  'kind:photoperiod': tube(arc(24, 36, 18, 180, 360), 3.6, 'gold') + sun(24, 18, 7) + tube('M4 37H44', 4.4, 'teal'),
  'kind:photoperiod-change': halfSun(18, 36, 11) + tube('M3.5 38H32', 4.4, 'teal') + tube('M39 39V18', 4.6, 'amber') + head(39, 14, -90, 9, 'amber'),
  'kind:day-phase': ball(24, 24, 19, 'night') + shape(arc(24, 24, 19, 135, 315) + 'Z', 'amber') + orb(17, 17, 4.8, 'ivory') + moon(31.5, 31, 5.5, -35),
  'kind:eclipse': orb(24, 24, 20, 'amber', 'x') + `<circle cx="24" cy="24" r="15" fill="#0b0c14"/>` + ring(24, 24, 16, 2.6, 'sun') + shape(spark(37, 11, 9, 0.2), 'ivory'),
  'kind:solar-term':
    shape('M9 39C5 19 17 6 42 6C43 29 30 43 9 39Z', 'leaf') +
    `<path d="M6 43C14 30 24 20 34 14" fill="none" stroke="~leaf.4" stroke-width="2.6" stroke-linecap="round"/>`,
  'kind:organ-clock': ball(24, 24, 17, 'night') + ring(24, 24, 18.5, 4.4, 'gold') + heart(24, 25, 8.5, 'ember'),
  'kind:ganzhi':
    shape(box(5, 5, 18, 18, 3.5), 'gold') + shape(box(25.5, 25.5, 18, 18, 3.5), 'gold') + shape(box(25.5, 5, 18, 18, 3.5), 'ember') + shape(box(5, 25.5, 18, 18, 3.5), 'teal'),
  'kind:hd-gate': shape(hex(24, 24, 21), 'violet') + tube('M14.5 16H33.5M14.5 24H20M28 24H33.5M14.5 32H33.5', 4, 'ivory'),
  'kind:planetary-hour': ball(24, 24, 18, 'night') + shape(`M24 24V6A18 18 0 0 1 ${pt(24, 24, 18, 0)}Z`, 'amber') + ring(24, 24, 18.5, 4, 'gold') + ball(24, 24, 7, 'azure'),
  'kind:lunar-mansion': shape('M24 4L44 21H39V43H9V21H4Z', 'ivory') + `<path d="${crescent(24, 28, 9.5, -35)}" fill="~indigo.3"/>`,
  'kind:nakshatra': moon(19, 28, 16, -35) + shape(spark(36, 13, 11.5, 0.18), 'azure'),
  'kind:jing-cycle': ball(24, 24, 17, 'night') + ring(24, 24, 18.5, 4.4, 'teal') + `<path d="M24 11C29 19 33 23 33 28A9 9 0 0 1 15 28C15 23 19 19 24 11Z" fill="~azure.1"/>`,
  'kind:septennial': range(7)
    .map((i) => orb(...pt(24, 24, 16.5, -90 + (i * 360) / 7), i ? 4.6 : 6.2, i ? (['violet', 'indigo', 'azure', 'teal', 'leaf', 'gold'] as const)[i - 1] : 'amber'))
    .join(''),
  'kind:profection': tube(arc(24, 24, 17, -60, 215), 5, 'gold') + head(...pt(24, 24, 17, 221), 300, 9.5, 'gold') + orb(24, 24, 6.6, 'amber'),
  'kind:dasha': shape(box(5, 28, 11, 15, 2.6), 'indigo') + shape(box(18.5, 17, 11, 26, 2.6), 'violet') + shape(box(32, 5, 11, 38, 2.6), 'rose'),
  'kind:illness-day': shape(
    'M19 5.5H29a2.5 2.5 0 0 1 2.5 2.5V16.5H40a2.5 2.5 0 0 1 2.5 2.5V29a2.5 2.5 0 0 1-2.5 2.5H31.5V40a2.5 2.5 0 0 1-2.5 2.5H19a2.5 2.5 0 0 1-2.5-2.5V31.5H8A2.5 2.5 0 0 1 5.5 29V19A2.5 2.5 0 0 1 8 16.5H16.5V8A2.5 2.5 0 0 1 19 5.5Z',
    'ember',
  ),
  'kind:decumbiture-moon': moon(20, 21, 16.5, -35) + shape('M30 26H36V31.5H41.5V37.5H36V43H30V37.5H24.5V31.5H30Z', 'ember'),
  'kind:solar-wind': sun(12, 24, 8) + tube('M27 13C31 8 36 18 43 12', 4, 'ember') + tube('M27 24C31 19 36 29 43 24', 4, 'amber') + tube('M27 35C31 30 36 40 43 35', 4, 'ember'),
  'kind:imf-bz':
    tube('M9 15C4 21 4 27 9 33M39 15C44 21 44 27 39 33', 3.4, 'steel') +
    tube('M24 15V24', 5.4, 'azure') +
    tube('M24 24V33', 5.4, 'ember') +
    head(24, 11, -90, 10, 'azure') +
    head(24, 37, 90, 10, 'ember'),
  'kind:xray-flare': sun(19, 28, 12) + bolt(36, 15, 1.35, 'gold'),
  'kind:air-quality': shape(cloud(23, 24, 1.15), 'steel') + orb(15, 23, 4.2, 'amber') + orb(27, 19, 5, 'leaf') + orb(34, 28, 3.6, 'gold') + orb(23, 30, 3, 'ember'),
  'kind:pollen':
    range(6)
      .map((i) => turn(i * 60, `<ellipse cx="24" cy="11.5" rx="6.6" ry="8" fill="url(#~gold.l)" stroke="${INK}" stroke-width="1.8" paint-order="stroke" filter="url(#~gold.y)"/>`))
      .join('') + ball(24, 24, 7.5, 'ember'),
  'kind:uv':
    sun(24, 12, 7.5) + tube('M10 29V41M24 29V41M38 29V41', 5, 'violet') + head(10, 40, 90, 6.8, 'violet') + head(24, 40, 90, 6.8, 'violet') + head(38, 40, 90, 6.8, 'violet'),
  'kind:geomagnetic':
    tube('M12 9C16 3 32 3 36 9', 3, 'teal') +
    tube('M12 22V29a12 12 0 0 0 24 0V22', 8.6, 'ember', 'butt') +
    tube('M12 15V22', 8.6, 'ivory', 'butt') +
    tube('M36 15V22', 8.6, 'ivory', 'butt'),
  'kind:pressure': gauge(24, 24, 18, -45, 'azure'),
  'kind:pressure-change': gauge(19, 24, 14, -120, 'azure') + tube('M41 9V32', 4.6, 'ember') + head(41, 36, 90, 8.5, 'ember'),
  'kind:temperature': therm(24, 16),
  'kind:temperature-swing': therm(15, 18) + tube('M35 17V24', 5, 'ember') + tube('M35 24V33', 5, 'azure') + head(35, 12, -90, 9.5, 'ember') + head(35, 37, 90, 9.5, 'azure'),
  'kind:humidity': shape(drop(24, 29, 14), 'azure'),
  'kind:muggy': wavy(10, 'amber', 4.4, 6) + shape(drop(15, 33, 8.5), 'azure') + shape(drop(33.5, 37, 6), 'cyan'),
  'kind:dryness':
    shape(drop(24, 29, 14), 'steel') +
    `<path d="M25 13L20 22L27 27L21 34L25 43" fill="none" stroke="~steel.4" stroke-width="3" stroke-linejoin="round"/>` +
    tube('M7 42L41 8', 4.8, 'amber'),
  'kind:wind': wind('steel', 'azure') + tube('M5 35H19a4.5 4.5 0 1 1-4.5 4.5', 3.6, 'steel'),
  'kind:schumann': wavy(13, 'cyan', 4, 7) + wavy(25, 'teal', 5, 7) + wavy(37, 'leaf', 4, 7),
  'kind:cluster': ring(24, 24, 19, 3.6, 'ember') + ball(17, 17.5, 6, 'ember') + ball(31.5, 20.5, 6, 'gold') + ball(21.5, 32, 6, 'violet'),

  // ---- 3D overlays ----
  'overlay:nodes':
    tube('M24 8L10 24L24 41L38 24Z M24 8V41', 2.8, 'steel') +
    ball(24, 8, 5.5, 'cyan') +
    ball(10, 24, 5.5, 'cyan') +
    ball(38, 24, 5.5, 'cyan') +
    ball(24, 41, 5.5, 'cyan') +
    ball(24, 24, 4.5, 'gold'),
  'overlay:influences':
    `<path d="M8 14Q30 14 36 38L41 35Q36 8 12 6Z" fill="~amber.1" opacity=".5"/>` +
    tube('M12 12Q33 13 38 37', 4, 'amber') +
    orb(11, 11, 7.5, 'amber') +
    orb(38.5, 38.5, 4.6, 'cyan'),
  'overlay:horizon':
    shape(ell(24, 33, 20.5, 8.5), 'teal') +
    well(ell(24, 33, 14, 5), 'teal') +
    tube(arc(24, 33, 19, 180, 360), 3, 'steel') +
    ball(24, 32, 3.6, 'ivory') +
    sun(...pt(24, 33, 19, -52), 5.2),
  'overlay:ecliptic': tube(ell(24, 24, 20.5, 9, -30), 4, 'gold') + ball(24, 24, 6.5, 'azure') + ball(40.5, 13.5, 5.5, 'sun'),
  'overlay:stars': shape(spark(18, 20, 16, 0.17), 'ivory') + shape(spark(36, 35, 10, 0.18), 'cyan') + shape(spark(38, 10, 6.5, 0.2), 'gold'),
  'overlay:constellations': tube('M8 38L18 18L32 25L41 8', 3, 'steel') + orb(8, 38, 5, 'cyan') + orb(18, 18, 6, 'ivory') + orb(32, 25, 5, 'cyan') + orb(41, 8, 5, 'gold'),
  'overlay:equator':
    orb(24, 24, 17, 'azure', 'x') +
    `<path d="M24 7C16 14 16 34 24 41M24 7C32 14 32 34 24 41" fill="none" stroke="${INK}" stroke-width="1.2" opacity=".6"/>` +
    tube('M5 24A19 7 0 0 0 43 24', 4.4, 'gold') +
    tube('M24 3V7M24 41V45', 3, 'steel'),
  'overlay:atmosphere': ball(24, 24, 11, 'azure') + ring(24, 24, 18, 4, 'cyan'),
  'overlay:trails': tube('M6 36Q14 10 36 14', 4, 'amber') + ball(37, 15, 7.5, 'ember'),
  'overlay:aspects': tube('M10 36Q24 2 38 36', 3.4, 'gold') + ball(10, 36, 6.5, 'azure') + ball(38, 36, 6.5, 'ember'),
  'overlay:zodiac': ring(24, 24, 19, 5, 'gold') + shape(spark(24, 24, 12, 0.2), 'ivory'),
  'overlay:resonance': ring(24, 24, 20, 2.6, 'teal') + ring(24, 24, 13, 2.8, 'cyan') + ball(24, 24, 6, 'azure'),
  'overlay:magnetic': ball(24, 24, 9, 'azure') + tube('M24 15C10 2 2 16 4 24S10 46 24 33', 3, 'teal') + tube('M24 15C38 2 46 16 44 24S38 46 24 33', 3, 'violet'),
  'overlay:light': halfSun(24, 32, 12) + tube('M4 33H44', 3.4, 'steel') + tube(arc(24, 32, 19, 190, 350), 2.6, 'gold'),
  'overlay:weather': wind('azure', 'steel'),
  'overlay:clock': clock(24, 24, 19, 'gold', 0, 120),
  'overlay:hd': shape(hex(24, 24, 21), 'violet') + well(hex(24, 24, 16), 'violet') + shape('M24 11L31 21H17Z', 'gold') + shape('M24 22.5L31 29.5 24 36.5 17 29.5Z', 'amber'),
});

const drawn = new WeakMap<Tune, { glyphs: Record<string, string>; urls: Map<string, string> }>();
function current() {
  const t = tune();
  let d = drawn.get(t);
  if (!d) drawn.set(t, (d = { glyphs: glyphs(), urls: new Map() }));
  return d;
}

export const glyphKeys = () => Object.keys(current().glyphs);

/** The glyph as the address of an SVG image, for an `<img>` or `drawSvg`. */
export function glyphUrl(key: string): string {
  const { glyphs: all, urls } = current();
  let url = urls.get(key);
  if (!url) urls.set(key, (url = svgUrl(icon(all[key] ?? ring(24, 24, 18, 4.4, 'steel') + ball(24, 24, 5, 'gold')))));
  return url;
}
