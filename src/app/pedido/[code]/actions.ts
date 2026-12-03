"use server";

import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { field, handle, type FormState } from "@/lib/forms";
import { applyCoupon, confirmFreeOrder, removeCoupon, testMode, UserError } from "@/lib/orders";
import { providerNamed } from "@/lib/payment-providers";
import { startPayment, syncOrder, syncPayment } from "@/lib/payments";
import { tooMany } from "@/lib/rate-limit";
import { canSeeOrder, canTestPayments } from "@/lib/rules";
import { appUrl } from "@/lib/url";

async function ownOrder(code: string) {
  const user = await currentUser();
  if (!user) throw new UserError("Entre na sua conta para continuar.");
  const order = await db.order.findUnique({ where: { code } });
  if (!order || !canSeeOrder(user, order)) throw new UserError("Pedido não encontrado.");
  return order;
}

/** Barra quem não pode usar o pagamento de teste neste site. */
async function assertMayPay() {
  if (testMode() && !canTestPayments((await currentUser())?.role, process.env.APP_URL)) {
    throw new UserError("O pagamento online estará disponível em breve.");
  }
}

/** Toda ação do pedido atualiza a tela, mesmo quando termina em erro (ex.: a reserva acabou). */
async function onOrder(code: string, work: () => Promise<string | void>): Promise<FormState> {
  const state = await handle(work);
  revalidatePath(`/pedido/${code}`);
  return state;
}

export async function couponAction(code: string, _state: FormState, data: FormData) {
  return onOrder(code, async () => {
    if (await tooMany("cupom", 15, 600_000)) throw new UserError("Muitas tentativas. Aguarde alguns minutos.");
    await ownOrder(code);
    if (data.get("intent") === "remove") await removeCoupon(code);
    else await applyCoupon(code, field(data, "coupon", 40));
  });
}

export async function payAction(code: string, _state: FormState, data: FormData) {
  return onOrder(code, async () => {
    if (await tooMany("pagamento", 30, 600_000)) throw new UserError("Muitas tentativas. Aguarde alguns minutos.");
    const order = await ownOrder(code);
    const method = field(data, "method", 10);
    if (method === "FREE") await confirmFreeOrder(order.id);
    else if (method === "PIX" || method === "CARD") {
      await assertMayPay();
      await startPayment(order.id, method, `${await appUrl()}/pedido/${code}`);
    } else throw new UserError("Escolha a forma de pagamento.");
  });
}

export async function checkAction(code: string, _state: FormState, _data: FormData) {
  return onOrder(code, async () => {
    if (await tooMany("conferir", 30, 600_000)) throw new UserError("Muitas tentativas. Aguarde alguns minutos.");
    const order = await ownOrder(code);
    await syncOrder(order.id);
    const after = await db.order.findUniqueOrThrow({ where: { id: order.id }, select: { status: true } });
    if (after.status !== "PAID") return "Ainda não identificamos o pagamento. Pode levar alguns instantes.";
  });
}

/** Só no modo de teste: faz de conta que o comprador pagou a cobrança. */
export async function simulateAction(code: string, _state: FormState, data: FormData) {
  return onOrder(code, async () => {
    if (!testMode()) throw new UserError("Disponível só no modo de teste.");
    await assertMayPay();
    const order = await ownOrder(code);
    const payment = await db.payment.findFirst({ where: { id: field(data, "paymentId", 40), orderId: order.id } });
    const provider = payment && providerNamed(payment.provider);
    if (!payment || !provider?.isTest || !provider.simulate) throw new UserError("Cobrança não encontrada.");
    try {
      await provider.simulate({
        reference: payment.id,
        externalId: payment.externalId,
        transactionId: payment.transactionId,
        amountCents: payment.baseCents + payment.feeCents,
      });
      await syncPayment(payment.id);
    } catch (error) {
      console.error("Falha ao simular o pagamento", payment.id, error);
      throw new UserError("O ambiente de testes recusou a simulação. Tente de novo.");
    }
  });
}
