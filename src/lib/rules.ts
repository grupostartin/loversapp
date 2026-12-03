// Regras de negócio puras (sem banco), cobertas por tests/rules.test.ts.

export type LotModeName = "QUANTITY_OR_DATE" | "QUANTITY" | "MANUAL";
export type DiscountTypeName = "PERCENT" | "FIXED";

export interface LotLike {
  position: number;
  quantity: number;
  sold: number;
  reserved?: number; // presos em pedidos aguardando pagamento
  startsAt?: Date | null;
  endsAt: Date | null;
  manualOpen: boolean;
  closed: boolean;
}

export type LotStatus = "ACTIVE" | "WAITING" | "SCHEDULED" | "SOLD_OUT" | "HELD" | "EXPIRED" | "CLOSED";

/** Quantos ainda podem ser comprados: o que está reservado conta como ocupado. */
export const lotFree = (lot: LotLike) => Math.max(0, lot.quantity - lot.sold - (lot.reserved ?? 0));

function isAvailable(lot: LotLike, mode: LotModeName, now: Date): boolean {
  if (lot.closed || lotFree(lot) === 0) return false;
  if (mode === "MANUAL") return lot.manualOpen;
  if (mode === "QUANTITY_OR_DATE" && lot.endsAt && now >= lot.endsAt) return false;
  return true;
}

const notStarted = (lot: LotLike, now: Date) => Boolean(lot.startsAt && now < lot.startsAt);

/** Lote que está à venda agora em um setor (ou null se não houver). */
export function activeLot<T extends LotLike>(lots: T[], mode: LotModeName, now = new Date()): T | null {
  const sorted = [...lots].sort((a, b) => a.position - b.position);
  const next = sorted.find((lot) => isAvailable(lot, mode, now)) ?? null;
  // A fila é em ordem: se o próximo lote ainda não abriu, nenhum lote posterior passa na frente.
  if (next && mode !== "MANUAL" && notStarted(next, now)) return null;
  return next;
}

export function lotStatus<T extends LotLike>(lot: T, lots: T[], mode: LotModeName, now = new Date()): LotStatus {
  if (activeLot(lots, mode, now) === lot) return "ACTIVE";
  if (lot.closed) return "CLOSED";
  if (lot.sold >= lot.quantity) return "SOLD_OUT";
  if (lotFree(lot) === 0) return "HELD";
  if (mode === "QUANTITY_OR_DATE" && lot.endsAt && now >= lot.endsAt) return "EXPIRED";
  if (mode !== "MANUAL" && notStarted(lot, now)) return "SCHEDULED";
  return "WAITING";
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

export function slugify(value: string): string {
  return searchableName(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
