import * as THREE from 'three';

/** The universe's own light: a very faint tint, a soft band along the Milky Way and two wide clouds. */
export function nebula(): THREE.Mesh {
  const axis = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), 1.05);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 32), new THREE.ShaderMaterial({
    uniforms: { axis: { value: axis } },
    vertexShader: 'varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 axis; varying vec3 vD;
      void main() {
        vec3 d = normalize(vD);
        float h = dot(d, axis);
        float band = exp(-h * h * 14.0);
        float knots = 0.65 + 0.35 * sin(d.x * 5.0 + sin(d.z * 4.0) * 2.0) * sin(d.y * 6.0 + d.x * 3.0);
        float a = pow(max(dot(d, normalize(vec3(-0.6, 0.35, -0.7))), 0.0), 3.0);
        float b = pow(max(dot(d, normalize(vec3(0.75, -0.2, 0.55))), 0.0), 3.0);
        vec3 c = vec3(0.17, 0.10, 0.09) * band * knots * 0.6 + vec3(0.36, 0.03, 0.05) * b * 0.85 + vec3(0.20, 0.04, 0.22) * a * 0.6 + vec3(0.30, 0.13, 0.02) * pow(max(dot(d, normalize(vec3(0.2, -0.7, -0.6))), 0.0), 5.0) * 0.7 + vec3(0.02, 0.17, 0.13) * pow(max(dot(d, normalize(vec3(-0.3, 0.8, 0.5))), 0.0), 6.0) * 0.6;
        float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        gl_FragColor = vec4(c + grain / 255.0, 1.0);
      }`,
    side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  }));
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

/** A faint universe far behind everything: stars and a soft band like the Milky Way. */
export function universe(): THREE.Points {
  const pos: number[] = [];
  const col: number[] = [];
  let seed = 23;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 6000; i++) {
    const band = i < 2500;
    const a = rnd() * Math.PI * 2;
    const y = band ? (rnd() - 0.5) * 0.25 : rnd() * 2 - 1;
    const r = 900 + rnd() * 300;
    const c = Math.sqrt(1 - y * y);
    const v = new THREE.Vector3(Math.cos(a) * c, y, Math.sin(a) * c).applyAxisAngle(new THREE.Vector3(1, 0, 0), 1.05).multiplyScalar(r);
    pos.push(v.x, v.y, v.z);
    const b = 0.35 + rnd() * 0.65;
    col.push(b * 0.8, b * 0.9, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ size: 1.2, vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false, sizeAttenuation: false }));
}
