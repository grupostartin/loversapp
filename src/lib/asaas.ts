// Pix pelo Asaas. Por enquanto só o ambiente de testes (sandbox): a produção entra junto com a virada
// para o ar, e até lá uma chave de produção é ignorada de propósito.
import type { ChargeRef, ChargeState, PaymentProvider } from "./payment-providers";
import { brasiliaDay, onlyDigits } from "./rules";

const SANDBOX_URL = "https://api-sandbox.asaas.com/v3";
const SANDBOX_PREFIX = "$aact_hmlg_";

/** A chave começa com `$`, que no `.env` precisa de uma barra na frente; quem não a remove é limpo aqui. */
function sandboxKey(): string {
  const key = (process.env.ASAAS_API_KEY ?? "").trim().replace(/^\\/, "");
  return key.startsWith(SANDBOX_PREFIX) ? key : "";
}

export const asaasSandboxReady = () => sandboxKey() !== "";

export class AsaasError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function asaas<T>(method: "GET" | "POST" | "DELETE", path: string, body?: object): Promise<T> {
  const key = sandboxKey();
  if (!key) throw new Error("Chave de sandbox do Asaas não configurada.");
  const response = await fetch(`${SANDBOX_URL}${path}`, {
    method,
    headers: { access_token: key, "User-Agent": "ingressos-web", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const answer = (await response.json().catch(() => null)) as { errors?: { description?: string }[] } | null;
  if (!response.ok || !answer) {
    const reason = answer?.errors?.map((error) => error.description).filter(Boolean).join(" ");
    throw new AsaasError(response.status, `Asaas: ${reason || `erro ${response.status}`}`);
  }
  return answer as T;
}

interface AsaasPayment {
  id: string;
  status: string;
  value: number;
  externalReference?: string | null;
  deleted?: boolean;
  transactionReceiptUrl?: string | null;
  refunds?: { status: string; value: number }[] | null;
}

const cents = (value: number) => Math.round(value * 100);

async function find(charge: ChargeRef) {
  if (!charge.externalId) throw new Error("Cobrança sem identificação no Asaas.");
  const payment = await asaas<AsaasPayment>("GET", `/payments/${encodeURIComponent(charge.externalId)}`);
  if (payment.externalReference !== charge.reference) throw new Error("A cobrança do Asaas é de outro pedido.");
  return payment;
}

function isRefunded(payment: AsaasPayment) {
  const returned = (payment.refunds ?? []).filter((refund) => refund.status === "DONE").reduce((sum, refund) => sum + cents(refund.value), 0);
  return payment.status === "REFUNDED" || returned >= cents(payment.value);
}

const isRefunding = (payment: AsaasPayment) =>
  payment.status === "REFUND_REQUESTED" ||
  payment.status === "REFUND_IN_PROGRESS" ||
  (payment.refunds ?? []).some((refund) => refund.status !== "CANCELLED" && refund.status !== "DONE");

function stateOf(payment: AsaasPayment): ChargeState {
  if (isRefunded(payment)) return { status: "REFUNDED" };
  // `CONFIRMED` no Pix é dinheiro ainda bloqueado pelo Asaas, que pode voltar ao pagador: não libera ingresso.
  if (payment.status === "RECEIVED") {
    return { status: "PAID", amountCents: cents(payment.value), receiptUrl: payment.transactionReceiptUrl ?? undefined };
  }
  return payment.deleted ? { status: "CLOSED" } : { status: "PENDING" };
}

/** O Asaas exige um cliente em toda cobrança. Vão só o nome e o CPF, sem avisos por e-mail ou SMS. */
async function customerId(buyer: { name: string; cpf: string }) {
  const cpfCnpj = onlyDigits(buyer.cpf);
  const found = await asaas<{ data: { id: string; deleted?: boolean }[] }>("GET", `/customers?cpfCnpj=${cpfCnpj}`);
  const existing = found.data.find((customer) => !customer.deleted);
  if (existing) return existing.id;
  return (await asaas<{ id: string }>("POST", "/customers", { name: buyer.name, cpfCnpj, notificationDisabled: true })).id;
}

const remove = (id: string) => asaas("DELETE", `/payments/${encodeURIComponent(id)}`);

export const asaasPix: PaymentProvider = {
  name: "asaas-pix",
  method: "PIX",
  isTest: true, // só existe o sandbox
  addsOwnFee: false,

  async create({ reference, amountCents, description, expiresAt, buyer }) {
    const payment = await asaas<AsaasPayment>("POST", "/payments", {
      customer: await customerId(buyer),
      billingType: "PIX",
      value: amountCents / 100,
      dueDate: brasiliaDay(expiresAt),
      externalReference: reference,
      description: description.slice(0, 500),
    });
    try {
      const qr = await asaas<{ payload: string }>("GET", `/payments/${payment.id}/pixQrCode`);
      return { externalId: payment.id, pixPayload: qr.payload };
    } catch (error) {
      await remove(payment.id).catch(() => {}); // sem QR Code o comprador não tem como pagar
      throw error;
    }
  },

  check: async (charge) => stateOf(await find(charge)),

  async refund(charge) {
    let payment = await find(charge);
    // Pergunta antes de pedir: repetir um estorno já pedido devolveria o dinheiro duas vezes.
    if (!isRefunded(payment) && !isRefunding(payment)) {
      try {
        payment = await asaas<AsaasPayment>("POST", `/payments/${payment.id}/refund`, { description: "Estorno de ingresso" });
      } catch (error) {
        // Logo depois do pagamento o Asaas recusa por alguns segundos.
        if (error instanceof AsaasError && error.status === 400 && /tente novamente/i.test(error.message)) return "LATER";
        throw error;
      }
    }
    return isRefunded(payment) ? "DONE" : "PROCESSING";
  },

  async close(charge) {
    const payment = await find(charge);
    if (payment.deleted) return true;
    if (payment.status !== "PENDING" && payment.status !== "OVERDUE") return false;
    await remove(payment.id);
    return true;
  },

  async simulate(charge) {
    const payment = await find(charge);
    await asaas("POST", `/sandbox/payment/${payment.id}/confirm`);
  },
};
