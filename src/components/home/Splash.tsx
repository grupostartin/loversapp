"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { ARROW_TAIL, ARROW_TIP, createCupidArrow } from "./cupidArrow";
import { FILM } from "./heroFilm";

/** Avisa a página inicial que a abertura terminou (ou que começou a abrir). */
export const SPLASH_OPEN_EVENT = "la:splash-open";
/** A flecha pousou no arco do cupido: a imagem dele pode aparecer. */
export const SPLASH_LANDED_EVENT = "la:splash-landed";

// Tempos em milissegundos.
const FLIGHT_START = 650;
const FLIGHT_TIME = 1500;
const OPEN_START = 2050;
const OPEN_TIME = 850;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Comprimento da flecha 3D do encaixe na corda até a ponta, em unidades da cena. */
const ARROW_LENGTH = ARROW_TIP + 3.1;

/** Onde a flecha deve pousar: no arco do cupido da página inicial, se ele existir. */
function findLanding() {
  const film = document.querySelector<HTMLElement>(".hero-film");
  const box = film?.getBoundingClientRect();
  if (!box || box.width < 10) return null;
  const tip = { x: box.left + FILM.tip.x * box.width, y: box.top + FILM.tip.y * box.height };
  const nock = { x: box.left + FILM.nock.x * box.width, y: box.top + FILM.nock.y * box.height };
  return { ...tip, angle: Math.atan2(tip.y - nock.y, tip.x - nock.x), length: Math.hypot(tip.x - nock.x, tip.y - nock.y) };
}

// Vale enquanto a aba estiver aberta: voltar para a página inicial navegando não repete.
let alreadyPlayed = false;

const hasSplash = (pathname: string) => pathname === "/" || pathname.startsWith("/evento/");

/**
 * Abertura do site: a flecha do cupido cruza a tela, rasga o fundo ao meio
 * e as duas metades se afastam revelando a página.
 */
