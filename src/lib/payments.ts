// Cobranças: criar, conferir no provedor, liberar o ingresso e devolver dinheiro.
import type { Payment } from "@/generated/prisma/client";
import { db } from "./db";
import { assertNotSuspended, assertReserved, cancelOrder, issueOrder, lockOrder, releaseExpired, Unavailable, UserError } from "./orders";
import { closingProviders, refundingProviders, providerFor, providerNamed, type ChargeRef, type ChargeState, type Method, type RefundOutcome } from "./payment-providers";
import { withFee } from "./rules";

export const METHOD_LABEL: Record<Method, string> = { PIX: "Pix", CARD: "Cartão" };
const METHODS: Method[] = ["PIX", "CARD"];

// Os mesmos valores iniciais do esquema, enquanto o admin não salva a taxa. Ler não grava nada.
const DEFAULT_FEES = { id: 1, pixFeeCents: 159, pixFeeBps: 0 };
export const feeSettings = async () => (await db.paymentSettings.findUnique({ where: { id: 1 } })) ?? DEFAULT_FEES;

const chargeRef = (payment: Payment): ChargeRef => ({
  reference: payment.id,
  externalId: payment.externalId,
  transactionId: payment.transactionId,
  amountCents: payment.baseCents + payment.feeCents,
});

/** Formas de pagamento ligadas, com o valor que o site vai cobrar em cada uma. */
export async function paymentOptions(totalCents: number) {
  const fees = await feeSettings();
  return METHODS.flatMap((method) => {
    const provider = providerFor(method);
    if (!provider) return [];
    // A taxa do site vale para o Pix. No cartão quem soma é o provedor: somar aqui cobraria duas vezes.
    const price =
      method === "PIX" && !provider.addsOwnFee
        ? withFee(totalCents, fees.pixFeeCents, fees.pixFeeBps)
        : { amountCents: totalCents, feeCents: 0 };
    return [{ method, provider, ...price }];
  });
}

/** Cria (ou reaproveita) a cobrança do pedido na forma escolhida. */
export async function startPayment(orderId: string, method: Method, returnUrl: string) {
  await releaseExpired();
  const found = await db.order.findUnique({ where: { id: orderId }, select: { totalCents: true } });
  if (!found) throw new UserError("Pedido não encontrado.");
  const option = (await paymentOptions(found.totalCents)).find((item) => item.method === method);
  if (!option) throw new UserError("Esta forma de pagamento não está disponível.");

  // Com o pedido travado, dois toques no botão não geram duas cobranças.
  const { payment, order, reused } = await db.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    assertReserved(order);
    await assertNotSuspended(tx, order.eventId);
    if (order.totalCents === 0) throw new UserError("Este pedido não tem valor a pagar.");
    if (order.totalCents !== found.totalCents) throw new UserError("O valor do pedido mudou. Tente de novo.");

    const same = { orderId, method, provider: option.provider.name, baseCents: order.totalCents, feeCents: option.feeCents };
    const creating = await tx.payment.findFirst({
      where: { ...same, status: "PENDING", externalId: null, createdAt: { gt: new Date(Date.now() - 30_000) } },
    });
    if (creating) throw new UserError("A cobrança está sendo gerada. Aguarde alguns segundos.");
    const ready = await tx.payment.findFirst({
      where: { ...same, status: { in: ["PENDING", "EXPIRED"] }, externalId: { not: null }, closedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
    // A tela mostra uma cobrança por vez; as outras continuam sendo reconhecidas se forem pagas.
    await tx.payment.updateMany({ where: { orderId, status: "PENDING" }, data: { status: "EXPIRED" } });
    if (ready) {
      await tx.payment.update({ where: { id: ready.id }, data: { status: "PENDING" } });
      return { payment: ready, order, reused: true };
    }
    const payment = await tx.payment.create({
      data: { ...same, isTest: option.provider.isTest, expiresAt: order.reservedUntil! },
    });
    return { payment, order, reused: false };
  });
  if (reused) return payment.id;

  try {
    const event = await db.event.findUniqueOrThrow({ where: { id: order.eventId }, select: { title: true } });
    const what = order.items.length === 0 ? "Produtos" : order.products.length ? "Ingressos e produtos" : "Ingressos";
    const charge = await option.provider.create({
      reference: payment.id,
      amountCents: option.amountCents,
      description: `${what} - ${event.title}`,
      expiresAt: payment.expiresAt,
      buyer: { name: order.buyerName, cpf: order.buyerCpf, email: order.buyerEmail, phone: order.buyerPhone },
      returnUrl,
    });
    await db.payment.update({ where: { id: payment.id }, data: charge });
  } catch (error) {
    await db.payment.update({ where: { id: payment.id }, data: { status: "EXPIRED" } });
    console.error("Falha ao criar cobrança", payment.id, error);
    if (error instanceof UserError) throw error; // o provedor já disse o motivo em palavras para o comprador
    throw new UserError("Não foi possível gerar o pagamento agora. Tente de novo.");
  }
  return payment.id;
}

type Paid = Extract<ChargeState, { status: "PAID" }>;

/**
 * Registra o dinheiro que entrou. Libera o ingresso se der; se não der, marca para devolução.
 * Pode ser chamada quantas vezes for: só a primeira muda alguma coisa.
 * Retorna o id da cobrança quando ela precisa ser devolvida.
 */
async function settle(paymentId: string, state: Paid, unavailable?: string): Promise<string | null> {
  return db.$transaction(async (tx) => {
    const { orderId } = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, select: { orderId: true } });
    const order = await lockOrder(tx, orderId);
    // Lida de novo com o pedido travado: outro aviso pode ter processado enquanto esperávamos.
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (payment.status !== "PENDING" && payment.status !== "EXPIRED") return null;

    const refundReason =
      unavailable ??
      (order.status === "PAID"
        ? "Pedido pago duas vezes"
        : order.status === "CANCELLED"
          ? "Pagamento de um pedido cancelado"
          : payment.baseCents !== order.totalCents
            ? "O valor do pedido mudou depois de gerada a cobrança"
            : state.amountCents < payment.baseCents + payment.feeCents
              ? "Valor pago menor que o da cobrança"
              : null);

    await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: refundReason ? "REFUND_PENDING" : "PAID",
        refundReason: refundReason ?? "",
        paidAt: new Date(),
        paidCents: state.paidCents ?? state.amountCents,
        transactionId: state.transactionId ?? payment.transactionId,
        receiptUrl: state.receiptUrl ?? payment.receiptUrl,
      },
    });
    if (refundReason) return paymentId;
    // `issueOrder` expira as outras cobranças pendentes; esta já saiu de pendente.
    await issueOrder(tx, order, METHOD_LABEL[payment.method], payment.isTest);
    return null;
  });
}

