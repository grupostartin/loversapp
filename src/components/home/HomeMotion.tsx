"use client";

import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { useEffect, useRef, type ReactNode } from "react";
import { createArrowLaunch } from "./arrowLaunch";
import { createFlight } from "./flight";
import { createFilm, filmPosition, idleOffset, SCROLL } from "./heroFilm";
import { SPLASH_LANDED_EVENT, SPLASH_OPEN_EVENT } from "./Splash";

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Um único loop move a página inicial. Tudo o que depende da rolagem é calculado
 * direto da posição atual, sem atraso nem transição. Roda mesmo com "reduzir
 * movimento" ligado, por decisão de produto.
 *
 * Linha do tempo (em alturas de tela):
 *   0 → 0,55  o cupido mira (quadros do vídeo)
 *   0,55      dispara: a flecha 3D sai do arco e segue o caminho até o botão
 *   0,55 → 1  ele recolhe o arco
 *   1 → 1,85  a página sobe por cima da hero, que se afasta em zoom
 */
export function HomeMotion({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const home = root.current!;
    const find = (selector: string) => home.querySelector<HTMLElement>(selector);

    // --- Entrada: o texto aparece quando a abertura rasga; o cupido, quando a flecha pousa. ---
    home.classList.add("motion");
    let introFrame = 0;
    const play = () => (introFrame = requestAnimationFrame(() => home.classList.add("go")));
    // O movimento parado começa no pouso, a partir do quadro em que a flecha encaixa.
    let landedAt: number | null = null;
    // O que é pesado e não aparece na abertura só começa depois dela.
    let startHeavy = () => {};
    const land = () => {
      home.classList.add("landed");
      landedAt ??= performance.now();
      startHeavy();
    };
    const splash = document.querySelector<HTMLElement>(".splash");
    if (!splash || splash.dataset.open) play();
    if (!splash || splash.dataset.landed) land();
    window.addEventListener(SPLASH_OPEN_EVENT, play);
    window.addEventListener(SPLASH_LANDED_EVENT, land);

    // --- Entradas dos conteúdos: curtas e uma vez só. ---
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-in");
        observer.unobserve(entry.target);
      }
    });
    home.querySelectorAll("[data-reveal]").forEach((element) => observer.observe(element));

    // --- Rolagem. ---
    // Suavização curta: com valor baixo a página continua deslizando depois do gesto.
    const lenis = new Lenis({ lerp: 0.18, anchors: { offset: -60 } });
    const canvas = home.querySelector<HTMLCanvasElement>(".hero-film canvas");
    const film = canvas ? createFilm(canvas) : null;
    const flight = createFlight(home);
    let filmTimer = 0;
    let prepareTimer = 0;
    let completeTimer = 0;
    let heavyStarted = false;
    startHeavy = () => {
      if (heavyStarted) return;
      heavyStarted = true;
      // Espera a saída da abertura terminar: primeiro os quadros, depois a flecha da rolagem.
      filmTimer = window.setTimeout(() => film?.start(), 500);
      prepareTimer = window.setTimeout(() => void flight?.prepare(), 900);
      completeTimer = window.setTimeout(() => film?.complete(), 3500);
    };
    if (landedAt !== null) startHeavy();
    const hero = find(".hero");
    const zoom = find(".hero-zoom");
    const art = find(".hero-art");
    const scene = find(".hero-scene");
    const showcase = find(".showcase");
    const lines = [find(".showcase-line.one"), find(".showcase-line.two")];
    const ticket = find(".ticket-spin");
    const runway = find(".hero-runway");
    // Uma "tela" da linha do tempo mede 100svh. window.innerHeight muda no celular quando a
    // barra de endereço some, e a animação pularia de quadro.
    const screenHeight = () => runway?.offsetHeight || window.innerHeight;

    const button = find(".hero-button");
    const events = find("#eventos");
    const launcher =
      button && events
        ? createArrowLaunch({
            button,
            destination: events,
            home,
            lenis,
            flight,
            canLaunch: () => window.scrollY < SCROLL.launch * screenHeight(),
          })
        : null;

    let dirty = true;
    let lastScroll = -1;
    const render = (scroll: number) => {
      const vh = window.innerHeight;
      const unit = screenHeight();

      // Zoom na saída da hero, depois que o cupido atirou.
      const out = clamp((scroll - SCROLL.runway * unit) / (unit * 0.85));
      const push = out * out;
      if (hero) hero.style.visibility = scroll > (SCROLL.runway + 1.35) * unit ? "hidden" : "";
      if (zoom) {
        zoom.style.transform = `scale(${1 + push * 0.45})`;
        zoom.style.opacity = String(1 - clamp(out * 1.25));
      }
      if (art) {
        art.style.transform = `translate3d(0, ${-out * 3}vh, 0) scale(${1 + push * 0.4})`;
        art.style.opacity = String(1 - clamp((out - 0.3) / 0.7));
      }
      if (scene) scene.style.transform = `scale(${1 + out * 0.2})`;

      // Frases e bilhete: parados e alinhados quando a seção está no centro.
      const rect = showcase?.getBoundingClientRect();
      if (rect && rect.bottom > 0 && rect.top < vh) {
        const off = 0.5 - clamp((vh - rect.top) / (vh + rect.height));
        if (lines[0]) lines[0].style.transform = `translate3d(${off * 22}%, 0, 0)`;
        if (lines[1]) lines[1].style.transform = `translate3d(${off * -22}%, 0, 0)`;
        if (ticket) {
          ticket.style.transform = `translate3d(0, ${off * 70}px, 0) rotateY(${off * -80}deg) rotateZ(${off * -22}deg)`;
        }
      }

      flight?.update(scroll);
    };

    let frame = 0;
    const loop = (time: number) => {
      lenis.raf(time);
      const scroll = window.scrollY;
      // O vídeo é redesenhado a cada quadro de tela (inclui o movimento parado no topo).
      const screens = scroll / screenHeight();
      const idle = landedAt === null ? 0 : idleOffset(screens, Math.max(0, time - landedAt) / 1000);
      film?.render(filmPosition(screens) + idle * (launcher?.idleAmount() ?? 1));
      if (dirty || scroll !== lastScroll) {
        dirty = false;
        lastScroll = scroll;
        if (scroll > 2) film?.complete();
        render(scroll);
      }
      launcher?.frame(time);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    // Recalcula quando a página muda de tamanho (fontes, imagens, rotação).
    const relayout = () => {
      film?.resize();
      flight?.layout();
      lenis.resize();
      dirty = true;
    };
    const sizes = new ResizeObserver(relayout);
    sizes.observe(home);
    if (canvas) sizes.observe(canvas);
    void document.fonts.ready.then(relayout);

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(introFrame);
      clearTimeout(filmTimer);
      clearTimeout(prepareTimer);
      clearTimeout(completeTimer);
      window.removeEventListener(SPLASH_OPEN_EVENT, play);
      window.removeEventListener(SPLASH_LANDED_EVENT, land);
      sizes.disconnect();
      observer.disconnect();
      film?.destroy();
      launcher?.destroy();
      lenis.destroy();
      home.classList.remove("motion", "go", "landed");
    };
  }, []);

  return (
    <div ref={root} className="home">
      {children}
    </div>
  );
}
