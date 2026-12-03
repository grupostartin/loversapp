// Desenha o ingresso (banner do evento, dados e QR Code) e monta o PDF. Só roda no navegador.
import { imagesToPdf, type PdfImage } from "@/lib/pdf";

export interface TicketArt {
  number: string;
  event: string;
  when: string;
  place: string;
  holder: string;
  boughtBy: string; // vazio quando o ingresso é do próprio comprador
  sector: string;
  type: string;
  lot: string;
  qr: string; // data URL
  banner: string; // vazio = arte da marca
  test: boolean;
  slug: string; // do evento, para o nome do arquivo
  fileName: string;
}

const W = 1080;
const H = 1920;
const SANS = '"Inter Tight Variable", system-ui, sans-serif';
const DISPLAY = 'Anton, "Inter Tight Variable", sans-serif';
const MUTED = "#b9aeb1";
const ACCENT = "#ff6b72";

const loadImage = async (src: string) => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};

function roundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawImageFit(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, w: number, h: number, mode: "cover" | "contain") {
  const pick = mode === "cover" ? Math.max : Math.min;
  const scale = pick(w / image.naturalWidth, h / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h); // no modo "cover" a sobra não pode vazar da área
  ctx.clip();
  ctx.drawImage(image, x + (w - width) / 2, y + (h - height) / 2, width, height);
  ctx.restore();
}

/** Corta com reticências o que não couber na largura. */
function clip(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  let short = text;
  while (short && ctx.measureText(`${short}…`).width > width) short = short.slice(0, -1);
  return `${short.trimEnd()}…`;
}

/** Escreve uma linha, diminuindo a letra até um mínimo antes de cortar. */
function line(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, size: number, weight: number, color: string) {
  let current = size;
  ctx.font = `${weight} ${current}px ${SANS}`;
  while (current > size * 0.7 && ctx.measureText(text).width > width) ctx.font = `${weight} ${--current}px ${SANS}`;
  ctx.fillStyle = color;
  ctx.fillText(clip(ctx, text, width), x, y);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) {
    const last = lines.at(-1);
    if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  if (lines.length > max) lines.splice(max - 1, lines.length, lines.slice(max - 1).join(" "));
  return lines.map((item) => clip(ctx, item, width));
}

