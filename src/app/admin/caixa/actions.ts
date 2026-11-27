"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { fromLocalInput, parseMoney } from "@/lib/format";
import { field, handle, required, type FormState } from "@/lib/forms";
import { UserError } from "@/lib/orders";

export async function addEntry(_state: FormState, data: FormData): Promise<FormState> {
  await requireRole("ADMIN");
  return handle(async () => {
    const amountCents = parseMoney(field(data, "amount"));
    if (!amountCents) throw new UserError("Valor inválido.");
    const when = field(data, "date");
    await db.cashEntry.create({
      data: {
        type: field(data, "type") === "INCOME" ? "INCOME" : "EXPENSE",
        category: required(data, "category", "categoria", 40),
        description: required(data, "description", "descrição", 200),
        method: field(data, "method", 20),
        amountCents,
        eventId: field(data, "eventId") || null,
        date: (when && fromLocalInput(when)) || new Date(),
      },
    });
    revalidatePath("/admin/caixa");
    return "Lançamento salvo.";
  });
}

export async function deleteEntry(_state: FormState, data: FormData): Promise<FormState> {
  await requireRole("ADMIN");
  return handle(async () => {
    // Lançamentos automáticos (vendas e portaria) não podem ser apagados.
    await db.cashEntry.deleteMany({ where: { id: field(data, "id"), source: "MANUAL" } });
    revalidatePath("/admin/caixa");
  });
}
