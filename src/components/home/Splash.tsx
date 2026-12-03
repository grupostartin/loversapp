"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FILM } from "./heroFilm";

/** Avisa a página inicial que a abertura terminou (ou que começou a abrir). */
export const SPLASH_OPEN_EVENT = "la:splash-open";
/** A flecha pousou no arco do cupido: a imagem dele pode aparecer. */
export const SPLASH_LANDED_EVENT = "la:splash-landed";

// Tempos em milissegundos.
const FLIGHT_START = 300;
const FLIGHT_TIME = 1000;
const OPEN_START = 1200;
const OPEN_TIME = 900;
/** Fração da abertura em que a flecha encaixa no arco e começa a troca com o cupido. */
const LAND_AT = 0.76;
/** Duração da troca da flecha 3D pelo cupido (igual ao CSS). */
const FADE_TIME = 360;
/** Altura das maiúsculas da fonte do logo, em relação ao tamanho da letra. */
const LOGO_CAP = 0.86;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Quanto a abertura espera o código 3D antes de seguir sem a flecha. */
const SCENE_WAIT = 1500;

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
    let cancelled = false;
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
    element.querySelectorAll("svg").forEach((svg) => svg.setAttribute("viewBox", `0 0 ${width} ${height}`));
    element.querySelectorAll("radialGradient").forEach((gradient) => {
      gradient.setAttribute("cx", String(width / 2));
      gradient.setAttribute("cy", String(middle));
      gradient.setAttribute("r", String(Math.max(width, height) * 0.7));
    });
    // Centraliza pela linha de base: o Safari não aplica "dominant-baseline" ao <tspan>.
    const fontSize = Math.min(width * 0.18, height * 0.3, 210);
    element.querySelectorAll("text").forEach((text) => {
      text.setAttribute("x", String(width / 2));
      text.setAttribute("y", String(middle + (fontSize * LOGO_CAP) / 2));
      text.setAttribute("font-size", String(fontSize));
    });

    const halves = (["top", "bottom"] as const).map((side) => ({
      direction: side === "top" ? -1 : 1,
      layer: find<HTMLElement>(`.splash-${side}`),
      shape: find<SVGPathElement>(`#splash-shape-${side}`),
      fill: find<SVGPathElement>(`.splash-${side} .splash-fill`),
      fringe: find<SVGPathElement>(`.splash-${side} .splash-fringe`),
      glow: find<SVGPathElement>(`.splash-${side} .splash-glow`),
    }));

    /**
     * Redesenha o rasgo: ele se abre atrás da ponta da flecha (tipX, em pixels).
     * `whole` mostra a borda inteira, quando as metades começam a se afastar.
     */
    function tear(tipX: number, whole = false) {
      const widest = height * 0.085;
      for (const half of halves) {
        const points = edge.map(([x, y]) => {
          const behind = Math.max(0, tipX - x);
          const wedge = widest * (1 - Math.exp(-behind / (width * 0.22)));
          // As metades se sobrepõem 1px para não aparecer emenda antes do rasgo.
          return [x, y + half.direction * (wedge - 1)] as const;
        });
        const line = points.map(([x, y]) => `${x},${y.toFixed(1)}`);
        const outer = half.direction < 0 ? -80 : height + 80;
        const shape = `M-60,${outer} L${line.join(" L")} L${width + 60},${outer} Z`;
        half.shape.setAttribute("d", shape);
        half.fill.setAttribute("d", shape);

        const torn = whole ? line : line.filter((_, i) => points[i][0] <= tipX);
        const tornPath = torn.length > 1 ? `M${torn.join(" L")}` : "";
        half.fringe.setAttribute("d", tornPath);
        half.glow.setAttribute("d", tornPath);
      }
    }

    /**
     * Afasta as metades, uma única vez. A transição fica com o CSS, que move as camadas
     * já desenhadas sem redesenhar e continua suave mesmo se o JavaScript estiver ocupado.
     * Sai devagar, ganha velocidade, freia e some no fim.
     */
    function separate() {
      const halfTime = OPEN_TIME / 2;
      for (const half of halves) {
        half.layer.style.transition = `transform ${OPEN_TIME}ms cubic-bezier(.65, 0, .35, 1), opacity ${halfTime}ms ease-in-out ${halfTime}ms`;
        half.layer.style.transform = `translate3d(0, ${half.direction * height * 0.62}px, 0) rotate(-1.6deg)`;
        half.layer.style.opacity = "0";
      }
    }

    // Cena 3D da flecha. Sem WebGL, o rasgo acontece mesmo assim.
    // land: 0 = voando no meio da tela, 1 = pousada no arco do cupido.
    let moveArrow = (_tipX: number, _tipY: number, _time: number, _land: number) => {};
    let landing: ReturnType<typeof findLanding> = null;

    // Na página inicial a flecha para no ponto do arco; nas outras, atravessa a tela inteira.
    landing = findLanding();
    const from = -80;
    const to = landing ? landing.x : width + width * 0.75 + 220;

    // O logo aparece na hora; o voo começa quando o código 3D chegar.
    tear(from);
    element.dataset.ready = "true";

    let start = 0;
    let fadeTimer = 0;
    let torn = false;
    let separatedAt = 0;
    let drawnTip = from;
    // "Pular" usa a mesma saída suave, a partir de agora.
    let skipped = false;
    skip.current = () => {
      skipped = true;
    };
    const animate = (now: number) => {
      start ||= now;
      if (skipped && now - start < OPEN_START) start = now - OPEN_START;
      const time = now - start;
      const u = clamp((time - FLIGHT_START) / FLIGHT_TIME);
      // Rápida na entrada e na saída, em câmera lenta no meio.
      const eased = u + 0.12 * Math.sin(2 * Math.PI * u);
      const tipX = from + (to - from) * eased;
      const opening = clamp((time - OPEN_START) / OPEN_TIME);
      // Antes do voo a flecha está fora da tela: não há o que redesenhar.
      const waitingFlight = u === 0 && opening === 0;
      if (opening === 0) {
        if (tipX !== drawnTip) tear((drawnTip = tipX));
      } else if (!torn) {
        torn = true;
        tear(tipX, true);
        // O ponto do arco é medido de novo ao abrir (as fontes já carregaram).
        landing = findLanding() ?? landing;
        open();
        separate();
        separatedAt = performance.now();
      }
      const land = landing ? clamp(opening / LAND_AT) : 0;
      // Depois do encaixe a flecha 3D já está sumindo: não precisa mais ser redesenhada.
      if (!element.dataset.fading && !waitingFlight) {
        moveArrow(lerp(tipX, landing?.x ?? tipX, land), lerp(middle, landing?.y ?? middle, smooth(land)), time, land);
      }
      if (opening >= LAND_AT && !element.dataset.fading) {
        // A flecha 3D some enquanto o cupido (com a mesma flecha) aparece por baixo.
        landed();
        element.dataset.fading = "true";
        // Só remove a abertura quando a troca e o afastamento das metades terminarem, mesmo
        // que o aparelho tenha pulado quadros e o encaixe tenha vindo atrasado.
        const remaining = OPEN_TIME - (performance.now() - separatedAt);
        fadeTimer = window.setTimeout(finish, Math.max(FADE_TIME, remaining) + 40);
      }
      if (opening < 1) frame = requestAnimationFrame(animate);
    };
    let started = false;
    const begin = () => {
      if (started || cancelled) return;
      started = true;
      frame = requestAnimationFrame(animate);
    };
    const waiting = window.setTimeout(begin, SCENE_WAIT);
    void import("./splashScene")
      .then(({ createSplashScene }) => {
        // Chegou tarde: a abertura já seguiu sem a flecha.
        if (cancelled || started) return;
        const scene = createSplashScene(find(".splash-canvas"), width, height, () => landing);
        disposeScene = scene.dispose;
        moveArrow = scene.move;
        moveArrow(from, middle, 0, 0);
      })
      .catch(() => {})
      .finally(begin);
    // Garantia: se o navegador pausar a animação, o site não fica preso.
    const failsafe = window.setTimeout(finish, 7000);

    return () => {
      cancelled = true;
      clearTimeout(waiting);
      cancelAnimationFrame(frame);
      clearTimeout(failsafe);
      clearTimeout(fadeTimer);
      release();
      disposeScene();
      delete element.dataset.ready;
      delete element.dataset.open;
      delete element.dataset.landed;
      delete element.dataset.fading;
    };
  }, []);

  if (!visible) return null;

  const Logo = () => (
    <text className="splash-logo" textAnchor="middle">
      LOVERS<tspan>APP</tspan>
    </text>
  );

  return (
    <div ref={root} className="splash" data-lenis-prevent>
      <noscript>
        <style>{".splash{display:none}"}</style>
      </noscript>
      {/* Cada metade é uma camada própria, para a saída ser só um deslocamento. */}
      {(["top", "bottom"] as const).map((side) => (
        <div key={side} className={`splash-half splash-${side}`} aria-hidden="true">
          <svg>
            <defs>
              <radialGradient id={`splash-gradient-${side}`} gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#6d0710" />
                <stop offset="0.55" stopColor="#220204" />
                <stop offset="1" stopColor="#070707" />
              </radialGradient>
              <clipPath id={`splash-clip-${side}`}><path id={`splash-shape-${side}`} /></clipPath>
            </defs>
            <path className="splash-fill" fill={`url(#splash-gradient-${side})`} />
            <g clipPath={`url(#splash-clip-${side})`}>
              <Logo />
            </g>
            <path className="splash-glow" />
            <path className="splash-fringe" />
          </svg>
        </div>
      ))}
      <div className="splash-canvas" aria-hidden="true" />
      <button type="button" className="splash-skip" onClick={() => skip.current()}>
        Pular
      </button>
    </div>
  );
}
