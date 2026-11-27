"use server";

import { db } from "@/lib/db";
import { required } from "@/lib/forms";
import { dateTime } from "@/lib/format";
import { tooMany } from "@/lib/rate-limit";
import { onlyDigits } from "@/lib/rules";

export type SearchState = { error?: string; orders?: { code: string; title: string; date: string }[] };

export async function searchOrders(_state: SearchState, data: FormData): Promise<SearchState> {
  if (await tooMany("consulta", 8, 600_000)) return { error: "Muitas tentativas. Aguarde alguns minutos." };
  try {
    const cpf = onlyDigits(required(data, "cpf", "CPF"));
    const email = required(data, "email", "e-mail", 160).toLowerCase();
    const orders = await db.order.findMany({
      where: { buyerCpf: cpf, buyerEmail: email, status: { not: "CANCELLED" } },
      include: { event: true },
      orderBy: { createdAt: "desc" },
      take: 30,
    });
    if (orders.length === 0) return { error: "Nenhum pedido encontrado com esse CPF e e-mail." };
    return { orders: orders.map((o) => ({ code: o.code, title: o.event.title, date: dateTime(o.event.startsAt) })) };
  } catch (error) {
    return { error: (error as Error).message };
  }
}