async function receive(paymentId: string, state: Paid) {
  let refund: string | null;
  try {
    refund = await settle(paymentId, state);
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
    // A emissão foi desfeita por inteiro; agora só registra o dinheiro para devolver.
    refund = await settle(paymentId, state, error.message);
  }
  if (refund) await runRefund(refund);
}

/** Pergunta ao provedor e aplica o que ele responder. É o que os avisos (webhooks) vão chamar. */
export async function syncPayment(paymentId: string) {
  const payment = await db.payment.findUnique({ where: { id: paymentId } });
  if (!payment || payment.status === "REFUNDED" || payment.status === "PAID") return;
  const provider = providerNamed(payment.provider);
  if (!provider) return;
  const state = await provider.check(chargeRef(payment));
  if (payment.status === "REFUND_PENDING") {
    if (state.status === "REFUNDED") await finishRefund(payment.id);
  } else if (state.status === "PAID") {
    await receive(payment.id, state);
  } else if (state.status === "CLOSED") {
    await db.payment.updateMany({
      where: { id: payment.id, status: { in: ["PENDING", "EXPIRED"] } },
      data: { status: "EXPIRED", closedAt: new Date() },
    });
  }
}

/** Encerra no provedor uma cobrança que não serve mais. Antes confere: se já foi paga, vale o pagamento. */
export async function closeCharge(paymentId: string) {
  await syncPayment(paymentId);
  const payment = await db.payment.findUnique({ where: { id: paymentId } });
  if (!payment || payment.status !== "EXPIRED" || payment.closedAt || !payment.externalId) return;
  const provider = providerNamed(payment.provider);
  if (!provider?.close || !(await provider.close(chargeRef(payment)))) return;
  await db.payment.update({ where: { id: paymentId }, data: { closedAt: new Date() } });
}

/** Dá a devolução por feita e lança no caixa a taxa que o provedor não devolve. */
export async function finishRefund(paymentId: string) {
  await db.$transaction(async (tx) => {
    const done = await tx.payment.updateMany({
      where: { id: paymentId, status: "REFUND_PENDING" },
      data: { status: "REFUNDED", refundedAt: new Date(), refundError: "", refundStarted: null },
    });
    if (done.count !== 1) return;
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { order: true } });
    if (payment.feeCents === 0) return;
    // O comprador recebe de volta a taxa que pagou, mas o provedor não a devolve ao vendedor.
    await tx.cashEntry.create({
      data: {
        eventId: payment.order.eventId,
        type: "EXPENSE",
        source: "ORDER",
        category: "Taxa de pagamento",
        description: `Taxa não devolvida no estorno de ${payment.order.buyerName}`,
        amountCents: payment.feeCents,
        method: METHOD_LABEL[payment.method],
        isTest: payment.isTest,
        orderId: payment.orderId,
      },
    });
  });
}

