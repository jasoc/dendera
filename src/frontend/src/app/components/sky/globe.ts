import * as THREE from 'three';
import { discRadius, iconTexture } from '../../core/sky-icons';

/**
 * The Earth as a ball, for the personal sky: the same clay picture seen from above, laid on the sphere. It is part of the
 * world, so it turns with the sky while the person floats over it.
 */
export function globe(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 40), new THREE.ShaderMaterial({
    uniforms: { map: { value: iconTexture('earth') }, disc: { value: discRadius('earth') * 0.97 }, alpha: { value: 1 } },
    vertexShader: 'varying vec3 vO; varying vec3 vV; void main() { vO = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform sampler2D map; uniform float disc; uniform float alpha; varying vec3 vO; varying vec3 vV;
      void main() {
        vec3 c = texture2D(map, vec2(0.5 + vO.x * disc, 0.5 - vO.z * disc)).rgb;
        float facing = clamp(vV.z, 0.0, 1.0);
        c *= 0.72 + 0.28 * smoothstep(-0.6, 0.9, vO.y);
        c += vec3(0.25, 0.5, 0.9) * pow(1.0 - facing, 3.0) * 0.5;
        gl_FragColor = vec4(c, alpha);
        #include <colorspace_fragment>
      }`,
    transparent: true,
  }));
  m.renderOrder = 0;
  return m;
}
