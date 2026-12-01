import * as THREE from 'three';
import { RING } from './geometry';
import { GroupLayer, SkyContext } from './layer';

const TALL = 0.085;
/** Scene units per second: minutes to cross the system. */
const SPEED = 0.022;
const REACH = RING * 9;

/** Nobody knows. A long inverted pyramid that wanders among the planets and does nothing. */
export class VisitorLayer extends GroupLayer {
  key = null;
  private ship?: THREE.Group;
  private hull?: THREE.ShaderMaterial;
  private readonly at = this.somewhere();
  private readonly goal = this.somewhere();
  private readonly way = this.goal.clone().sub(this.at).normalize();
  private readonly want = new THREE.Vector3();
  private last = 0;

  private somewhere(): THREE.Vector3 {
    const [a, r] = [Math.random() * Math.PI * 2, REACH * (0.2 + 0.8 * Math.random())];
    return new THREE.Vector3(Math.cos(a) * r, (Math.random() - 0.5) * 1.6, Math.sin(a) * r);
  }

  /** It is never built again: a new moment does not move it. */
  override build(_: SkyContext): void {
    if (this.ship) return;
    this.ship = new THREE.Group();
    this.hull = new THREE.ShaderMaterial({
      uniforms: { sun: { value: new THREE.Vector3() }, time: { value: 0 }, alpha: { value: 1 } },
      vertexShader: 'varying vec3 vN; varying vec3 vW; varying vec3 vO; void main() { vO = position; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform vec3 sun; uniform float time; uniform float alpha; varying vec3 vN; varying vec3 vW; varying vec3 vO;
        void main() {
          float lit = max(dot(normalize(vN), normalize(sun - vW)), 0.0);
          float seams = smoothstep(0.93, 1.0, abs(fract(vO.y * 130.0) * 2.0 - 1.0));
          float glow = seams * (0.35 + 0.65 * pow(0.5 + 0.5 * sin(vO.y * 90.0 + time * 0.9), 6.0));
          gl_FragColor = vec4(vec3(0.045, 0.05, 0.06) + vec3(0.42, 0.4, 0.36) * lit + vec3(1.0, 0.8, 0.4) * glow * 0.8, alpha);
        }`,
      transparent: true,
    });
    // The long body, point down, and a low cap above it.
    const body = new THREE.Mesh(new THREE.ConeGeometry(TALL * 0.2, TALL, 4, 1).toNonIndexed(), this.hull);
    body.geometry.computeVertexNormals();
    body.rotation.x = Math.PI;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(TALL * 0.2, TALL * 0.1, 4, 1).toNonIndexed(), this.hull);
    cap.geometry.computeVertexNormals();
    cap.position.y = TALL * 0.55;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry, 20), new THREE.LineBasicMaterial({ color: '#d9b45b', transparent: true, opacity: 0.55 }));
    edges.rotation.x = Math.PI;
    this.ship.add(body, cap, edges);
    this.ship.traverse((o) => (o.renderOrder = 4));
    this.group.add(this.ship);
  }

  protected draw(): void { /* see build */ }

  frame(c: SkyContext): void {
    if (!this.ship || !this.hull) return;
    const dt = Math.min(0.1, Math.max(0, c.time - this.last));
    this.last = c.time;
    if (this.at.distanceTo(this.goal) < 0.4) this.goal.copy(this.somewhere());
    this.way.lerp(this.want.subVectors(this.goal, this.at).normalize(), Math.min(1, dt * 0.08)).normalize();
    this.at.addScaledVector(this.way, SPEED * dt);
    const far = THREE.MathUtils.smoothstep(c.morph, 0.7, 1);
    this.ship.visible = far > 0.01;
    this.ship.position.copy(c.solarOrigin).add(this.at);
    this.ship.position.y += Math.sin(c.time * 0.2) * 0.01;
    this.ship.rotation.y = c.time * 0.05;
    this.ship.rotation.z = this.way.x * 0.08;
    this.hull.uniforms['time'].value = c.time;
    this.hull.uniforms['alpha'].value = far;
    (this.hull.uniforms['sun'].value as THREE.Vector3).copy(c.solarOrigin);
  }

  override dispose(): void {
    super.dispose();
    this.ship = undefined;
  }
}
