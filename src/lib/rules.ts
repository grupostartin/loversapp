// Regras de negócio puras (sem banco), cobertas por tests/rules.test.ts.

export type LotModeName = "QUANTITY_OR_DATE" | "QUANTITY" | "MANUAL";
export type DiscountTypeName = "PERCENT" | "FIXED";

export interface LotLike {
  position: number;
  quantity: number;
  sold: number;
  startsAt?: Date | null;
  endsAt: Date | null;
  manualOpen: boolean;
  closed: boolean;
}

export type LotStatus = "ACTIVE" | "WAITING" | "SCHEDULED" | "SOLD_OUT" | "EXPIRED" | "CLOSED";

function isAvailable(lot: LotLike, mode: LotModeName, now: Date): boolean {
  if (lot.closed || lot.sold >= lot.quantity) return false;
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
  if (mode === "QUANTITY_OR_DATE" && lot.endsAt && now >= lot.endsAt) return "EXPIRED";
  if (mode !== "MANUAL" && notStarted(lot, now)) return "SCHEDULED";
  return "WAITING";
}

/** Valor do desconto em centavos, nunca maior que a base. PERCENT usa 0–100. */
export function discountCents(base: number, type: DiscountTypeName, value: number): number {
  const raw = type === "PERCENT" ? Math.round((base * Math.min(value, 100)) / 100) : value;
  return Math.max(0, Math.min(base, raw));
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

export function slugify(value: string): string {
  return searchableName(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