async function drawTicket(ticket: TicketArt) {
  await Promise.all([
    document.fonts.load(`400 80px Anton`, ticket.event.toUpperCase()),
    document.fonts.load(`700 40px "Inter Tight Variable"`, ticket.holder),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  const backdrop = ctx.createLinearGradient(0, 0, W, H);
  backdrop.addColorStop(0, "#d10a17");
  backdrop.addColorStop(0.55, "#6d050d");
  backdrop.addColorStop(1, "#230104");
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, W, H);

  const card = { x: 36, y: 36, w: W - 72, h: H - 72 };
  const left = 96;
  const width = W - left * 2;
  ctx.save();
  roundedPath(ctx, card.x, card.y, card.w, card.h, 48);
  ctx.clip();
  ctx.fillStyle = "#100c0d";
  ctx.fillRect(card.x, card.y, card.w, card.h);

  const banner = ticket.banner ? await loadImage(ticket.banner).catch(() => null) : null;
  const bannerHeight = banner ? Math.min(540, Math.max(420, (card.w * banner.naturalHeight) / banner.naturalWidth)) : 540;
  if (banner) {
    drawImageFit(ctx, banner, card.x, card.y, card.w, bannerHeight, "cover");
  } else {
    const glow = ctx.createRadialGradient(W / 2, 260, 40, W / 2, 300, 620);
    glow.addColorStop(0, "#e50914");
    glow.addColorStop(1, "#3a0207");
    ctx.fillStyle = glow;
    ctx.fillRect(card.x, card.y, card.w, bannerHeight);
    const cupid = await loadImage("/hero/cupido.webp").catch(() => null);
    // Começa um pouco acima do cartão: a primeira linha da imagem do cupido fica de fora.
    if (cupid) drawImageFit(ctx, cupid, card.x, card.y - 6, card.w, bannerHeight + 6, "contain");
  }
  const bannerEnd = card.y + bannerHeight;
  const fade = ctx.createLinearGradient(0, bannerEnd - 150, 0, bannerEnd);
  fade.addColorStop(0, "rgba(16, 12, 13, 0)");
  fade.addColorStop(1, "#100c0d");
  ctx.fillStyle = fade;
  ctx.fillRect(card.x, bannerEnd - 150, card.w, 151);
  ctx.restore();

  // Marca no canto do banner.
  ctx.textBaseline = "alphabetic";
  ctx.font = `700 40px ${SANS}`;
  const lovers = ctx.measureText("Lovers").width;
  const brand = lovers + ctx.measureText("App").width;
  ctx.fillStyle = "rgba(8, 5, 6, .72)";
  roundedPath(ctx, 72, 72, brand + 56, 72, 36);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.fillText("Lovers", 100, 122);
  ctx.fillStyle = "#ff4852";
  ctx.fillText("App", 100 + lovers, 122);

  if (ticket.test) {
    ctx.font = `800 28px ${SANS}`;
    const text = "INGRESSO DE TESTE";
    const w = ctx.measureText(text).width + 48;
    ctx.fillStyle = "#f5a900";
    roundedPath(ctx, W - 72 - w, 78, w, 60, 30);
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.fillText(text, W - 72 - w + 24, 118);
  }

  // Nome comprido diminui a letra antes de ser cortado.
  let size = 80;
  let title: string[];
  for (;;) {
    ctx.font = `400 ${size}px ${DISPLAY}`;
    title = wrap(ctx, ticket.event.toUpperCase(), width, 2);
    if (size <= 52 || !title.some((item) => item.endsWith("…"))) break;
    size -= 4;
  }
  ctx.fillStyle = "#fff";
  let y = bannerEnd + size + 4;
  for (const item of title) {
    ctx.fillText(item, left, y);
    y += size * 1.15;
  }
  y -= size * 0.4;
  line(ctx, ticket.when, left, y, width, 40, 700, "#fff");
  if (ticket.place) line(ctx, ticket.place, left, y + 48, width, 34, 500, MUTED);

  line(ctx, "TITULAR", left, 912, width, 26, 800, ACCENT);
  line(ctx, ticket.holder, left, 976, width, 60, 750, "#fff");
  if (ticket.boughtBy) line(ctx, `Comprado por ${ticket.boughtBy}`, left, 1020, width, 28, 500, MUTED);

  const column = width / 3;
  [["SETOR", ticket.sector], ["TIPO", ticket.type], ["LOTE", ticket.lot]].forEach(([label, value], index) => {
    line(ctx, label, left + column * index, 1078, column - 20, 26, 800, ACCENT);
    line(ctx, value, left + column * index, 1126, column - 20, 38, 700, "#fff");
  });

  // Picote: meias-luas nas laterais e linha tracejada.
  const cut = 1180;
  ctx.fillStyle = backdrop;
  for (const x of [card.x, card.x + card.w]) {
    ctx.beginPath();
    ctx.arc(x, cut, 34, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#4a3b3f";
  ctx.lineWidth = 4;
  ctx.setLineDash([16, 16]);
  ctx.beginPath();
  ctx.moveTo(card.x + 56, cut);
  ctx.lineTo(card.x + card.w - 56, cut);
  ctx.stroke();
  ctx.setLineDash([]);

  const box = 540;
  ctx.fillStyle = "#fff";
  roundedPath(ctx, (W - box) / 2, 1228, box, box, 32);
  ctx.fill();
  const qr = await loadImage(ticket.qr);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, (W - box) / 2 + 20, 1248, box - 40, box - 40);
  ctx.imageSmoothingEnabled = true;

  ctx.textAlign = "center";
  line(ctx, "Mostre este QR Code na portaria. Vale uma única entrada.", W / 2, 1818, width, 28, 600, "#fff");
  line(ctx, `Ingresso nº ${ticket.number}`, W / 2, 1858, width, 24, 500, MUTED);
  return canvas;
}

async function toPdfImage(canvas: HTMLCanvasElement): Promise<PdfImage> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) throw new Error("Não foi possível gerar a imagem do ingresso.");
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
}

const drawn = new Map<string, Promise<PdfImage>>();

/** Cada ingresso é desenhado uma vez: o botão de todos aproveita o que o de cada um já fez. */
function ticketPage(ticket: TicketArt) {
  const key = JSON.stringify(ticket);
  let page = drawn.get(key);
  if (!page) {
    page = drawTicket(ticket).then(toPdfImage);
    drawn.set(key, page);
    page.catch(() => drawn.delete(key)); // falhou: o próximo toque tenta de novo
  }
  return page;
}

/** Um arquivo PDF com uma página por ingresso. */
export async function ticketsPdf(tickets: TicketArt[]) {
  const pages: PdfImage[] = [];
  for (const ticket of tickets) pages.push(await ticketPage(ticket));
  const name = tickets.length === 1 ? tickets[0].fileName : `ingressos-${tickets[0].slug}.pdf`;
  return new File([imagesToPdf(pages, W / 3, H / 3)], name, { type: "application/pdf" });
}
