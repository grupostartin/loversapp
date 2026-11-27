// Cena 3D da flecha da abertura. Carregada só quando a abertura aparece, para o three.js
// não pesar nas outras páginas.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { ARROW_LENGTH, ARROW_TAIL, ARROW_TIP } from "./arrowShape";
import { createCupidArrow } from "./cupidArrow";

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

export interface Landing {
  x: number;
  y: number;
  angle: number;
  length: number;
}

/** Lança erro quando o aparelho não tem WebGL. */
export function createSplashScene(host: Element, width: number, height: number, landing: () => Landing | null) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  // No celular, menos pixels por quadro: a flecha está sempre em movimento e não se nota.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, width <= 860 ? 1.5 : 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 80);
  camera.position.z = 12;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = environment;
  scene.environmentIntensity = 0.75;
  const key = new THREE.PointLight(0xffffff, 90);
  key.position.set(-2, 3, 5);
  const rim = new THREE.PointLight(0xff2030, 120);
  rim.position.set(3, -3, 3);
  scene.add(key, rim);

  const arrow = createCupidArrow();
  scene.add(arrow);

  // Rastro de faíscas atrás da flecha.
  const sparks = 140;
  const seeds = Array.from({ length: sparks }, () => [Math.random(), Math.random() - 0.5, Math.random() - 0.5]);
  const trailGeometry = new THREE.BufferGeometry();
  trailGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(sparks * 3), 3));
  const trail = new THREE.Points(
    trailGeometry,
    new THREE.PointsMaterial({
      color: 0xffc9a8,
      size: 0.065,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  trail.frustumCulled = false;
  scene.add(trail);

  const worldHeight = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const worldWidth = worldHeight * camera.aspect;
  const scale = Math.min(1.05, Math.max(0.5, worldWidth / 8.5));
  arrow.scale.setScalar(scale);
  const setHeart = arrow.userData.setHeartScale as (scale: number) => void;

  return {
    /** land: 0 = voando no meio da tela, 1 = pousada no arco do cupido. */
    move(tipX: number, tipY: number, time: number, land: number) {
      const target = landing();
      const t = smooth(land);
      const tipWorldX = (tipX / width - 0.5) * worldWidth;
      const tipWorldY = -(tipY / height - 0.5) * worldHeight + Math.sin(time / 130) * 0.04 * (1 - t);
      // Ao pousar: do tamanho de voo para o tamanho da flecha no arco, e inclinada como ela.
      const finalScale = target ? (target.length * worldWidth) / width / ARROW_LENGTH : scale;
      const size = lerp(scale, finalScale, t);
      const turn = lerp(0.025, target ? -target.angle : 0.025, t);
      arrow.scale.setScalar(size);
      arrow.rotation.set(lerp(Math.sin(time / 260) * 0.85, 0.2, t), lerp(-0.16, 0, t), turn);
      arrow.position.set(tipWorldX - Math.cos(turn) * ARROW_TIP * size, tipWorldY - Math.sin(turn) * ARROW_TIP * size, 0);
      setHeart(lerp(0.5, 0.26, t));

      const positions = trailGeometry.attributes.position as THREE.BufferAttribute;
      const tail = tipWorldX - (ARROW_TIP - ARROW_TAIL) * size;
      seeds.forEach(([along, up, depth], i) => {
        const age = (along + time / 700) % 1;
        positions.setXYZ(i, tail + 1.2 * size - age * 5 * size, tipWorldY + up * age * 1.5 * size, depth * age);
      });
      positions.needsUpdate = true;
      (trail.material as THREE.PointsMaterial).opacity = 0.9 * (1 - t);
      renderer.render(scene, camera);
    },
    dispose() {
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
          object.geometry.dispose();
          (object.material as THREE.Material).dispose();
        }
      });
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
