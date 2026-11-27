// Nuvens desenhadas por shader, iluminadas de cima em tons de vermelho.
import * as THREE from "three";

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

const cloudShader = `
  uniform float uTime;
  uniform float uAspect;
  uniform float uFront;
  varying vec2 vUv;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float sum = 0.0, amp = 0.55;
    mat2 turn = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 6; i++) {
      sum += amp * noise(p);
      p = turn * p;
      amp *= 0.5;
    }
    return sum / 1.07;
  }
  float density(vec2 p) {
    float drift = uTime * 0.018;
    vec2 warp = vec2(fbm(p * 1.3 + drift), fbm(p * 1.3 + 7.3 - drift));
    return fbm(p + warp * 0.75 + vec2(drift * 1.6, 0.0));
  }

  void main() {
    vec2 uv = vUv;
    vec2 p = vec2(uv.x * max(uAspect, 0.75), uv.y) * 2.6 + vec2(uFront * 11.0, uFront * 3.0);
    float d = density(p);
    // Luz vinda de cima: compara com a densidade um pouco acima e à esquerda.
    float lit = clamp((d - density(p + vec2(-0.07, 0.13))) * 3.6 + 0.36, 0.0, 1.0);

    float bottom = smoothstep(0.62, 0.02, uv.y);
    float sides = smoothstep(0.16, 0.54, abs(uv.x - 0.5));
    float calm = 1.0 - smoothstep(0.1, 0.42, length((uv - vec2(0.5, 0.64)) * vec2(1.0, 1.35)));
    float cover = d + bottom * 0.3 + sides * 0.13 - calm * 0.2;

    vec3 shadow = vec3(0.085, 0.008, 0.018);
    vec3 middle = vec3(0.45, 0.025, 0.065);
    vec3 light = vec3(0.98, 0.36, 0.39);
    vec3 color = mix(shadow, middle, smoothstep(0.08, 0.55, lit));
    color = mix(color, light, smoothstep(0.55, 1.0, lit));

    if (uFront < 0.5) {
      float alpha = smoothstep(0.56, 0.84, cover);
      float halo = 1.0 - smoothstep(0.0, 0.75, length((uv - vec2(0.5, 0.52)) * vec2(0.85, 1.1)));
      vec3 sky = mix(vec3(0.028, 0.012, 0.016), vec3(0.2, 0.014, 0.034), halo);
      // Escurece atrás do título para o texto ficar legível.
      color *= 1.0 - calm * 0.45;
      gl_FragColor = vec4(mix(sky, color, alpha), 1.0);
    } else {
      float band = smoothstep(0.34, 0.0, uv.y);
      float alpha = smoothstep(0.52, 0.86, d + band * 0.34) * band;
      // Funde a base com o fundo da próxima seção.
      float floorFade = smoothstep(0.13, 0.0, uv.y);
      color = mix(color * 0.85, vec3(0.039), floorFade);
      gl_FragColor = vec4(color, max(alpha * 0.94, floorFade));
    }
  }`;

const copyShader = `
  uniform sampler2D uMap;
  varying vec2 vUv;
  void main() { gl_FragColor = texture2D(uMap, vUv); }`;

/**
 * Uma camada de nuvens. Como são macias, são calculadas em baixa resolução
 * numa textura (bem mais leve) e depois esticadas na tela.
 */
export function createCloudLayer(front: boolean) {
  const uniforms = { uTime: { value: 0 }, uAspect: { value: 1 }, uFront: { value: front ? 1 : 0 } };
  const quad = new THREE.PlaneGeometry(2, 2);
  const source = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader: cloudShader });
  const offscreen = new THREE.Scene();
  offscreen.add(new THREE.Mesh(quad, source));
  const camera = new THREE.Camera();
  const target = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false });

  const material = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: target.texture } },
    vertexShader,
    fragmentShader: copyShader,
    transparent: front,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(quad, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = front ? 10 : -10;

  return {
    mesh,
    resize(width: number, height: number) {
      const scale = Math.min(0.6, 760 / Math.max(width, height));
      target.setSize(Math.max(2, Math.round(width * scale)), Math.max(2, Math.round(height * scale)));
      uniforms.uAspect.value = width / height;
    },
    update(renderer: THREE.WebGLRenderer, time: number) {
      uniforms.uTime.value = time;
      renderer.setRenderTarget(target);
      renderer.render(offscreen, camera);
      renderer.setRenderTarget(null);
    },
    dispose() {
      quad.dispose();
      source.dispose();
      material.dispose();
      target.dispose();
    },
  };
}
