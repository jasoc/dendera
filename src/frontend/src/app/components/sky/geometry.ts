import * as THREE from 'three';

export const D = Math.PI / 180;
/** Radius of the celestial sphere around the person (the person is ~1.9 tall, standing at the origin). */
export const SR = 4.2;
export const CENTER = new THREE.Vector3(0, 1, 0);
export const ORIGIN = new THREE.Vector3();

/**
 * The compact solar system: true heliocentric directions, distances by rank (one ring per planet), so the whole system
 * fits a phone screen and Neptune stays where it is relative to Pluto.
 */
export const RANK: Record<string, number> = { mercury: 1, venus: 2, earth: 3, mars: 4, jupiter: 5, saturn: 6, uranus: 7, neptune: 8, pluto: 9 };
export const RING = 0.62;
/** Each orbit's inclination to the ecliptic and the longitude of its ascending node, in degrees (J2000). */
export const ORBIT: Record<string, [number, number]> = {
  mercury: [7.0, 48.3], venus: [3.39, 76.7], earth: [0, 0], mars: [1.85, 49.6], jupiter: [1.3, 100.5], saturn: [2.49, 113.7],
  uranus: [0.77, 74.0], neptune: [1.77, 131.8], pluto: [17.16, 110.3],
};
/** Ecliptic latitudes as they are (any exaggeration makes Pluto's 17° orbit take over the picture). */
export const LAT_GAIN = 1;


/** The moment's frame at the person's place: from sky coordinates to points on the sphere around them. */
export class SkyFrame {
  lst = 0;
  lat = 45;
  eps = 23.44;

  /** Azimuth (from north, clockwise) and altitude in degrees → a point on the sphere. North is −z, east +x. */
  dir(az: number, alt: number, r = SR): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(az * D) * Math.cos(alt * D) * r, Math.sin(alt * D) * r, -Math.cos(az * D) * Math.cos(alt * D) * r).add(CENTER);
  }

  /** Equatorial (RA, Dec in degrees) → azimuth/altitude. */
  equToHor(ra: number, dec: number): { az: number; alt: number } {
    const { lst, lat } = this;
    const h = (lst - ra) * D;
    const phi = lat * D;
    const d = dec * D;
    const alt = Math.asin(Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(h));
    const az = Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(phi) - Math.tan(d) * Math.cos(phi)) + Math.PI;
    return { az: az / D, alt: alt / D };
  }

  /** Ecliptic (longitude, latitude) → equatorial → horizontal. */
  eclToHor(lon: number, lat = 0): { az: number; alt: number } {
    const e = this.eps * D;
    const l = lon * D;
    const b = lat * D;
    const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
    const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
    return this.equToHor(ra / D, dec / D);
  }

  eclPoint(lon: number, lat = 0, r = SR): THREE.Vector3 {
    const h = this.eclToHor(lon, lat);
    return this.dir(h.az, h.alt, r);
  }
}

/** A heliocentric ecliptic vector (AU) → the compact solar system: its true direction, its rank as distance. */
export function compact(body: string, x: number, y: number, z: number): THREE.Vector3 {
  const r = RING * (RANK[body] ?? 3);
  const lon = Math.atan2(y, x);
  const lat = Math.atan2(z, Math.hypot(x, y)) * LAT_GAIN;
  return new THREE.Vector3(Math.cos(lon) * Math.cos(lat) * r, Math.sin(lat) * r, -Math.sin(lon) * Math.cos(lat) * r);
}
