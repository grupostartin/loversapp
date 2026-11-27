// Fotografa a flecha 3D uma única vez. Na rolagem só a imagem se move, o que é
// leve até em celular simples.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { ARROW_TAIL, ARROW_TIP, createCupidArrow } from "./cupidArrow";

const LEFT = ARROW_TAIL - 0.15;
const RIGHT = ARROW_TIP + 0.15;
const RATIO = 3.4;

/** Posição horizontal da ponta dentro da imagem (0 a 1). */
export const SPRITE_TIP = (ARROW_TIP - LEFT) / (RIGHT - LEFT);

export function renderArrowSprite(): string | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setSize(680, Math.round(680 / RATIO), false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const half = (RIGHT - LEFT) / 2;
  const camera = new THREE.OrthographicCamera(-half, half, half / RATIO, -half / RATIO, 0.1, 40);
  camera.position.set((LEFT + RIGHT) / 2, 0, 10);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = environment;
  const light = new THREE.DirectionalLight(0xffffff, 1.6);
  light.position.set(-2, 4, 5);
  scene.add(light);

  const arrow = createCupidArrow({ heartScale: 0.5, thickness: 1.9 });
  arrow.rotation.x = 0.28;
  scene.add(arrow);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL("image/png");

  scene.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    }
  });
  environment.dispose();
  pmrem.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return url;
}
