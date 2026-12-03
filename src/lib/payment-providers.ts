// O que cada provedor de pagamento precisa saber fazer. O resto do site só conversa com esta interface,
// para trocar de provedor sem mexer em pedido, estoque ou tela.
import { testMode } from "./orders";

export type Method = "PIX" | "CARD";

export interface ChargeRequest {
  reference: string; // id da cobrança no nosso banco
  amountCents: number;
  description: string;
  expiresAt: Date;
  buyer: { name: string; cpf: string; email: string; phone: string };
  returnUrl: string;
}

export interface Charge {
  externalId: string;
  pixPayload?: string; // "Pix copia e cola"; o QR Code é desenhado pelo site
  checkoutUrl?: string; // página do provedor (cartão)
}

export interface ChargeRef {
  reference: string;
  externalId: string | null;
  transactionId: string | null;
  amountCents: number;
}

export type ChargeState =
  | { status: "PENDING" }
  | { status: "REFUNDED" }
  /** `amountCents` é o valor da venda; `paidCents`, o que saiu do comprador com a taxa do provedor. */
  | { status: "PAID"; amountCents: number; paidCents?: number; transactionId?: string; receiptUrl?: string };

export interface PaymentProvider {
  name: string;
  method: Method;
  isTest: boolean;
  /** O provedor soma a própria taxa na página dele: o site cobra só o preço, sem somar nada. */
  addsOwnFee: boolean;
  create(request: ChargeRequest): Promise<Charge>;
  /** Pergunta ao provedor a situação da cobrança. É a única fonte aceita para liberar ingresso. */
  check(charge: ChargeRef): Promise<ChargeState>;
  /** Ausente quando o provedor só estorna pelo aplicativo dele. Falha lança erro. */
  refund?(charge: ChargeRef): Promise<void>;
}

// ---------------------------------------------------------------- Simuladores (PAYMENT_MODE=test)

type Simulated = { status: "PENDING" | "PAID" | "REFUNDED"; amountCents: number; paidCents: number; refundFails: boolean };
const globalForSimulator = globalThis as unknown as { laSimulator?: Map<string, Simulated> };
// Fica só na memória: reiniciar o site apaga os pagamentos simulados.
const simulated = (globalForSimulator.laSimulator ??= new Map<string, Simulated>());

function entry(reference: string, amountCents: number): Simulated {
  let item = simulated.get(reference);
  if (!item) simulated.set(reference, (item = { status: "PENDING", amountCents, paidCents: amountCents, refundFails: false }));
  return item;
}

async function simulatedState(charge: ChargeRef): Promise<ChargeState> {
  const item = simulated.get(charge.reference);
  if (!item || item.status === "PENDING") return { status: "PENDING" };
  if (item.status === "REFUNDED") return { status: "REFUNDED" };
  return { status: "PAID", amountCents: item.amountCents, paidCents: item.paidCents, transactionId: `sim_tx_${charge.reference}` };
}

/** Faz de conta que o comprador pagou. `amountCents` permite imitar um valor errado. */
export function simulatePayment(provider: PaymentProvider, reference: string, amountCents: number) {
  const item = entry(reference, amountCents);
  item.status = "PAID";
  item.amountCents = amountCents;
  // No cartão, a taxa é somada pelo provedor: o comprador paga mais do que o preço.
  item.paidCents = provider.addsOwnFee ? Math.round(amountCents * 1.042) : amountCents;
}

/** Imita um estorno recusado por falta de saldo. */
export function simulateRefundFailure(reference: string, fails = true) {
  entry(reference, 0).refundFails = fails;
}

const simulatedPix: PaymentProvider = {
  name: "simulado-pix",
  method: "PIX",
  isTest: true,
  addsOwnFee: false,
  async create({ reference, amountCents }) {
    entry(reference, amountCents);
    return { externalId: `sim_${reference}`, pixPayload: `PIX DE TESTE - NAO PAGAR - ${reference}` };
  },
  check: simulatedState,
  async refund(charge) {
    const item = entry(charge.reference, charge.amountCents);
    if (item.refundFails) throw new Error("Saldo insuficiente para o estorno (simulado).");
    item.status = "REFUNDED";
  },
};

// Imita a InfinitePay: soma a taxa dela na própria página e não estorna por sistema.
const simulatedCard: PaymentProvider = {
  name: "simulado-cartao",
  method: "CARD",
  isTest: true,
  addsOwnFee: true,
  async create({ reference, amountCents }) {
    entry(reference, amountCents);
    return { externalId: `sim_${reference}` };
  },
  check: simulatedState,
};

// ---------------------------------------------------------------- Escolha

const ALL: PaymentProvider[] = [simulatedPix, simulatedCard];

export const providerNamed = (name: string) => ALL.find((provider) => provider.name === name) ?? null;

/** Provedor que recebe novas cobranças desta forma de pagamento, ou null se ela está desligada. */
export function providerFor(method: Method): PaymentProvider | null {
  // Asaas (Pix) e InfinitePay (cartão) entram aqui quando estiverem integrados.
  if (!testMode()) return null;
  return method === "PIX" ? simulatedPix : simulatedCard;
}
