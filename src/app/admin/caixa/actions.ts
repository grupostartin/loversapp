"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { fromLocalInput, parseMoney } from "@/lib/format";
import { field, handle, required, type FormState } from "@/lib/forms";
import { UserError } from "@/lib/orders";

/** Cria (id nulo) ou edita um lançamento. Só o administrador. */
export async function saveEntry(id: string | null, _state: FormState, data: FormData): Promise<FormState> {
  await requireRole("ADMIN");
  return handle(async () => {
    const amountCents = parseMoney(field(data, "amount"));
    if (!amountCents) throw new UserError("Valor inválido.");
    const when = field(data, "date");
    const date = when ? fromLocalInput(when) : new Date();
    if (!date) throw new UserError("Data inválida.");
    const values = {
      type: field(data, "type") === "INCOME" ? ("INCOME" as const) : ("EXPENSE" as const),
      category: required(data, "category", "categoria", 40),
      description: required(data, "description", "descrição", 200),
      method: field(data, "method", 20),
      amountCents,
      eventId: field(data, "eventId") || null,
      date,
    };
    if (id) {
      // Lançamentos automáticos (vendas e portaria) não podem ser alterados: precisam bater com os pedidos.
      const changed = await db.cashEntry.updateMany({ where: { id, source: "MANUAL" }, data: values });
      if (changed.count !== 1) throw new UserError("Este lançamento não pode ser editado.");
    } else {
      await db.cashEntry.create({ data: values });
    }
    revalidatePath("/admin", "layout");
    return "Lançamento salvo.";
  });
}

export async function deleteEntry(id: string, _state: FormState, _data: FormData): Promise<FormState> {
  await requireRole("ADMIN");
  return handle(async () => {
    await db.cashEntry.deleteMany({ where: { id, source: "MANUAL" } });
    revalidatePath("/admin", "layout");
  });
}