export type RefundResult = RefundOutcome | "MANUAL" | "FAILED" | "SKIPPED";

/** Tenta devolver pelo provedor. Se ele não estorna por sistema, ou recusar, continua na lista de pendentes. */
export async function runRefund(paymentId: string): Promise<RefundResult> {
  const payment = await db.payment.findUnique({ where: { id: paymentId } });
  if (!payment || payment.status !== "REFUND_PENDING") return "SKIPPED";
  const provider = providerNamed(payment.provider);
  if (!provider?.refund) return "MANUAL";

  // Só um processo por vez fala com o provedor sobre esta devolução.
  const claimed = await db.payment.updateMany({
    where: {
      id: paymentId,
      status: "REFUND_PENDING",
      OR: [{ refundStarted: null }, { refundStarted: { lt: new Date(Date.now() - 10 * 60_000) } }],
    },
    data: { refundStarted: new Date() },
  });
  if (claimed.count !== 1) return "SKIPPED";
  let outcome: RefundOutcome;
  try {
    outcome = await provider.refund(chargeRef(payment));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db.payment.update({ where: { id: paymentId }, data: { refundStarted: null, refundError: message.slice(0, 200) } });
    return "FAILED";
  }
  if (outcome === "DONE") {
    await finishRefund(paymentId);
  } else {
    // Continua pendente. Aceita: a conferência periódica dá baixa quando o provedor concluir.
    // Adiada: solta a trava, e a mesma conferência pede de novo.
    await db.payment.updateMany({
      where: { id: paymentId, status: "REFUND_PENDING" },
      data: { refundError: "", ...(outcome === "LATER" ? { refundStarted: null } : {}) },
    });
  }
  return outcome;
}

/** Cancela o pedido e já tenta devolver o dinheiro. */
export async function cancelAndRefund(orderId: string) {
  const results: RefundResult[] = [];
  for (const id of await cancelOrder(orderId)) results.push(await runRefund(id));
  return results;
}

/** Confere as cobranças de um pedido no provedor. */
export async function syncOrder(orderId: string) {
  const open = await db.payment.findMany({ where: { orderId, status: { in: ["PENDING", "EXPIRED"] } }, select: { id: true } });
  for (const { id } of open) await syncPayment(id);
}

/**
 * Apaga no provedor as cobranças que não podem mais ser pagas: pedido pago, cancelado ou com a reserva
 * vencida. Com `since`, só as que venceram a partir dali.
 */
async function closeUnused(since?: Date) {
  const unused = await db.payment.findMany({
    where: {
      provider: { in: closingProviders() },
      status: "EXPIRED",
      closedAt: null,
      externalId: { not: null },
      order: { status: { in: ["PAID", "CANCELLED", "EXPIRED"] } },
      ...(since ? { expiresAt: { gt: since } } : {}),
    },
    select: { id: true },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  for (const { id } of unused) await attempt(id, () => closeCharge(id));
}

/**
 * Roda a cada poucos segundos: reserva vencida devolve o ingresso para o lote e o Pix dela deixa de
 * valer na hora. O que falhar aqui a conferência completa tenta de novo.
 */
export async function expireReservations() {
  await releaseExpired();
  await closeUnused(new Date(Date.now() - 10 * 60_000));
}

/**
 * Rotina de segurança, para o caso de um aviso do provedor se perder: libera reservas vencidas, confere
 * cobranças recentes, encerra as que não servem mais e acompanha as devoluções.
 */
export async function reconcile() {
  await releaseExpired();
  const recent = await db.payment.findMany({
    where: {
      externalId: { not: null },
      closedAt: null,
      OR: [{ status: "PENDING" }, { status: "EXPIRED", expiresAt: { gt: new Date(Date.now() - 2 * 3600_000) } }],
    },
    select: { id: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  for (const { id } of recent) await attempt(id, () => syncPayment(id));

  await closeUnused();

  // Só quem estorna por sistema: as devoluções manuais ficam pendentes por dias e ocupariam a fila.
  const untried = await db.payment.findMany({
    where: { provider: { in: refundingProviders() }, status: "REFUND_PENDING", refundStarted: null, refundError: "" },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: 50,
  });
  for (const { id } of untried) await attempt(id, () => runRefund(id));

  // Devoluções em andamento, ou feitas à mão no painel do provedor.
  const waiting = (automatic: boolean) =>
    db.payment.findMany({
      where: {
        provider: automatic ? { in: refundingProviders() } : { notIn: refundingProviders() },
        status: "REFUND_PENDING",
        externalId: { not: null },
      },
      select: { id: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
  for (const { id } of [...(await waiting(true)), ...(await waiting(false))]) await attempt(id, () => syncPayment(id));
}

async function attempt(id: string, work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    console.error("Falha ao conferir a cobrança", id, error);
  }
}
