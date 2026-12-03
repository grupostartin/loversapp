"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { field, handle, required, type FormState } from "@/lib/forms";
import { createReservedOrder, releaseUserReservations, resolveSelection, UserError } from "@/lib/orders";
import { tooMany } from "@/lib/rate-limit";
import { buildHolders, isValidCpf, onlyDigits } from "@/lib/rules";

export async function createOrder(eventId: string, _state: FormState, data: FormData): Promise<FormState> {
  return handle(async () => {
    if (await tooMany("pedido", 20, 600_000)) throw new UserError("Muitas tentativas. Aguarde alguns minutos.");
    const event = await db.event.findUnique({ where: { id: eventId } });
    const user = await currentUser();
    if (!user) throw new UserError("Entre na sua conta para comprar.");
    if (!event || (!event.published && user.role !== "ADMIN")) throw new UserError("Evento indisponível.");

    const name = required(data, "name", "nome completo", 120);
    const cpf = onlyDigits(required(data, "cpf", "CPF"));
    const email = required(data, "email", "e-mail", 160).toLowerCase();
    const phone = onlyDigits(field(data, "phone", 30));
    if (!isValidCpf(cpf)) throw new UserError("CPF inválido.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("E-mail inválido.");
    if (phone.length < 10 || phone.length > 13) throw new UserError("Informe o WhatsApp com DDD.");

    const selection = [...data.entries()]
      .filter(([key]) => key.startsWith("q_"))
      .map(([key, value]) => ({ priceId: key.slice(2), quantity: Number(value) }));
    // A compra anterior ainda não paga deste evento volta para a venda antes de contar o que há.
    await releaseUserReservations(user.id, eventId);
    const items = await resolveSelection(eventId, selection);
    const people = buildHolders(
      // Uma promoção pede um participante para cada ingresso que entrega.
      items.map((item) => ({ priceId: item.priceId, quantity: item.quantity * item.people })),
      { name, cpf, birthDate: field(data, "birthDate", 10) },
      field(data, "mine", 80),
      (key) => field(data, key, 120),
    );
    if ("error" in people) throw new UserError(people.error);

    const ref = (await cookies()).get("la_ref")?.value;
    const promoter = ref ? await db.promoter.findFirst({ where: { slug: ref, user: { active: true } } }) : null;

    const order = await createReservedOrder(
      { eventId, userId: user.id, promoterId: promoter?.id, buyerName: name, buyerCpf: cpf, buyerEmail: email, buyerPhone: phone },
      items.map(({ label: _label, ...item }) => ({ ...item, holders: people.holders[item.priceId] })),
    );
    redirect(`/pedido/${order.code}`);
  });
}
