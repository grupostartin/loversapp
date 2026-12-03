// O que cada provedor de pagamento precisa saber fazer. O resto do site só conversa com esta interface,
// para trocar de provedor sem mexer em pedido, estoque ou tela.
import { asaasLiveReady, asaasPix, asaasPixLive, asaasSandboxReady } from "./asaas";
import { liveMode, testMode } from "./orders";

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
  /** Encerrada no provedor sem pagamento: não pode mais ser paga. */
  | { status: "CLOSED" }
  /** `amountCents` é o valor da venda; `paidCents`, o que saiu do comprador com a taxa do provedor. */
  | { status: "PAID"; amountCents: number; paidCents?: number; transactionId?: string; receiptUrl?: string };

/** "PROCESSING": pedido aceito, o dinheiro ainda não voltou. "LATER": recusado só por agora, vale insistir. */
export type RefundOutcome = "DONE" | "PROCESSING" | "LATER";

export interface PaymentProvider {
  name: string;
  method: Method;
  isTest: boolean;
  /** O provedor soma a própria taxa na página dele: o site cobra só o preço, sem somar nada. */
  addsOwnFee: boolean;
  /** Ausente: sempre disponível. `false` quando falta a chave: as cobranças dele ficam paradas, sem consulta. */
  ready?(): boolean;
  create(request: ChargeRequest): Promise<Charge>;
  /** Pergunta ao provedor a situação da cobrança. É a única fonte aceita para liberar ingresso. */
  check(charge: ChargeRef): Promise<ChargeState>;
  /** Ausente quando o provedor só estorna pelo aplicativo dele. Falha lança erro. Chamar de novo não pode devolver duas vezes. */
  refund?(charge: ChargeRef): Promise<RefundOutcome>;
  /** Impede que uma cobrança sem uso ainda seja paga. `false` se ela já não pode ser encerrada. */
  close?(charge: ChargeRef): Promise<boolean>;
  /** Só em ambiente de teste: faz de conta que o comprador pagou. */
  simulate?(charge: ChargeRef): Promise<void>;
}

// ---------------------------------------------------------------- Simuladores (PAYMENT_MODE=test, sem chave)

type Simulated = { status: "PENDING" | "PAID" | "REFUNDED" | "CLOSED"; amountCents: number; paidCents: number; refundFails: boolean; refundWaits: number };
const globalForSimulator = globalThis as unknown as { laSimulator?: Map<string, Simulated> };
// Fica só na memória: reiniciar o site apaga os pagamentos simulados.
const simulated = (globalForSimulator.laSimulator ??= new Map<string, Simulated>());

function entry(reference: string, amountCents: number): Simulated {
  let item = simulated.get(reference);
  if (!item) simulated.set(reference, (item = { status: "PENDING", amountCents, paidCents: amountCents, refundFails: false, refundWaits: 0 }));
  return item;
}

async function simulatedState(charge: ChargeRef): Promise<ChargeState> {
  const item = simulated.get(charge.reference);
  if (!item || item.status === "PENDING") return { status: "PENDING" };
  if (item.status === "REFUNDED" || item.status === "CLOSED") return { status: item.status };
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

/** Imita a recusa temporária: o próximo pedido de estorno volta com "tente mais tarde". */
export function simulateRefundWait(reference: string) {
  entry(reference, 0).refundWaits = 1;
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
    if (item.refundWaits > 0) {
      item.refundWaits--;
      return "LATER";
    }
    item.status = "REFUNDED";
    return "DONE";
  },
  async close(charge) {
    const item = entry(charge.reference, charge.amountCents);
    if (item.status !== "PENDING") return item.status === "CLOSED";
    item.status = "CLOSED";
    return true;
  },
  async simulate(charge) {
    simulatePayment(simulatedPix, charge.reference, charge.amountCents);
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
  async simulate(charge) {
    simulatePayment(simulatedCard, charge.reference, charge.amountCents);
  },
};

// ---------------------------------------------------------------- Escolha

const ALL: PaymentProvider[] = [asaasPixLive, asaasPix, simulatedPix, simulatedCard];
const usable = () => ALL.filter((provider) => provider.ready?.() ?? true);

/** Provedores cujas cobranças sem uso o site consegue encerrar. */
export const closingProviders = () => usable().filter((provider) => provider.close).map((provider) => provider.name);

/** Provedores que devolvem o dinheiro por sistema. */
export const refundingProviders = () => usable().filter((provider) => provider.refund).map((provider) => provider.name);

/** Quem cuida de uma cobrança já criada. Vale com o pagamento desligado, para confirmar e devolver. */
export const providerNamed = (name: string) => usable().find((provider) => provider.name === name) ?? null;

/** Provedor que recebe novas cobranças desta forma de pagamento, ou null se ela está desligada. */
export function providerFor(method: Method): PaymentProvider | null {
  // No ar, com dinheiro de verdade, só o Pix: o cartão (InfinitePay) ainda não entrou.
  if (liveMode()) return method === "PIX" && asaasLiveReady() ? asaasPixLive : null;
  if (!testMode()) return null;
  if (method === "CARD") return simulatedCard;
  // Com uma chave de sandbox, o Pix de teste passa pelo Asaas; sem ela, é simulado dentro do site.
  return asaasSandboxReady() ? asaasPix : simulatedPix;
}
