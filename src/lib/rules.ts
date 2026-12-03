// Regras de negócio puras (sem banco), cobertas por tests/rules.test.ts.

export type LotModeName = "QUANTITY_OR_DATE" | "QUANTITY" | "MANUAL";
export type DiscountTypeName = "PERCENT" | "FIXED";

/** Um ingresso à venda dentro de um lote: um tipo comum ou uma promoção. Cada um tem o próprio estoque. */
export interface LineLike {
  category: string;
  name?: string; // preenchido só na promoção
  people?: number; // ingressos por unidade
  couple?: boolean;
  quantity: number; // em unidades
  sold: number;
  reserved?: number; // presos em pedidos aguardando pagamento
}

export interface LotLike<L extends LineLike = LineLike> {
  position: number;
  startsAt?: Date | null;
  endsAt: Date | null;
  manualOpen: boolean;
  closed: boolean;
  prices: L[];
}

export type LotStatus = "ACTIVE" | "WAITING" | "SCHEDULED" | "SOLD_OUT" | "HELD" | "EXPIRED" | "CLOSED";
export type LineStatus = "ACTIVE" | "SOLD_OUT" | "HELD" | "WAITING";

export const MAX_PER_PRODUCT = 10;

/** Quanto de um produto ainda pode ser comprado. */
export const productFree = (product: { quantity: number; sold: number; reserved: number }) =>
  Math.max(0, product.quantity - product.sold - product.reserved);

/** Quantas unidades ainda podem ser compradas: o que está reservado conta como ocupado. */
export const lineFree = (line: LineLike) => Math.max(0, line.quantity - line.sold - (line.reserved ?? 0));

/** O mesmo ingresso em lotes diferentes. É por aqui que cada um vira de lote sozinho. */
export const lineKey = (line: LineLike) =>
  line.name ? `${searchableName(line.name)}|${line.couple ? "CASAL" : line.category}|${line.people ?? 1}` : line.category;

/** Lote em condição de vender, sem olhar o estoque nem a data de início. */
function lotOpen(lot: LotLike, mode: LotModeName, now: Date): boolean {
  if (lot.closed) return false;
  if (mode === "MANUAL") return lot.manualOpen;
  return !(mode === "QUANTITY_OR_DATE" && lot.endsAt && now >= lot.endsAt);
}

const notStarted = (lot: LotLike, now: Date) => Boolean(lot.startsAt && now < lot.startsAt);

/**
 * O que está à venda agora em um setor. Cada ingresso vira de lote sozinho: o de um lote posterior
 * só abre quando o mesmo ingresso acabou nos anteriores. Um ingresso que o lote anterior não tem
 * espera aquele lote inteiro acabar.
 */
export function linesOnSale<T extends LotLike>(lots: T[], mode: LotModeName, now = new Date()) {
  const sorted = [...lots].sort((a, b) => a.position - b.position);
  const result: { lot: T; line: T["prices"][number] }[] = [];
  sorted.forEach((lot, index) => {
    if (!lotOpen(lot, mode, now) || (mode !== "MANUAL" && notStarted(lot, now))) return;
    for (const line of lot.prices) {
      if (lineFree(line) === 0) continue;
      const key = lineKey(line);
      // No modo manual vale o que o admin abriu. Nos outros, a fila é em ordem, mesmo com o anterior programado.
      const waiting =
        mode !== "MANUAL" &&
        sorted.slice(0, index).some((earlier) => {
          if (!lotOpen(earlier, mode, now)) return false;
          const same = earlier.prices.filter((other) => lineKey(other) === key);
          return (same.length ? same : earlier.prices).some((other) => lineFree(other) > 0);
        });
      if (!waiting) result.push({ lot, line });
    }
  });
  return result;
}

export function lineStatus<T extends LotLike>(line: T["prices"][number], lots: T[], mode: LotModeName, now = new Date()): LineStatus {
  if (linesOnSale(lots, mode, now).some((sale) => sale.line === line)) return "ACTIVE";
  if (line.sold >= line.quantity) return "SOLD_OUT";
  return lineFree(line) === 0 ? "HELD" : "WAITING";
}

export function lotStatus<T extends LotLike>(lot: T, lots: T[], mode: LotModeName, now = new Date()): LotStatus {
  if (linesOnSale(lots, mode, now).some((sale) => sale.lot === lot)) return "ACTIVE";
  if (lot.closed) return "CLOSED";
  if (lot.prices.every((line) => line.sold >= line.quantity)) return "SOLD_OUT";
  if (lot.prices.every((line) => lineFree(line) === 0)) return "HELD";
  if (mode === "QUANTITY_OR_DATE" && lot.endsAt && now >= lot.endsAt) return "EXPIRED";
  if (mode !== "MANUAL" && notStarted(lot, now)) return "SCHEDULED";
  return "WAITING";
}