export function Splash() {
  const pathname = usePathname();
  // Aparece para quem entra pela página inicial ou direto por um evento (link de promotor).
  // Painéis, portaria e ingresso ficam de fora, para ninguém esperar na fila.
  const [visible, setVisible] = useState(
    () => !alreadyPlayed && hasSplash(pathname),
  );
  const root = useRef<HTMLDivElement>(null);
  const skip = useRef<() => void>(() => {});

  // Recarregar uma página com abertura começa do topo: o navegador não deve devolver a rolagem antiga.
  useEffect(() => {
    const leave = () => {
      if (hasSplash(window.location.pathname)) history.scrollRestoration = "manual";
    };
    const back = () => {
      history.scrollRestoration = "auto";
    };
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", back);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", back);
    };
  }, []);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    let finished = false;
    let frame = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let disposeScene = () => {};

    // A abertura só funciona no topo. No celular, "overflow: hidden" não impede o navegador
    // de rolar (rolagem restaurada tarde, âncora, toque), então a página é devolvida ao topo.
    const holdTop = () => {
      if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: "instant" });
    };
    const release = () => {
      window.removeEventListener("scroll", holdTop);
      document.documentElement.style.overflow = "";
      history.scrollRestoration = "auto";
    };

    const landed = () => {
      if (element.dataset.landed) return;
      element.dataset.landed = "true";
      window.dispatchEvent(new Event(SPLASH_LANDED_EVENT));
    };
    const open = () => {
      if (element.dataset.open) return;
      element.dataset.open = "true";
      window.dispatchEvent(new Event(SPLASH_OPEN_EVENT));
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      open();
      landed();
      alreadyPlayed = true;
      holdTop();
      release();
      setVisible(false);
    };
    skip.current = finish;

    history.scrollRestoration = "manual";
    document.documentElement.style.overflow = "hidden";
    window.addEventListener("scroll", holdTop, { passive: true });
    holdTop();

    const width = element.clientWidth;
    const height = element.clientHeight;
    const middle = height / 2;

    // Linha irregular do rasgo.
    const step = 14;
    const edge: [number, number][] = [];
    for (let x = -60, i = 0; x <= width + 60; x += step, i++) {
      const jag = (i % 2 ? 1 : -1) * (3 + Math.random() * 9);
      edge.push([x, middle + jag + Math.sin(x / 90) * 7]);
    }

    const find = <T extends Element>(selector: string) => element.querySelector<T>(selector)!;
    const svg = find<SVGSVGElement>("svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const gradient = find("radialGradient");
    gradient.setAttribute("cx", String(width / 2));
    gradient.setAttribute("cy", String(middle));
    gradient.setAttribute("r", String(Math.max(width, height) * 0.7));
    element.querySelectorAll("text").forEach((text) => {
      text.setAttribute("x", String(width / 2));
      text.setAttribute("y", String(middle));
      text.setAttribute("font-size", String(Math.min(width * 0.18, height * 0.3, 210)));
    });

    const halves = (["top", "bottom"] as const).map((side) => ({
      direction: side === "top" ? -1 : 1,
      group: find<SVGGElement>(`.splash-${side}`),
      shape: find<SVGPathElement>(`#splash-shape-${side}`),
      fill: find<SVGPathElement>(`.splash-${side} .splash-fill`),
      fringe: find<SVGPathElement>(`.splash-${side} .splash-fringe`),
      glow: find<SVGPathElement>(`.splash-${side} .splash-glow`),
    }));

    /** Redesenha o rasgo: ele se abre atrás da ponta da flecha (tipX, em pixels). */
    function tear(tipX: number, opening: number) {
      const widest = height * 0.085;
      for (const half of halves) {
        const points = edge.map(([x, y]) => {
          const behind = Math.max(0, tipX - x);
          const wedge = widest * (1 - Math.exp(-behind / (width * 0.22)));
          const gap = wedge + (widest - wedge) * opening;
          // As metades se sobrepõem 1px para não aparecer emenda antes do rasgo.
          return [x, y + half.direction * (gap - 1)] as const;
        });
        const line = points.map(([x, y]) => `${x},${y.toFixed(1)}`);
        const outer = half.direction < 0 ? -80 : height + 80;
        const shape = `M-60,${outer} L${line.join(" L")} L${width + 60},${outer} Z`;
        half.shape.setAttribute("d", shape);
        half.fill.setAttribute("d", shape);

        const torn = opening > 0 ? line : line.filter((_, i) => points[i][0] <= tipX);
        const tornPath = torn.length > 1 ? `M${torn.join(" L")}` : "";
        half.fringe.setAttribute("d", tornPath);
        half.glow.setAttribute("d", tornPath);

        const away = opening * opening * opening;
        half.group.setAttribute(
          "transform",
          `translate(0 ${half.direction * away * height * 0.72}) rotate(${-2.5 * away} ${width / 2} ${middle})`,
        );
      }
    }

    // Cena 3D da flecha. Sem WebGL, o rasgo acontece mesmo assim.
    // land: 0 = voando no meio da tela, 1 = pousada no arco do cupido.
    let moveArrow = (_tipX: number, _tipY: number, _time: number, _land: number) => {};
    let landing: ReturnType<typeof findLanding> = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      find(".splash-canvas").appendChild(renderer.domElement);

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
      moveArrow = (tipX, tipY, time, land) => {
        const t = smooth(land);
        const tipWorldX = (tipX / width - 0.5) * worldWidth;
        const tipWorldY = -(tipY / height - 0.5) * worldHeight + Math.sin(time / 130) * 0.04 * (1 - t);
        // Ao pousar: do tamanho de voo para o tamanho da flecha no arco, e inclinada como ela.
        const finalScale = landing ? (landing.length * worldWidth) / width / ARROW_LENGTH : scale;
        const size = lerp(scale, finalScale, t);
        const turn = lerp(0.025, landing ? -landing.angle : 0.025, t);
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
        renderer!.render(scene, camera);
      };

      disposeScene = () => {
        scene.traverse((object) => {
          if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
            object.geometry.dispose();
            (object.material as THREE.Material).dispose();
          }
        });
        environment.dispose();
        pmrem.dispose();
      };
    } catch {
      renderer = null;
    }

    // Na página inicial a flecha para no ponto do arco; nas outras, atravessa a tela inteira.
    landing = findLanding();
    const from = -80;
    const to = landing ? landing.x : width + width * 0.75 + 220;

    tear(from, 0);
    moveArrow(from, middle, 0, 0);
    element.dataset.ready = "true";

    let start = 0;
    let fadeTimer = 0;
    const animate = (now: number) => {
      start ||= now;
      const time = now - start;
      const u = clamp((time - FLIGHT_START) / FLIGHT_TIME);
      // Rápida na entrada e na saída, em câmera lenta no meio.
      const eased = u + 0.12 * Math.sin(2 * Math.PI * u);
      const tipX = from + (to - from) * eased;
      const opening = clamp((time - OPEN_START) / OPEN_TIME);
      tear(tipX, opening);
      // O ponto do arco é medido de novo ao abrir (as fontes já carregaram).
      if (opening > 0 && !element.dataset.measured) {
        element.dataset.measured = "true";
        landing = findLanding() ?? landing;
      }
      const land = landing ? opening : 0;
      moveArrow(lerp(tipX, landing?.x ?? tipX, land), lerp(middle, landing?.y ?? middle, smooth(land)), time, land);
      if (opening > 0.25) open();
      if (opening >= 1) {
        // A flecha 3D some enquanto o cupido (com a mesma flecha) aparece por baixo.
        landed();
        element.dataset.fading = "true";
        fadeTimer = window.setTimeout(finish, 260);
      } else frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    // Garantia: se o navegador pausar a animação, o site não fica preso.
    const failsafe = window.setTimeout(finish, 7000);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(failsafe);
      clearTimeout(fadeTimer);
      release();
      disposeScene();
      renderer?.dispose();
      renderer?.domElement.remove();
      delete element.dataset.ready;
      delete element.dataset.open;
      delete element.dataset.landed;
      delete element.dataset.measured;
      delete element.dataset.fading;
    };
  }, []);

  if (!visible) return null;

  const Logo = () => (
    <text className="splash-logo" textAnchor="middle" dominantBaseline="central">
      LOVERS<tspan>APP</tspan>
    </text>
  );

  return (
    <div ref={root} className="splash" data-lenis-prevent>
      <noscript>
        <style>{".splash{display:none}"}</style>
      </noscript>
      <svg aria-hidden="true">
        <defs>
          <radialGradient id="splash-gradient" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#6d0710" />
            <stop offset="0.55" stopColor="#220204" />
            <stop offset="1" stopColor="#070707" />
          </radialGradient>
          <clipPath id="splash-clip-top"><path id="splash-shape-top" /></clipPath>
          <clipPath id="splash-clip-bottom"><path id="splash-shape-bottom" /></clipPath>
        </defs>
        {(["top", "bottom"] as const).map((side) => (
          <g key={side} className={`splash-${side}`}>
            <path className="splash-fill" fill="url(#splash-gradient)" />
            <g clipPath={`url(#splash-clip-${side})`}>
              <Logo />
            </g>
            <path className="splash-glow" />
            <path className="splash-fringe" />
          </g>
        ))}
      </svg>
      <div className="splash-canvas" aria-hidden="true" />
      <button type="button" className="splash-skip" onClick={() => skip.current()}>
        Pular
      </button>
    </div>
  );
}
