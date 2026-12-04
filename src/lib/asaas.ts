// Pix pelo Asaas, no ambiente de testes (sandbox) e na produção. Cada ambiente só aceita a chave dele,
// reconhecida pelo começo: uma chave trocada de lugar fica sem efeito, em vez de cobrar sem querer.
import { createHash, timingSafeEqual } from "node:crypto";
import { UserError } from "./orders";
import type { ChargeRef, ChargeState, PaymentProvider } from "./payment-providers";
import { brasiliaDay, onlyDigits } from "./rules";

interface Environment {
  label: string;
  url: string;
  prefix: string;
}

const SANDBOX: Environment = { label: "sandbox", url: "https://api-sandbox.asaas.com/v3", prefix: "$aact_hmlg_" };
const PRODUCTION: Environment = { label: "produção", url: "https://api.asaas.com/v3", prefix: "$aact_prod_" };

/** A chave começa com `$`, que no `.env` precisa de uma barra na frente; quem não a remove é limpo aqui. */
function keyOf(environment: Environment): string {
  const key = (process.env.ASAAS_API_KEY ?? "").trim().replace(/^\\/, "");
  return key.startsWith(environment.prefix) ? key : "";
}

export const asaasSandboxReady = () => keyOf(SANDBOX) !== "";
export const asaasLiveReady = () => keyOf(PRODUCTION) !== "";

/** O Asaas exige um token de 32 caracteres ou mais para os avisos (webhooks). */
function webhookToken() {
  const token = (process.env.ASAAS_WEBHOOK_TOKEN ?? "").trim();
  return token.length >= 32 ? token : "";
}

export const asaasWebhookReady = () => webhookToken() !== "";

/** Confere o segredo que o Asaas manda no cabeçalho `asaas-access-token`. Sem token configurado, recusa tudo. */
export function asaasWebhookAuthorized(received: string | null) {
  const expected = webhookToken();
  const digest = (text: string) => createHash("sha256").update(text).digest();
  return expected !== "" && received !== null && timingSafeEqual(digest(received), digest(expected));
}

export class AsaasError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Call = <T>(method: "GET" | "POST" | "DELETE", path: string, body?: object) => Promise<T>;

function client(environment: Environment): Call {
  return async <T>(method: "GET" | "POST" | "DELETE", path: string, body?: object) => {
    const key = keyOf(environment);
    if (!key) throw new Error(`Chave de ${environment.label} do Asaas não configurada.`);
    const response = await fetch(`${environment.url}${path}`, {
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
  };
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

async function find(asaas: Call, charge: ChargeRef) {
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
async function customerId(asaas: Call, buyer: { name: string; cpf: string }) {
  const cpfCnpj = onlyDigits(buyer.cpf);
  const found = await asaas<{ data: { id: string; deleted?: boolean }[] }>("GET", `/customers?cpfCnpj=${cpfCnpj}`);
  const existing = found.data.find((customer) => !customer.deleted);
  if (existing) return existing.id;
  return (await asaas<{ id: string }>("POST", "/customers", { name: buyer.name, cpfCnpj, notificationDisabled: true })).id;
}

function pixProvider(name: string, environment: Environment, ready: () => boolean): PaymentProvider {
  const asaas = client(environment);
  const remove = (id: string) => asaas("DELETE", `/payments/${encodeURIComponent(id)}`);
  const provider: PaymentProvider = {
    name,
    method: "PIX",
    isTest: environment === SANDBOX,
    addsOwnFee: false,
    ready,

    async create({ reference, amountCents, description, expiresAt, buyer }) {
      const payment = await asaas<AsaasPayment>("POST", "/payments", {
        customer: await customerId(asaas, buyer),
        billingType: "PIX",
        value: amountCents / 100,
        dueDate: brasiliaDay(expiresAt),
        externalReference: reference,
        description: description.slice(0, 500),
      }).catch((error) => {
        // O mínimo é da conta no Asaas: o valor é lido da própria recusa, em vez de fixado aqui.
        const minimum = error instanceof AsaasError ? /não pode ser menor que (R\$\s*[\d.]*\d,\d{2})/.exec(error.message)?.[1] : undefined;
        throw minimum ? new UserError(`O valor mínimo para pagar no Pix é ${minimum}.`) : error;
      });
      try {
        const qr = await asaas<{ payload: string }>("GET", `/payments/${payment.id}/pixQrCode`);
        return { externalId: payment.id, pixPayload: qr.payload };
      } catch (error) {
        await remove(payment.id).catch(() => {}); // sem QR Code o comprador não tem como pagar
        throw error;
      }
    },

    check: async (charge) => stateOf(await find(asaas, charge)),

    async refund(charge) {
      let payment = await find(asaas, charge);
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
      const payment = await find(asaas, charge);
      if (payment.deleted) return true;
      if (payment.status !== "PENDING" && payment.status !== "OVERDUE") return false;
      await remove(payment.id);
      return true;
    },
  };
  // Fazer de conta que o comprador pagou é coisa que o Asaas só oferece no sandbox.
  if (environment === SANDBOX) {
    provider.simulate = async (charge) => {
      const payment = await find(asaas, charge);
      await asaas("POST", `/sandbox/payment/${payment.id}/confirm`);
    };
  }
  return provider;
}

export const asaasPix = pixProvider("asaas-pix", SANDBOX, asaasSandboxReady);
export const asaasPixLive = pixProvider("asaas-pix-producao", PRODUCTION, asaasLiveReady);
