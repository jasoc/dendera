/**
 * The pictures of the person in the 3D. Swapping a drawing = its file in `public/` and the numbers here.
 *
 * `rows` pins the upright 1.8 m body to the picture: [height in metres, pixel row, pixel column of x = −0.1 m, pixel column
 * of x = +0.1 m]; between two rows everything is interpolated. `points` places single nodes by pixel where that is not enough.
 */
export interface FigureSpec {
  file: string;
  width: number;
  height: number;
  /** Pixels per metre, and the pixel column and row that are x = 0 and y = 0. */
  ppm: number;
  axis: number;
  ground: number;
  rows: [number, number, number, number][];
  points?: Record<string, [number, number]>;
  /** i18n key of the credit the licence asks for. */
  credit: string;
}

export type Sex = 'female' | 'male' | 'intersex';

/** After Vesalius, Epitome (ed. N. Fontanus, Amsterdam 1642); Wellcome Collection L0048811, CC BY 4.0; cut out and coloured. */
const MAN: FigureSpec = {
  file: 'figure-man.webp', width: 1004, height: 2000, ppm: 1086, axis: 560, ground: 1970, credit: 'figure.vesalius',
  rows: [[0, 1960, 340, 625], [0.05, 1920, 345, 625], [0.25, 1600, 380, 610], [0.48, 1400, 375, 640], [0.72, 1180, 420, 690], [0.86, 1000, 490, 680],
    [0.98, 830, 475, 685], [1.12, 690, 465, 680], [1.26, 560, 450, 680], [1.3, 500, 450, 680], [1.47, 345, 490, 690], [1.56, 245, 510, 690],
    [1.65, 175, 540, 720], [1.68, 110, 510, 700], [1.8, 15, 510, 700], [2, -200, 510, 700]],
  points: { shoulders: [775, 380], ears: [510, 108] },
};

export const WOMAN: FigureSpec = {
  file: 'figure-woman.webp', width: 875, height: 2000, ppm: 1086, axis: 320, ground: 1970, credit: 'figure.vesalius',
  rows: [[0, 1960, 275, 460], [0.05, 1925, 275, 455], [0.25, 1600, 260, 430], [0.48, 1400, 255, 380], [0.72, 1170, 220, 400], [0.86, 1000, 225, 405],
    [0.98, 850, 215, 390], [1.12, 690, 215, 385], [1.26, 560, 225, 405], [1.3, 510, 230, 410], [1.47, 310, 235, 385], [1.56, 215, 140, 290],
    [1.65, 148, 150, 290], [1.68, 100, 180, 340], [1.8, 15, 180, 340], [2, -200, 200, 360]],
  points: { shoulders: [530, 385], ears: [330, 150] },
};

/** An intersex person is shown with the female picture. No sex (a profile older than the field): no picture, never a guess. */
export function figureFor(sex: Sex | null | undefined): FigureSpec | null {
  return sex === 'male' ? MAN : sex ? WOMAN : null;
}

/** A place on the upright symmetric body → that place on the picture, in metres. */
export function onFigure(f: FigureSpec, x: number, y: number, id?: string): [number, number] {
  const point = id ? f.points?.[id] : undefined;
  if (point) return [(point[0] - f.axis) / f.ppm, (f.ground - point[1]) / f.ppm];
  const i = Math.max(1, f.rows.findIndex(([h]) => h >= y));
  const [a, b] = [f.rows[i - 1], f.rows[i]];
  const t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
  const [row, left, right] = [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * t);
  const col = (left + right) / 2 + (x / 0.2) * (right - left);
  return [(col - f.axis) / f.ppm, (f.ground - row) / f.ppm];
}
