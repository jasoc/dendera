/**
 * A small sky for the 3D: the brightest stars (J2000 right ascension and declination in degrees, visual magnitude)
 * and the lines of a few constellations everyone knows. Positions are J2000: precession moves them by well under a
 * degree in a lifetime, invisible at this scale.
 */
export const STARS: { name: string; ra: number; dec: number; mag: number }[] = [
  { name: 'Sirio', ra: 101.29, dec: -16.72, mag: -1.46 }, { name: 'Canopo', ra: 95.99, dec: -52.7, mag: -0.74 },
  { name: 'Arturo', ra: 213.92, dec: 19.18, mag: -0.05 }, { name: 'Vega', ra: 279.23, dec: 38.78, mag: 0.03 },
  { name: 'Capella', ra: 79.17, dec: 45.99, mag: 0.08 }, { name: 'Rigel', ra: 78.63, dec: -8.2, mag: 0.13 },
  { name: 'Procione', ra: 114.83, dec: 5.22, mag: 0.34 }, { name: 'Betelgeuse', ra: 88.79, dec: 7.41, mag: 0.5 },
  { name: 'Achernar', ra: 24.43, dec: -57.24, mag: 0.46 }, { name: 'Altair', ra: 297.7, dec: 8.87, mag: 0.76 },
  { name: 'Aldebaran', ra: 68.98, dec: 16.51, mag: 0.86 }, { name: 'Antares', ra: 247.35, dec: -26.43, mag: 0.96 },
  { name: 'Spica', ra: 201.3, dec: -11.16, mag: 0.97 }, { name: 'Polluce', ra: 116.33, dec: 28.03, mag: 1.14 },
  { name: 'Fomalhaut', ra: 344.41, dec: -29.62, mag: 1.16 }, { name: 'Deneb', ra: 310.36, dec: 45.28, mag: 1.25 },
  { name: 'Regolo', ra: 152.09, dec: 11.97, mag: 1.35 }, { name: 'Castore', ra: 113.65, dec: 31.89, mag: 1.58 },
  { name: 'Shaula', ra: 263.4, dec: -37.1, mag: 1.62 }, { name: 'Bellatrix', ra: 81.28, dec: 6.35, mag: 1.64 },
  { name: 'Alnilam', ra: 84.05, dec: -1.2, mag: 1.69 }, { name: 'Alnitak', ra: 85.19, dec: -1.94, mag: 1.77 },
  { name: 'Alioth', ra: 193.51, dec: 55.96, mag: 1.77 }, { name: 'Dubhe', ra: 165.93, dec: 61.75, mag: 1.79 },
  { name: 'Mirfak', ra: 51.08, dec: 49.86, mag: 1.79 }, { name: 'Alkaid', ra: 206.89, dec: 49.31, mag: 1.86 },
  { name: 'Polare', ra: 37.95, dec: 89.26, mag: 1.98 }, { name: 'Hamal', ra: 31.79, dec: 23.46, mag: 2.0 },
  { name: 'Nunki', ra: 283.82, dec: -26.3, mag: 2.05 }, { name: 'Alpheratz', ra: 2.1, dec: 29.09, mag: 2.06 },
  { name: 'Mizar', ra: 200.98, dec: 54.93, mag: 2.23 }, { name: 'Mintaka', ra: 83.0, dec: -0.3, mag: 2.23 },
  { name: 'Algieba', ra: 154.99, dec: 19.84, mag: 2.28 }, { name: 'Alphecca', ra: 233.67, dec: 26.71, mag: 2.23 },
  { name: 'Merak', ra: 165.46, dec: 56.38, mag: 2.37 }, { name: 'Scheat', ra: 345.94, dec: 28.08, mag: 2.42 },
  { name: 'Markab', ra: 346.19, dec: 15.21, mag: 2.48 }, { name: 'Phecda', ra: 178.46, dec: 53.69, mag: 2.44 },
  { name: 'Denebola', ra: 177.26, dec: 14.57, mag: 2.13 }, { name: 'Algol', ra: 47.04, dec: 40.96, mag: 2.12 },
  { name: 'Algenib', ra: 3.31, dec: 15.18, mag: 2.83 }, { name: 'Megrez', ra: 183.86, dec: 57.03, mag: 3.31 },
  { name: 'Alcione', ra: 56.87, dec: 24.11, mag: 2.87 }, { name: 'Saiph', ra: 86.94, dec: -9.67, mag: 2.09 },
  { name: 'Sadalmelik', ra: 331.45, dec: -0.32, mag: 2.95 }, { name: 'Deneb Algedi', ra: 326.76, dec: -16.13, mag: 2.87 },
];

export const CONSTELLATION_LINES: [string, string][] = [
  // Orion
  ['Betelgeuse', 'Bellatrix'], ['Bellatrix', 'Mintaka'], ['Mintaka', 'Alnilam'], ['Alnilam', 'Alnitak'], ['Betelgeuse', 'Alnitak'],
  ['Alnitak', 'Saiph'], ['Mintaka', 'Rigel'],
  // The Plough (Ursa Major)
  ['Dubhe', 'Merak'], ['Merak', 'Phecda'], ['Phecda', 'Megrez'], ['Megrez', 'Dubhe'], ['Megrez', 'Alioth'], ['Alioth', 'Mizar'], ['Mizar', 'Alkaid'],
  // Square of Pegasus
  ['Alpheratz', 'Scheat'], ['Scheat', 'Markab'], ['Markab', 'Algenib'], ['Algenib', 'Alpheratz'],
  // Leo
  ['Regolo', 'Algieba'], ['Algieba', 'Denebola'], ['Denebola', 'Regolo'],
  // Summer triangle, Gemini, Scorpius
  ['Vega', 'Deneb'], ['Deneb', 'Altair'], ['Altair', 'Vega'], ['Castore', 'Polluce'], ['Antares', 'Shaula'],
];
