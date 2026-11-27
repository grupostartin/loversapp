// O momento da rolagem: o cupido dispara e a flecha 3D desenha o caminho pela
// página até acertar o botão de compra. A posição é calculada direto da rolagem,
// sem atraso: no fim da página a flecha já chegou.
import { FILM, SCROLL } from "./heroFilm";
import { SPRITE_TIP } from "./arrowShape";

const SAMPLES = 500;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** Posição de um elemento dentro de um ancestral, ignorando transformações de animação. */
function offsetWithin(element: HTMLElement, ancestor: HTMLElement) {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = element;
  while (node && node !== ancestor) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

export function createFlight(root: HTMLElement) {
  const find = <T extends Element>(selector: string) => root.querySelector<T>(selector);
  const hero = find<HTMLElement>(".hero");
  const after = find<HTMLElement>(".after-hero");
  const film = find<HTMLElement>(".hero-film");
  const svg = find<SVGSVGElement>(".flight-line");
  const ghost = find<SVGPathElement>(".flight-ghost");
  const drawn = find<SVGPathElement>(".flight-drawn");
  const arrow = find<HTMLImageElement>(".flight-arrow");
  const target = find<HTMLElement>("[data-flight-target]");
  const runway = find<HTMLElement>(".hero-runway");
  if (!hero || !after || !film || !svg || !ghost || !drawn || !arrow || !target) return null;

  /** Fotografa a flecha 3D. Fica para depois da abertura, porque cria uma segunda cena 3D. */
  let preparing: Promise<void> | null = null;
  function prepare() {
    preparing ??= import("./flightSprite")
      .then(({ renderArrowSprite }) => {
        const sprite = renderArrowSprite();
        if (sprite) arrow!.src = sprite;
      })
      .catch(() => {
        preparing = null; // rede falhou: tenta de novo na próxima chamada
      });
    return preparing;
  }

  let total = 0;
  let table: { length: number; y: number }[] = [];
  let startY = 0;
  let endY = 0;
  let launchAt = 0;
  function layout() {
    // Mesma medida de "tela" usada em HomeMotion.
    launchAt = SCROLL.launch * (runway?.offsetHeight || window.innerHeight);
    const base = offsetWithin(after!, root).y;
    const width = root.clientWidth;
    // A hero fica parada no topo da tela; no disparo, a página já rolou launchAt.
    const box = offsetWithin(film!, hero!);
    const release = {
      x: box.x + film!.offsetWidth * FILM.release.x,
      y: box.y + film!.offsetHeight * FILM.release.y - base + launchAt,
    };
    const points = [
      release,
      ...[...root.querySelectorAll<HTMLElement>("[data-flight]")].map((element) => ({
        x: Number(element.dataset.flight) * width,
        y: offsetWithin(element, root).y + element.offsetHeight * 0.5 - base,
      })),
    ];
    const goal = offsetWithin(target!, root);
    points.push({ x: goal.x + target!.offsetWidth / 2, y: goal.y - 4 - base });

    // Curvas sempre descendentes, para cada altura ter um único ponto no caminho.
    let path = `M${points[0].x},${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      const from = points[i - 1];
      const to = points[i];
      const reach = (to.y - from.y) * 0.5;
      const first =
        i === 1
          ? `${Math.min(width * 0.98, from.x + width * 0.05)},${from.y + Math.min(40, reach)}`
          : `${from.x},${from.y + reach}`;
      path += ` C${first} ${to.x},${to.y - reach} ${to.x},${to.y}`;
    }
    ghost!.setAttribute("d", path);
    drawn!.setAttribute("d", path);
    total = drawn!.getTotalLength();
    drawn!.style.strokeDasharray = `${total} ${total}`;
    table = Array.from({ length: SAMPLES + 1 }, (_, i) => {
      const length = (total * i) / SAMPLES;
      return { length, y: drawn!.getPointAtLength(length).y };
    });
    startY = points[0].y;
    endY = points[points.length - 1].y;
  }

  function lengthAt(y: number) {
    let low = 0;
    let high = table.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (table[middle].y < y) low = middle;
      else high = middle;
    }
    const a = table[low];
    const b = table[high];
    return a.length + (b.length - a.length) * clamp((y - a.y) / (b.y - a.y || 1));
  }

  /** Ponto do caminho, direção e avanço para uma rolagem em pixels. */
  function locate(scroll: number) {
    const max = Math.max(launchAt + 1, document.documentElement.scrollHeight - window.innerHeight);
    const flying = scroll >= launchAt;
    const progress = clamp((scroll - launchAt) / (max - launchAt));
    const length = progress >= 0.999 ? total : lengthAt(startY + (endY - startY) * progress);
    const tip = drawn!.getPointAtLength(length);
    const back = drawn!.getPointAtLength(Math.max(0, length - 26));
    const angle = length < 26 ? 0.08 : Math.atan2(tip.y - back.y, tip.x - back.x);
    return { tip, angle, length, progress, flying };
  }

  /** scroll em pixels. Antes do disparo a flecha está no arco do cupido. */
  function update(scroll: number) {
    if (!total) return;
    // Se a pessoa rolar antes da preparação agendada, a flecha é criada na hora.
    if (scroll >= launchAt * 0.6) void prepare();
    const { tip, angle, length, progress, flying } = locate(scroll);
    drawn!.style.strokeDashoffset = String(total - length);
    const w = arrow!.offsetWidth;
    const h = arrow!.offsetHeight;
    arrow!.style.transformOrigin = `${w * SPRITE_TIP}px ${h / 2}px`;
    arrow!.style.transform = `translate3d(${tip.x - w * SPRITE_TIP}px, ${tip.y - h / 2}px, 0) rotate(${angle}rad)`;
    arrow!.style.opacity = flying ? "1" : "0";
    drawn!.style.opacity = ghost!.style.opacity = flying ? String(clamp(progress / 0.02)) : "0";
    target!.classList.toggle("hit", progress > 0.985);
  }

  return { layout, update, prepare };
}