/** Totais em ingressos (pessoas): uma promoção de 2 conta 2. */
export function ticketTotals(lots: { prices: LineLike[] }[]) {
  const lines = lots.flatMap((lot) => lot.prices);
  const sum = (value: (line: LineLike) => number) => lines.reduce((total, line) => total + value(line) * (line.people ?? 1), 0);
  return { capacity: sum((line) => line.quantity), sold: sum((line) => line.sold), reserved: sum((line) => line.reserved ?? 0) };
}

/** Tipo do ingresso número `index` de um item comprado: no casal, um masculino e um feminino. */
export function seatCategory<C extends string>(item: { category: C; couple?: boolean }, index: number): C | "MASCULINO" | "FEMININO" {
  if (!item.couple) return item.category;
  return index % 2 === 0 ? "MASCULINO" : "FEMININO";
}

/** Valor do desconto em centavos, nunca maior que a base. PERCENT usa 0–100. */
export function discountCents(base: number, type: DiscountTypeName, value: number): number {
  const raw = type === "PERCENT" ? Math.round((base * Math.min(value, 100)) / 100) : value;
  return Math.max(0, Math.min(base, raw));
}

/** Por quanto tempo o ingresso e o cupom ficam presos esperando o pagamento. */
export const RESERVATION_MINUTES = 15;

/**
 * Valor a cobrar para o vendedor receber `base` depois da taxa: o comprador paga a diferença.
 * `bps` são centésimos de porcento (99 = 0,99%).
 */
export function withFee(base: number, fixedCents: number, bps: number): { amountCents: number; feeCents: number } {
  if (base <= 0) return { amountCents: 0, feeCents: 0 };
  const amountCents = Math.ceil(((base + fixedCents) * 10_000) / (10_000 - bps));
  return { amountCents, feeCents: amountCents - base };
}

export interface CouponLike {
  active: boolean;
  eventId: string | null;
  maxUses: number | null;
  uses: number;
  validUntil: Date | null;
}

/** Retorna o motivo da recusa, ou null se o cupom pode ser usado. */
export function couponProblem(coupon: CouponLike | null, eventId: string, now = new Date()): string | null {
  if (!coupon || !coupon.active) return "Cupom inválido.";
  if (coupon.eventId && coupon.eventId !== eventId) return "Este cupom não vale para este evento.";
  if (coupon.validUntil && now > coupon.validUntil) return "Cupom vencido.";
  if (coupon.maxUses !== null && coupon.uses >= coupon.maxUses) return "Cupom esgotado.";
  return null;
}

export interface ListRules {
  listFreeUntil: Date | null;
  doorPriceCents: number;
  listDiscountType: DiscountTypeName;
  listDiscountValue: number;
}

/**
 * Quanto uma pessoa da lista paga na portaria no horário `at`.
 * Até o horário limite (ou sem limite) entra de graça; depois paga o preço de portaria com desconto.
 */
export function listAmountDue(rules: ListRules, at: Date): number {
  if (!rules.listFreeUntil || at <= rules.listFreeUntil) return 0;
  return rules.doorPriceCents - discountCents(rules.doorPriceCents, rules.listDiscountType, rules.listDiscountValue);
}

export function searchableName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

export function isValidCpf(value: string): boolean {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += Number(cpf[i]) * (length + 1 - i);
    return ((sum * 10) % 11) % 10;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

/** "AAAA-MM-DD" -> Date à meia-noite UTC (coluna DATE). Recusa data inexistente, futura ou antes de 1900. */
export function parseBirthDate(value: string, now = new Date()): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return value >= "1900-01-01" && value <= brasiliaDay(now) ? date : null;
}

/** Dia em Brasília (UTC-3), no formato "AAAA-MM-DD". */
export const brasiliaDay = (at: Date) => new Date(at.getTime() - 3 * 3600_000).toISOString().slice(0, 10);

/** Idade completa no dia `at`. */
export function ageOn(birth: Date, at = new Date()): number {
  const born = birth.toISOString().slice(0, 10);
  const day = brasiliaDay(at);
  return Number(day.slice(0, 4)) - Number(born.slice(0, 4)) - (day.slice(5) < born.slice(5) ? 1 : 0);
}

/** Mostra só o miolo do CPF, o bastante para conferir com o documento. */
export const maskCpf = (cpf: string) => `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`;

/** Quem vai usar um ingresso. Só o ingresso do próprio comprador leva CPF. */
export type Holder = { name: string; birthDate: string; cpf?: string };

export type HolderResult = { holders: Record<string, Holder[]> } | { error: string };

/**
 * Monta os participantes de cada preço escolhido a partir dos campos do formulário.
 * `mine` ("<priceId>_<n>") indica o ingresso do comprador, que usa os dados dele.
 */
