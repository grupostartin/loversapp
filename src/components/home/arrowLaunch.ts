// Toque em "Garantir ingresso" antes de rolar: o botão vira flecha e vai para o arco do cupido.
// Depois a página rola sozinha e passa a mesma cena de quem rola com o dedo: o cupido puxa,
// atira e a flecha desce pela linha vermelha até os eventos. Aqui não existe um segundo voo:
// tudo depois do encaixe é a animação da rolagem.
import type Lenis from "lenis";
import type { createFlight } from "./flight";
import { ARROW_LENGTH, SPRITE_LEFT, SPRITE_RIGHT, SPRITE_TIP } from "./arrowShape";
import { FILM } from "./heroFilm";

// Tempos em milissegundos. Sem pressa: o movimento precisa ser suave.
const MORPH = 700; // o botão se afina e vira a flecha
const LOAD_START = 650; // a flecha pronta começa a ir para o arco
const LOAD = 1100;
const BLEND = 320; // a flecha que chegou some sobre a flecha do cupido
const SCENE = 4800; // o cupido puxa, atira e a flecha leva até os eventos
/** Altura da haste em que o botão se transforma. */
const SHAFT = 6;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Aceleração e freio suaves, sem pico de velocidade no meio. */
const easeInOut = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
const cubic = (t: number, a: number, b: number, c: number, d: number) => {
  const m = 1 - t;
  return m * m * m * a + 3 * m * m * t * b + 3 * m * t * t * c + t * t * t * d;
};

interface Options {
  button: HTMLElement;
  /** Seção para onde a página vai. */
  destination: HTMLElement;
  home: HTMLElement;
  lenis: Lenis;
  flight: ReturnType<typeof createFlight>;
  /** Verdadeiro enquanto a pessoa ainda não rolou até o disparo do cupido. */
  canLaunch: () => boolean;
}

