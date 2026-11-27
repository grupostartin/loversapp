// Vídeo do cupido atirando (gerado no Google Flow), recortado em quadros com
// fundo transparente. A rolagem escolhe o quadro: rolar para cima volta a cena.

/** Dados medidos nos quadros exportados (public/hero/film). */
export const FILM = {
  count: 110,
  /** Quadro do clarão: a flecha 3D sai daqui. */
  launch: 83,
  /** A partir daqui ele já recolhe o arco (o vídeo pula 26 quadros em que a flecha ainda aparece). */
  jump: 89,
  /** Quadros que o cupido percorre parado no topo, batendo as asas. */
  idle: 14,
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
function loadOrder() {
  const seen = new Set<number>();
  const order: number[] = [];
  const push = (i: number) => {
    if (i >= 0 && i < FILM.count && !seen.has(i)) {
      seen.add(i);
      order.push(i);
    }
  };
  [0, FILM.launch, FILM.jump, FILM.count - 1].forEach(push);
  for (let stride = 16; stride >= 1; stride /= 2) for (let i = 0; i < FILM.count; i += stride) push(i);
  return order;
}

export function createFilm(canvas: HTMLCanvasElement) {
  const set = window.matchMedia("(max-width: 860px)").matches ? "m" : "d";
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
   * Mistura o quadro atual com o seguinte conforme a fração da posição: a imagem
   * muda a cada atualização da tela (60 Hz ou mais), não só a cada quadro do vídeo.
   */
  function paint() {
    const base = Math.floor(position);
    const mix = position - base;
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

  // Primeiro só o necessário: o cupido parado (quadros iniciais) e um quadro a cada 8.
  // Os demais vêm depois, ou na hora em que a pessoa começa a rolar.
  const essential = (i: number) =>
    i <= FILM.idle + 1 || i % 8 === 0 || i === FILM.launch || i === FILM.jump || i === FILM.count - 1;
  const order = loadOrder();
  const queue = order.filter(essential);
  let later = order.filter((i) => !essential(i));
  // O primeiro quadro decide o formato: se o AVIF não abrir, usa WebP.
  const firstFrame = (async () => {
    const index = queue.shift()!;
    try {
      frames[index] = await load(index);
    } catch {
      format = "webp";
      frames[index] = await load(index).catch(() => undefined);
    }
    if (!cancelled) paint();
  })();

  const worker = async () => {
    await firstFrame;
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
  let started = false;
  let wantsAll = false;
  let running = 0;
  const run = () => {
    while (running < 4 && queue.length) {
      running++;
      void worker().finally(() => running--);
    }
  };
  /** Coloca o restante dos quadros na fila. */
  const complete = () => {
    wantsAll = true;
    if (!started || !later.length) return;
    queue.push(...later);
    later = [];
    run();
  };

  return {
    resize,
    /** Começa a baixar os quadros. Chamado depois da abertura, para não disputar com ela. */
    start() {
      if (started) return;
      started = true;
      run();
      if (wantsAll) complete();
    },
    complete,
    /** Posição em quadros (pode ser fracionária). */
    render(next: number) {
      if (Math.abs(next - position) < 0.005 && shown >= 0) return;
      position = Math.min(FILM.count - 1, Math.max(0, next));
      paint();
    },
    destroy() {
      cancelled = true;
    },
  };
}

/**
 * Parado no topo, o cupido não congela: vai e volta devagar pelos primeiros
 * quadros (asas batendo). O efeito some assim que a pessoa começa a rolar.
 */
export function idleOffset(screens: number, seconds: number) {
  const strength = 1 - Math.min(1, Math.max(0, screens) / 0.12);
  return strength * FILM.idle * (1 - Math.cos(seconds * 1.6)) * 0.5;
}

/** Quadro do vídeo para uma rolagem (em alturas de tela). */
export function filmPosition(screens: number) {
  if (screens <= SCROLL.launch) return (Math.max(0, screens) / SCROLL.launch) * FILM.launch;
  const after = Math.min(1, (screens - SCROLL.launch) / (SCROLL.filmEnd - SCROLL.launch));
  return FILM.launch + after * (FILM.count - 1 - FILM.launch);
}
