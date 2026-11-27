"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { fromLocalInput, parseMoney } from "@/lib/format";
import { field, handle, integer, required, type FormState } from "@/lib/forms";
import { UserError } from "@/lib/orders";

export async function createCoupon(_state: FormState, data: FormData): Promise<FormState> {
  await requireRole("ADMIN");
  return handle(async () => {
    const code = required(data, "code", "código", 40).toUpperCase().replace(/\s/g, "");
    const type = field(data, "type") === "FIXED" ? "FIXED" : "PERCENT";
    const value = type === "PERCENT" ? integer(data, "value", "Porcentagem", 1, 100) : parseMoney(field(data, "value"));
    if (!value) throw new UserError("Valor do desconto inválido.");
    const maxUses = field(data, "maxUses") ? integer(data, "maxUses", "Limite de usos", 1) : null;
    const until = field(data, "validUntil");
    await db.coupon.create({
      data: {
        code,
        type,
        value,
        maxUses,
        eventId: field(data, "eventId") || null,
        validUntil: until ? fromLocalInput(until) : null,
      },
    });
    revalidatePath("/admin/cupons");
    return `Cupom ${code} criado.`;
  });
}

export async function toggleCoupon(_state: FormState, data: FormData): Promise<FormState> {
  await requireRole("ADMIN");
  return handle(async () => {
    const coupon = await db.coupon.findUniqueOrThrow({ where: { id: field(data, "id") } });
    await db.coupon.update({ where: { id: coupon.id }, data: { active: !coupon.active } });
    revalidatePath("/admin/cupons");
  });
}
