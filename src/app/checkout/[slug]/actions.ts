"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { assertCpfFree, claimCpf, readCpf, readPhone, rememberBuyer } from "@/lib/account";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { field, handle, required, type FormState } from "@/lib/forms";
import { createReservedOrder, releaseUserReservations, resolveProducts, resolveSelection, UserError } from "@/lib/orders";
import { tooMany } from "@/lib/rate-limit";
import { buildHolders } from "@/lib/rules";

export async function createOrder(eventId: string, _state: FormState, data: FormData): Promise<FormState> {
  return handle(async () => {
    if (await tooMany("pedido", 20, 600_000)) throw new UserError("Muitas tentativas. Aguarde alguns minutos.");
    const event = await db.event.findUnique({ where: { id: eventId } });
    const user = await currentUser();
    if (!user) throw new UserError("Entre na sua conta para comprar.");
    if (!event || (!event.published && user.role !== "ADMIN")) throw new UserError("Evento indisponível.");

    const name = required(data, "name", "nome completo", 120);
    // O CPF é o da conta. Conta que ainda não tem informa agora, e ele passa a ser dela.
    const cpf = user.cpf ?? readCpf(required(data, "cpf", "CPF", 30));
    const email = required(data, "email", "e-mail", 160).toLowerCase();
    const phone = readPhone(field(data, "phone", 30));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("E-mail inválido.");
    await assertCpfFree(cpf, user.id);

    const chosen = (prefix: string) =>
      [...data.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => ({ id: key.slice(prefix.length), quantity: Number(value) }));
    const selection = chosen("q_").map(({ id, quantity }) => ({ priceId: id, quantity }));
    const wanted = chosen("r_").map(({ id, quantity }) => ({ productId: id, quantity }));
    // A compra anterior ainda não paga deste evento volta para a venda antes de contar o que há.
    await releaseUserReservations(user.id, eventId);
    const items = selection.some((item) => item.quantity > 0) ? await resolveSelection(eventId, selection) : [];
    const products = await resolveProducts(eventId, wanted);
    // Compra só de produtos não pede nascimento nem participantes.
    const birthDate = items.length ? field(data, "birthDate", 10) : undefined;
    const people = items.length
      ? buildHolders(
          // Uma promoção pede um participante para cada ingresso que entrega.
          items.map((item) => ({ priceId: item.priceId, quantity: item.quantity * item.people })),
          { name, cpf, birthDate: birthDate! },
          field(data, "mine", 80),
          (key) => field(data, key, 120),
        )
      : { holders: {} as Record<string, never> };
    if ("error" in people) throw new UserError(people.error);

    const ref = (await cookies()).get("la_ref")?.value;
    const promoter = ref ? await db.promoter.findFirst({ where: { slug: ref, user: { active: true } } }) : null;

    const buyerCpf = await claimCpf(user.id, cpf);
    const order = await createReservedOrder(
      // Venda de promotor é a de ingresso.
      { eventId, userId: user.id, promoterId: items.length ? promoter?.id : undefined, buyerName: name, buyerCpf, buyerEmail: email, buyerPhone: phone },
      items.map(({ label: _label, ...item }) => ({ ...item, holders: people.holders[item.priceId] })),
      products,
    );
    await rememberBuyer(user, { name, phone, birthDate });
    redirect(`/pedido/${order.code}`);
  });
}
