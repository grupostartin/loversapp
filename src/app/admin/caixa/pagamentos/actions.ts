"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseMoney } from "@/lib/format";
import { field, handle, type FormState } from "@/lib/forms";
import { UserError } from "@/lib/orders";
import { finishRefund, runRefund } from "@/lib/payments";

/** Toda ação daqui exige admin e atualiza as telas. */
async function admin(work: () => Promise<string | void>): Promise<FormState> {
  await requireRole("ADMIN");
  const state = await handle(work);
  revalidatePath("/admin", "layout");
  return state;
}

export async function saveFees(_state: FormState, data: FormData) {
  return admin(async () => {
    const pixFeeCents = parseMoney(field(data, "fixed") || "0");
    // "0,99" (por cento) vira 99 centésimos de porcento: a mesma conta de reais para centavos.
    const pixFeeBps = parseMoney(field(data, "percent").replace("%", "") || "0");
    if (pixFeeCents === null || pixFeeCents > 2000) throw new UserError("Valor fixo: use de 0 a 20,00.");
    if (pixFeeBps === null || pixFeeBps > 1500) throw new UserError("Percentual: use de 0 a 15.");
    await db.paymentSettings.upsert({ where: { id: 1 }, create: { id: 1, pixFeeCents, pixFeeBps }, update: { pixFeeCents, pixFeeBps } });
    return "Taxa salva. Vale para as próximas cobranças.";
  });
}

export async function retryRefund(_state: FormState, data: FormData) {
  return admin(async () => {
    const result = await runRefund(field(data, "paymentId", 40));
    if (result === "FAILED") throw new UserError("A devolução falhou de novo. Confira o saldo no provedor.");
    if (result === "SKIPPED") throw new UserError("Esta devolução já foi feita ou está em andamento.");
    if (result === "MANUAL") throw new UserError("Este estorno é feito no aplicativo do provedor.");
    if (result === "LATER") return "O provedor ainda não aceita a devolução. O site pede de novo em instantes.";
    return result === "PROCESSING" ? "Devolução pedida. O provedor ainda não concluiu." : "Dinheiro devolvido.";
  });
}

export async function markRefunded(_state: FormState, data: FormData) {
  return admin(() => finishRefund(field(data, "paymentId", 40)));
}