export function buildHolders(
  slots: { priceId: string; quantity: number }[],
  buyer: { name: string; cpf: string; birthDate: string },
  mine: string,
  read: (field: string) => string,
  now = new Date(),
): HolderResult {
  if (!parseBirthDate(buyer.birthDate, now)) return { error: "Informe uma data de nascimento válida." };
  const keys = slots.flatMap((s) => Array.from({ length: s.quantity }, (_, n) => `${s.priceId}_${n}`));
  const own = mine || keys[0];
  if (!keys.includes(own)) return { error: "Escolha qual ingresso é o seu." };

  const holders: Record<string, Holder[]> = {};
  let position = 0;
  for (const { priceId, quantity } of slots) {
    for (let n = 0; n < quantity; n++) {
      const key = `${priceId}_${n}`;
      position++;
      let holder: Holder = { ...buyer };
      if (key !== own) {
        const name = read(`p_${key}_name`).trim().slice(0, 120);
        const birthDate = read(`p_${key}_birth`);
        if (!name) return { error: `Preencha o nome da pessoa do ingresso ${position}.` };
        if (!parseBirthDate(birthDate, now)) {
          return { error: `Informe uma data de nascimento válida no ingresso ${position}.` };
        }
        holder = { name, birthDate };
      }
      (holders[priceId] ??= []).push(holder);
    }
  }
  return { holders };
}

/**
 * Destino depois de entrar ou criar conta. Só aceita caminho do próprio site,
 * para um link não conseguir mandar a pessoa para fora logo após o login.
 */
export function safeNext(value: string | undefined | null): string | null {
  if (!value?.startsWith("/")) return null;
  const base = "http://interno.invalid";
  const url = new URL(value, base);
  if (url.origin !== base || url.pathname.startsWith("//")) return null;
  return url.pathname + url.search;
}

/** Pedido e ingressos comprados: só o dono da conta ou o administrador. */
export const canSeeOrder = (user: { id: string; role: string }, order: { userId: string | null }) =>
  user.role === "ADMIN" || order.userId === user.id;

/**
 * No modo de teste qualquer clique "paga" o pedido. Em um site publicado, só o administrador pode testar;
 * os demais só no computador local. Sem `APP_URL` local declarado, vale a regra do site publicado.
 */
export const canTestPayments = (role: string | undefined, siteUrl = "") =>
  role === "ADMIN" || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/.test(siteUrl);

// ---------------------------------------------------------------- Situação do evento

export type EventStatusName = "ACTIVE" | "POSTPONED" | "CANCELLED";

export interface SaleEvent {
  status: EventStatusName;
  startsAt: Date;
  salesEndAt: Date | null;
}

/** Por quanto tempo depois do início o evento ainda conta como acontecendo. */
export const EVENT_HOURS = 12;

/** Até quando se vende online: o horário escolhido no evento ou, sem ele, 12 h depois do início. */
export const salesDeadline = (event: { startsAt: Date; salesEndAt: Date | null }) =>
  event.salesEndAt ?? new Date(event.startsAt.getTime() + EVENT_HOURS * 3600_000);

export type EventSituation = "OPEN" | "CLOSED" | "FINISHED" | "POSTPONED" | "CANCELLED";

export function eventSituation(event: SaleEvent, now = new Date()): EventSituation {
  if (event.status !== "ACTIVE") return event.status;
  const over = event.startsAt.getTime() + EVENT_HOURS * 3600_000;
  const deadline = salesDeadline(event).getTime();
  if (now.getTime() >= Math.max(over, deadline)) return "FINISHED";
  return now.getTime() >= deadline ? "CLOSED" : "OPEN";
}

export const SITUATION_LABEL: Record<EventSituation, string> = {
  OPEN: "À venda",
  CLOSED: "Vendas encerradas",
  FINISHED: "Finalizado",
  POSTPONED: "Adiado",
  CANCELLED: "Cancelado",
};

/** Por que não dá para comprar, ou null se as vendas estão abertas. */
export function salesProblem(event: SaleEvent, now = new Date()): string | null {
  return {
    OPEN: null,
    CLOSED: "As vendas online deste evento já encerraram.",
    FINISHED: "Este evento já aconteceu.",
    POSTPONED: "Este evento foi adiado e as vendas estão pausadas.",
    CANCELLED: "Este evento foi cancelado.",
  }[eventSituation(event, now)];
}

/** Prazos de desistência da política de reembolso (página /reembolso). */
export const REFUND_DAYS = 7;
export const REFUND_HOURS_BEFORE = 48;

/** A compra ainda permite desistir: até 7 dias depois de paga e faltando 48 h ou mais para o evento. */
export const canWithdraw = (paidAt: Date, startsAt: Date, now = new Date()) =>
  now.getTime() <= paidAt.getTime() + REFUND_DAYS * 86_400_000 &&
  now.getTime() <= startsAt.getTime() - REFUND_HOURS_BEFORE * 3600_000;

/** Compra paga há pouco: a página do pedido comemora. Depois disso, abre direto nos ingressos. */
export const justPaid = (status: string, paidAt: Date | null, now = new Date()) =>
  status === "PAID" && paidAt !== null && now.getTime() - paidAt.getTime() < 15 * 60_000;

export function slugify(value: string): string {
  return searchableName(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
