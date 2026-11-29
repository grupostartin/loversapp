"use server";

import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { field, handle, type FormState } from "@/lib/forms";
import { applyCoupon, confirmPayment, removeCoupon, testMode, UserError } from "@/lib/orders";
import { tooMany } from "@/lib/rate-limit";
import { canSeeOrder } from "@/lib/rules";

async function ownOrder(code: string) {
  const user = await currentUser();
  if (!user) throw new UserError("Entre na sua conta para continuar.");
  const order = await db.order.findUnique({ where: { code } });
  if (!order || !canSeeOrder(user, order)) throw new UserError("Pedido não encontrado.");
  return order;
}

export async function couponAction(code: string, _state: FormState, data: FormData): Promise<FormState> {
  return handle(async () => {
    if (await tooMany("cupom", 15, 600_000)) throw new UserError("Muitas tentativas. Aguarde alguns minutos.");
    await ownOrder(code);
    if (data.get("intent") === "remove") await removeCoupon(code);
    else await applyCoupon(code, field(data, "coupon", 40));
    revalidatePath(`/pedido/${code}`);
  });
}

export async function payAction(code: string, _state: FormState, _data: FormData): Promise<FormState> {
  return handle(async () => {
    const order = await ownOrder(code);
    const free = order.totalCents === 0;
    if (!free && !testMode()) throw new UserError("Pagamento online ainda não disponível.");
    await confirmPayment(order.id, free ? "Gratuito" : "Teste", testMode());
    revalidatePath(`/pedido/${code}`);
  });
}
