import * as THREE from 'three';

export const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 2.1) * 0.15; }`;

/** A square that shines: `vP` runs −1…1. Additive, soft, never in the depth buffer. */
export function shine(fragment: string, uniforms: Record<string, { value: unknown }>): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, alpha: { value: 1 }, ...uniforms },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float time; uniform float alpha; varying vec2 vP; ${NOISE} ${fragment}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}

const N = 40;
/** A band of light along a curve: `vUv.x` along, `vUv.y` across. */
export function band(fragment: string, uniforms: Record<string, { value: unknown }>): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((N + 1) * 6), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: N + 1 }, (_, i) => [i / N, 0, i / N, 1]).flat(), 2));
  g.setIndex(Array.from({ length: N }, (_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2]).flat());
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, alpha: { value: 1 }, ...uniforms },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float time; uniform float alpha; varying vec2 vUv; ${NOISE} ${fragment}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  m.frustumCulled = false;
  m.renderOrder = 1;
  return m;
}

/** Lays a band on a curve, facing the camera. */
export function lay(m: THREE.Mesh, at: (u: number, out: THREE.Vector3) => THREE.Vector3, width: (u: number) => number, camera: THREE.Camera): void {
  const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
  const [p, q, t, side] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    at(u, p);
    at(Math.min(1, u + 0.01), q);
    at(Math.max(0, u - 0.01), t);
    side.subVectors(q, t).cross(t.subVectors(camera.position, p)).normalize().multiplyScalar(width(u));
    pos.setXYZ(2 * i, p.x + side.x, p.y + side.y, p.z + side.z);
    pos.setXYZ(2 * i + 1, p.x - side.x, p.y - side.y, p.z - side.z);
  }
  pos.needsUpdate = true;
}

const view = new THREE.Vector3();
/** The radius in the scene of something drawn at a constant size on screen (`disc`: its share of the sprite). */
export function radiusOf(sprite: THREE.Sprite, disc: number, camera: THREE.Camera): number {
  view.copy(sprite.position).applyMatrix4(camera.matrixWorldInverse);
  return sprite.scale.x * disc * Math.max(0.01, -view.z);
}

/** A direction in the scene as it lies on the screen's plane. */
export function onScreen(dir: THREE.Vector3, camera: THREE.Camera, out: THREE.Vector3): THREE.Vector3 {
  return out.copy(dir).transformDirection(camera.matrixWorldInverse);
}
