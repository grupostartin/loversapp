"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { field, handle, type FormState } from "@/lib/forms";
import { applyCoupon, confirmPayment, removeCoupon, testMode, UserError } from "@/lib/orders";
import { tooMany } from "@/lib/rate-limit";

export async function couponAction(code: string, _state: FormState, data: FormData): Promise<FormState> {
  return handle(async () => {
    if (await tooMany("cupom", 15, 600_000)) throw new UserError("Muitas tentativas. Aguarde alguns minutos.");
    if (data.get("intent") === "remove") await removeCoupon(code);
    else await applyCoupon(code, field(data, "coupon", 40));
    revalidatePath(`/pedido/${code}`);
  });
}

export async function payAction(code: string, _state: FormState, _data: FormData): Promise<FormState> {
  return handle(async () => {
    const order = await db.order.findUnique({ where: { code } });
    if (!order) throw new UserError("Pedido não encontrado.");
    const free = order.totalCents === 0;
    if (!free && !testMode()) throw new UserError("Pagamento online ainda não disponível.");
    await confirmPayment(order.id, free ? "Gratuito" : "Teste", testMode());
    revalidatePath(`/pedido/${code}`);
  });
}
