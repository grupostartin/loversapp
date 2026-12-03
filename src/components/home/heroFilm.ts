// Vídeo do cupido atirando (gerado no Google Flow), recortado em quadros com
// fundo transparente. A rolagem escolhe o quadro: rolar para cima volta a cena.
// Até a pessoa acionar (rolar ou tocar no botão), o cupido é uma imagem parada e
// nenhum quadro é baixado.

/** Dados medidos nos quadros exportados (public/hero/film). */
export const FILM = {
  count: 110,
  /** Quadro do clarão: a flecha 3D sai daqui. */
  launch: 83,
  /** A partir daqui ele já recolhe o arco (o vídeo pula 26 quadros em que a flecha ainda aparece). */
  jump: 89,
  /** Ponta do coração e encaixe na corda no quadro 0 (fração do quadro). */
  tip: { x: 0.8115, y: 0.7556 },
  nock: { x: 0.445, y: 0.5 },
  /** Onde o coração está no instante do disparo. */
  release: { x: 0.93, y: 0.57 },
};

/** Rolagem, em alturas de tela. */
export const SCROLL = {
  /** O cupido mira de 0 até aqui e dispara. */
  launch: 0.55,
  /** Ele recolhe o arco até aqui. */
  filmEnd: 1,
  /** Espaço extra em que a hero fica parada antes da página subir (igual a .hero-runway). */
  runway: 1,
};

// Quadros de 1600 px (computador) e 960 px (celular) em AVIF; WebP para navegadores sem AVIF.
const frameUrl = (set: string, index: number, format: string) =>
  `/hero/film/${set}/f${String(index).padStart(3, "0")}.${format}`;

/** Primeiro os quadros-chave, depois do grosso ao fino: quem rola rápido sempre tem um vizinho. */
function loadOrder(step: number) {
  const seen = new Set<number>();
  const order: number[] = [];
  const push = (i: number) => {
    if (i >= 0 && i < FILM.count && (i % step === 0 || i === FILM.count - 1) && !seen.has(i)) {
      seen.add(i);
      order.push(i);
    }
  };
  [0, FILM.launch, FILM.jump, FILM.count - 1].forEach(push);
  for (let stride = 16; stride >= 1; stride /= 2) for (let i = 0; i < FILM.count; i += stride) push(i);
  return order;
}

export function createFilm(canvas: HTMLCanvasElement) {
  const phone = window.matchMedia("(max-width: 860px)").matches;
  const set = phone ? "m" : "d";
  // No celular, um quadro sim, um não, e sem misturar: metade do download e da memória.
  const step = phone ? 2 : 1;
  const frameAt = (value: number) => Math.min(FILM.count - 1, Math.round(value / step) * step);
  /** Ligado quando a pessoa aciona a cena; antes disso vale a imagem parada. */
  let started = false;
  const frames: (HTMLImageElement | undefined)[] = new Array(FILM.count);
  const context = canvas.getContext("2d")!;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  let format = "avif";
  let position = 0;
  /** Quadro que está de fato na tela (pode ser um vizinho, enquanto o certo não carrega). */
  let shown = -1;
  let cancelled = false;

  const nearest = (index: number) => {
    for (let d = 0; d < FILM.count; d++) {
      for (const i of [index - d, index + d]) {
        const image = frames[i];
        if (image) return { image, index: i };
      }
    }
    return null;
  };

  /**
   * No computador, mistura o quadro atual com o seguinte conforme a fração da posição:
   * a imagem muda a cada atualização da tela, não só a cada quadro do vídeo.
   */
  function paint() {
    const at = step === 1 ? position : frameAt(position);
    const base = Math.floor(at);
    const mix = at - base;
    const { width, height } = canvas;
    const from = nearest(base);
    if (!from) return;
    context.clearRect(0, 0, width, height);
    context.drawImage(from.image, 0, 0, width, height);
    shown = from.index;
    const to = mix > 0.02 ? frames[base + 1] : undefined;
    if (to) {
      context.globalAlpha = mix;
      context.drawImage(to, 0, 0, width, height);
      context.globalAlpha = 1;
    }
    if (!canvas.dataset.ready) canvas.dataset.ready = "true";
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    // Mudar o tamanho do canvas apaga as configurações de desenho.
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    paint();
  }

  const load = async (index: number) => {
    const image = new Image();
    image.decoding = "async";
    image.src = frameUrl(set, index, format);
    await image.decode();
    return image;
  };

  const queue = loadOrder(step);
  /** O primeiro quadro decide o formato: se o AVIF não abrir, usa WebP. */
  const first = async () => {
    const index = queue.shift()!;
    try {
      frames[index] = await load(index);
    } catch {
      format = "webp";
      frames[index] = await load(index).catch(() => undefined);
    }
    if (!cancelled) paint();
  };

  const worker = async () => {
    while (!cancelled && queue.length) {
      const index = queue.shift()!;
      let image: HTMLImageElement;
      try {
        image = await load(index);
      } catch {
        continue; // um quadro faltando é substituído pelo vizinho
      }
      if (cancelled) return;
      frames[index] = image;
      // Repinta se este quadro está mais perto do atual do que o que está na tela,
      // ou se é o par usado na mistura.
      if (shown < 0 || Math.abs(index - position) < Math.abs(shown - position) || index === Math.floor(position) + 1) {
        paint();
      }
    }
  };

  return {
    resize,
    /** Aciona a cena: baixa os quadros (uma vez só). */
    start() {
      if (started) return;
      started = true;
      void first().then(() => {
        for (let i = 0; i < 4; i++) void worker();
      });
    },
    /** Posição em quadros (pode ser fracionária). */
    render(next: number) {
      const value = Math.min(FILM.count - 1, Math.max(0, next));
      const moved = step === 1 ? Math.abs(value - position) >= 0.005 : frameAt(value) !== frameAt(position);
      position = value;
      if (started && (moved || shown < 0)) paint();
    },
    destroy() {
      cancelled = true;
    },
  };
}

/** Quadro do vídeo para uma rolagem (em alturas de tela). */
export function filmPosition(screens: number) {
  if (screens <= SCROLL.launch) return (Math.max(0, screens) / SCROLL.launch) * FILM.launch;
  const after = Math.min(1, (screens - SCROLL.launch) / (SCROLL.filmEnd - SCROLL.launch));
  return FILM.launch + after * (FILM.count - 1 - FILM.launch);
}