export function createArrowLaunch({ button, destination, home, lenis, flight, canLaunch }: Options) {
  let layer: HTMLDivElement | null = null;
  let step: ((time: number) => void) | null = null;
  let safety = 0;
  // 1 = o cupido bate as asas parado; 0 = quieto no primeiro quadro, para receber a flecha.
  let idle = 1;

  function finish() {
    if (!layer) return;
    clearTimeout(safety);
    window.removeEventListener("wheel", finish);
    window.removeEventListener("touchmove", finish);
    layer.remove();
    layer = null;
    step = null;
    idle = 1;
    home.classList.remove("launching");
    button.style.visibility = "";
  }

  /** Rola sozinha até os eventos, um pouco abaixo do menu. */
  function scrollToEvents() {
    const top = destination.getBoundingClientRect().top + window.scrollY - 130;
    // As animações rodam mesmo com "reduzir movimento" (decisão de produto). Sem isto a
    // biblioteca de rolagem pula direto para o destino nesses aparelhos.
    const respect = lenis.options.respectReducedMotion;
    lenis.options.respectReducedMotion = false;
    lenis.scrollTo(Math.max(0, top), { duration: SCENE / 1000, easing: easeInOut });
    lenis.options.respectReducedMotion = respect;
  }

  /** Onde fica a flecha do cupido no primeiro quadro do vídeo, na tela, agora. */
  function bow(film: HTMLElement) {
    const box = film.getBoundingClientRect();
    const tip = { x: box.left + FILM.tip.x * box.width, y: box.top + FILM.tip.y * box.height };
    const nock = { x: box.left + FILM.nock.x * box.width, y: box.top + FILM.nock.y * box.height };
    return { ...tip, angle: Math.atan2(tip.y - nock.y, tip.x - nock.x), length: Math.hypot(tip.x - nock.x, tip.y - nock.y) };
  }

  function launch() {
    const sprite = home.querySelector<HTMLImageElement>(".flight-arrow");
    const source = sprite?.getAttribute("src");
    const film = home.querySelector<HTMLElement>(".hero-film");
    // Sem a imagem da flecha (aparelho sem WebGL), a cena toca só com a rolagem.
    if (!sprite || !source || !film) {
      scrollToEvents();
      return;
    }

    const rect = button.getBoundingClientRect();
    const width = sprite.offsetWidth;
    const height = sprite.offsetHeight;
    const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    // Ponta da flecha quando ela nasce, centralizada no lugar do botão.
    const origin = { x: center.x + width * (SPRITE_TIP - 0.5), y: center.y };
    // Largura que esta imagem teria se a flecha dela fosse a do arco (unidades: ver flightSprite).
    const spriteArrow = (width * ARROW_LENGTH) / (SPRITE_RIGHT - SPRITE_LEFT);

    layer = document.createElement("div");
    layer.className = "launch-layer";
    layer.setAttribute("aria-hidden", "true");

    const pill = document.createElement("div");
    pill.className = "launch-pill";
    Object.assign(pill.style, {
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
    const label = document.createElement("span");
    label.textContent = button.textContent;
    label.style.font = getComputedStyle(button).font;
    pill.append(label);

    const arrow = document.createElement("img");
    arrow.className = "launch-arrow";
    arrow.alt = "";
    arrow.src = source;
    Object.assign(arrow.style, {
      width: `${width}px`,
      height: `${height}px`,
      transformOrigin: `${width * SPRITE_TIP}px ${height / 2}px`,
    });
    const place = (x: number, y: number, angle: number, scale: number) => {
      arrow.style.transform = `translate3d(${x - width * SPRITE_TIP}px, ${y - height / 2}px, 0) rotate(${angle}rad) scale(${scale})`;
    };
    place(origin.x, origin.y, 0, 1);

    layer.append(pill, arrow);
    document.body.append(layer);
    button.style.visibility = "hidden";
    home.classList.add("launching");

    label.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MORPH * 0.4, easing: "ease-out", fill: "forwards" });
    const thin = `scale(${(width * 0.8) / rect.width}, ${SHAFT / rect.height})`;
    pill.animate(
      [
        { transform: "scale(1, 1)", backgroundColor: "#ffffff", opacity: 1 },
        { transform: thin, backgroundColor: "#f2b84b", opacity: 1, offset: 0.7 },
        { transform: thin, backgroundColor: "#f2b84b", opacity: 0 },
      ],
      { duration: MORPH, easing: "cubic-bezier(.45, 0, .25, 1)", fill: "forwards" },
    );
    // A flecha surge quando o botão já está fino como a haste.
    arrow.animate([{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], { duration: MORPH, easing: "ease-in-out", fill: "both" });

    const loaded = LOAD_START + LOAD;
    let start = 0;
    let blending = false;
    let playedAt = 0;
    step = (time) => {
      start ||= time;
      const elapsed = time - start;
      // O cupido vai parando no primeiro quadro enquanto a flecha chega.
      idle = 1 - smooth(clamp(elapsed / LOAD_START));

      if (!blending) {
        // Entra no arco por trás, deslizando na direção da flecha do cupido, como quem a encaixa.
        const u = easeInOut(clamp((elapsed - LOAD_START) / LOAD));
        const end = bow(film);
        const back = Math.min(120, end.length * 0.8);
        const x = cubic(u, origin.x, origin.x, end.x - Math.cos(end.angle) * back, end.x);
        const y = cubic(u, origin.y, origin.y - 90, end.y - Math.sin(end.angle) * back, end.y);
        place(x, y, lerp(0, end.angle, smooth(u)), lerp(1, end.length / spriteArrow, smooth(u)));
        if (elapsed >= loaded) {
          blending = true;
          arrow.animate([{ opacity: 1 }, { opacity: 0 }], { duration: BLEND, easing: "ease-in-out", fill: "forwards" });
        }
        return;
      }
      if (!playedAt && elapsed >= loaded + BLEND) {
        playedAt = elapsed;
        // A garantia passa a contar do início da cena, que pode atrasar em aparelho lento.
        clearTimeout(safety);
        safety = window.setTimeout(finish, SCENE + 1500);
        arrow.remove();
        // A partir daqui é a cena da rolagem, inteira.
        home.classList.remove("launching");
        scrollToEvents();
      }
      if (playedAt && elapsed >= playedAt + SCENE) finish();
    };

    // Se a pessoa rolar por conta própria, a animação sai do caminho.
    window.addEventListener("wheel", finish, { passive: true });
    window.addEventListener("touchmove", finish, { passive: true });
    // Garantia caso o navegador pause os quadros no meio.
    safety = window.setTimeout(finish, loaded + BLEND + SCENE + 1500);
  }

  let waiting = false;
  const click = (event: MouseEvent) => {
    // Abrir em nova aba e afins continuam funcionando como em qualquer link.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (layer || waiting) {
      event.preventDefault();
      return;
    }
    if (!canLaunch()) return;
    event.preventDefault();
    event.stopPropagation();
    // Normalmente a imagem da flecha já está pronta; se não, espera o instante que falta.
    waiting = true;
    void Promise.resolve(flight?.prepare()).then(() => {
      waiting = false;
      launch();
    });
  };
  button.addEventListener("click", click);

  return {
    /** Chamado a cada quadro, depois que a página e a flecha da rolagem foram atualizadas. */
    frame(time: number) {
      step?.(time);
    },
    /** Quanto do movimento parado do cupido deve aparecer (0 a 1). */
    idleAmount: () => idle,
    destroy() {
      button.removeEventListener("click", click);
      finish();
    },
  };
}
