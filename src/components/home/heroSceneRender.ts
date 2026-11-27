// Desenho 3D do fundo da hero (nuvens e nome). Carregado depois que a página aparece.
import * as THREE from "three";
import { createCloudLayer } from "./clouds";

function canvasTexture(width: number, height: number, paint: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d")!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Nome gigante e apagado que fica atrás da flecha. */
function watermarkTexture(narrow: boolean) {
  return canvasTexture(2048, 520, (context) => {
    // No celular o nome fica livre, acima do cupido, e por isso é mais forte.
    const gradient = context.createLinearGradient(0, 40, 0, 500);
    gradient.addColorStop(0, `rgba(255,255,255,${narrow ? 0.92 : 0.34})`);
    gradient.addColorStop(1, `rgba(255,255,255,${narrow ? 0.3 : 0})`);
    context.fillStyle = gradient;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = '600 440px "Inter Tight Variable", system-ui, sans-serif';
    context.letterSpacing = "-18px";
    context.fillText("loversapp", 1024, 280, 2010);
  });
}

/** Desenha a cena dentro do elemento e devolve a função que desfaz tudo. */
export function mountHeroScene(container: HTMLElement): () => void {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  } catch {
    return () => {}; // Sem WebGL a hero continua com o texto e o fundo em CSS.
  }
  const phone = window.matchMedia("(max-width: 860px)").matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.25 : 1.5));
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 80);
  camera.position.z = 14;
  const clouds = [createCloudLayer(false), createCloudLayer(true)];
  clouds.forEach((layer) => scene.add(layer.mesh));

  const wordMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  const word = new THREE.Mesh(new THREE.PlaneGeometry(1, 520 / 2048), wordMaterial);
  word.position.z = -3;
  scene.add(word);
  let alive = true;
  // Espera a fonte carregar antes de desenhar o texto no canvas.
  void document.fonts
    .load('600 100px "Inter Tight Variable"')
    .catch(() => {})
    .then(() => {
      if (!alive) return;
      wordMaterial.map = watermarkTexture(container.clientWidth <= 860);
      wordMaterial.needsUpdate = true;
      stale = true;
    });

  // Tamanho visível da cena a uma certa distância da câmera.
  const view = (z: number) => {
    const height = 2 * (camera.position.z - z) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    return { width: height * camera.aspect, height };
  };
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = container;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    clouds.forEach((layer) => layer.resize(width, height));

    // No celular o nome fica inteiro no topo, abaixo do menu; no computador, grande e embaixo.
    narrow = width <= 860;
    const far = view(word.position.z);
    const share = narrow ? 0.94 : 1.04;
    word.scale.setScalar(far.width * share);
    const wordHeight = width * share * (520 / 2048);
    word.position.y = far.height * (narrow ? 0.5 - (72 + wordHeight / 2) / height : -0.35);
    lastClouds = -1;
    stale = true;
  };
  let lastClouds = -1;
  let narrow = false;
  /** A cena mudou e precisa ser desenhada mesmo com a abertura na frente. */
  let stale = true;
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  const pointer = { x: 0 };
  const eased = { x: 0 };
  const move = (event: PointerEvent) => {
    pointer.x = event.clientX / window.innerWidth - 0.5;
  };
  window.addEventListener("pointermove", move, { passive: true });

  let frames = 0;
  const draw = (milliseconds: number) => {
    // Depois que a página cobre a hero, não há o que desenhar.
    if (window.scrollY > container.clientHeight * 1.15) return;
    // Enquanto a abertura cobre a tela, não gasta processamento com o que não aparece.
    const splash = document.querySelector<HTMLElement>(".splash");
    if (splash && !splash.dataset.open && !stale) return;
    const time = milliseconds / 1000;
    eased.x += (pointer.x - eased.x) * 0.05;

    // As nuvens andam devagar: basta recalcular de vez em quando.
    const cloudsDue = lastClouds < 0 || frames % (narrow ? 4 : 3) === 0;
    frames++;
    // No celular só as nuvens se mexem: nos outros quadros a imagem anterior continua válida.
    if (narrow && !cloudsDue && !stale) return;
    if (cloudsDue) {
      clouds.forEach((layer) => layer.update(renderer, time));
      lastClouds = time;
    }
    stale = false;
    // No celular o nome ocupa a largura toda: sem deslocamento lateral, para não cortar.
    word.position.x = narrow ? 0 : -eased.x * 0.5;
    renderer.render(scene, camera);
  };

  // A animação para quando a hero sai da tela, para poupar bateria.
  const visibility = new IntersectionObserver(([entry]) => {
    renderer.setAnimationLoop(entry.isIntersecting ? draw : null);
  });
  visibility.observe(container);

  return () => {
    alive = false;
    renderer.setAnimationLoop(null);
    observer.disconnect();
    visibility.disconnect();
    window.removeEventListener("pointermove", move);
    clouds.forEach((layer) => {
      scene.remove(layer.mesh);
      layer.dispose();
    });
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      }
    });
    wordMaterial.map?.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}
