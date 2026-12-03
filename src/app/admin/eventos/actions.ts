"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { cancelEvent, postponeEvent, resumeEvent } from "@/lib/events";
import { lineLabel, parseMoney } from "@/lib/format";
import { field, handle, integer, required, type FormState } from "@/lib/forms";
import { addNames } from "@/lib/guestlist";
import { hasValidTicket, newCode, UserError } from "@/lib/orders";
import { cancelAndRefund } from "@/lib/payments";
import { slugify } from "@/lib/rules";
import { saveImage } from "@/lib/uploads";
import { optionalDate, parseLot } from "./lot-form";

/** Toda ação daqui exige admin e atualiza as telas. */
async function admin(work: () => Promise<string | void>): Promise<FormState> {
  await requireRole("ADMIN");
  const state = await handle(work);
  revalidatePath("/admin", "layout");
  return state;
}

function money(data: FormData, name: string, label: string): number {
  const value = parseMoney(field(data, name) || "0");
  if (value === null) throw new UserError(`${label}: valor inválido.`);
  return value;
}

const lotMode = (value: string) =>
  (["QUANTITY", "MANUAL"].includes(value) ? value : "QUANTITY_OR_DATE") as "QUANTITY" | "MANUAL" | "QUANTITY_OR_DATE";

/** Ingressos preenchidos na criação do evento, agrupados por setor. */
function parseTickets(data: FormData) {
  const sectors = new Map<string, { name: string; lotMode: ReturnType<typeof lotMode>; lots: ReturnType<typeof parseLot>[] }>();
  for (const row of data.getAll("ticketRow").slice(0, 40)) {
    const prefix = `t${String(row)}_`;
    const name = required(data, `${prefix}sector`, "setor", 60);
    const sector = sectors.get(name.toLowerCase()) ?? { name, lotMode: lotMode(field(data, `${prefix}lotMode`)), lots: [] };
    sector.lots.push(parseLot(data, prefix));
    sectors.set(name.toLowerCase(), sector);
  }
  return [...sectors.values()].map((sector, position) => ({
    name: sector.name,
    lotMode: sector.lotMode,
    position,
    lots: {
      create: sector.lots.map(({ values, lines }, index) => ({
        ...values,
        position: index + 1,
        prices: { create: lines.map((line) => line.values) },
      })),
    },
  }));
}

export async function saveEvent(eventId: string | null, _state: FormState, data: FormData) {
  return admin(async () => {
    const title = required(data, "title", "nome do evento", 120);
    const startsAt = optionalDate(data, "startsAt");
    if (!startsAt) throw new UserError("Informe a data e o horário do evento.");
    const slug = slugify(field(data, "slug") || title);
    if (!slug) throw new UserError("Endereço do evento inválido.");
    const clash = await db.event.findUnique({ where: { slug } });
    if (clash && clash.id !== eventId) throw new UserError("Já existe um evento com este endereço. Escolha outro.");

    const discountType = field(data, "listDiscountType") === "PERCENT" ? "PERCENT" : "FIXED";
    const discountValue =
      discountType === "PERCENT"
        ? integer(data, "listDiscountValue", "Desconto da lista (%)", 0, 100)
        : money(data, "listDiscountValue", "Desconto da lista");
    const tickets = eventId ? [] : parseTickets(data);
    const bannerId = await saveImage(data.get("banner"));

    const values = {
      title,
      slug,
      startsAt,
      description: field(data, "description", 5000),
      venue: field(data, "venue", 160),
      city: field(data, "city", 100),
      published: data.get("published") === "on",
      salesEndAt: optionalDate(data, "salesEndAt"),
      listEnabled: data.get("listEnabled") === "on",
      listFreeUntil: optionalDate(data, "listFreeUntil"),
      doorPriceCents: money(data, "doorPrice", "Preço na portaria"),
      listDiscountType: discountType as "PERCENT" | "FIXED",
      listDiscountValue: discountValue,
      ...(bannerId ? { bannerId } : {}),
    };

    if (!eventId) {
      const event = await db.event.create({ data: { ...values, sectors: { create: tickets } } });
      redirect(`/admin/eventos/${event.id}?aba=lotes`);
    }
    const before = await db.event.findUniqueOrThrow({ where: { id: eventId } });
    await db.event.update({ where: { id: eventId }, data: values });
    if (bannerId && before.bannerId) await db.image.deleteMany({ where: { id: before.bannerId } });
    return "Evento salvo.";
  });
}

export async function publishEvent(eventId: string, _state: FormState, _data: FormData) {
  return admin(async () => {
    await db.event.update({ where: { id: eventId }, data: { published: true } });
    return "Evento publicado. Já aparece no site.";
  });
}

export async function deleteEvent(eventId: string, _state: FormState, _data: FormData) {
  return admin(async () => {
    const [orders, tickets, cash, entries] = await Promise.all([
      db.order.count({ where: { eventId } }),
      db.ticket.count({ where: { eventId } }),
      db.cashEntry.count({ where: { eventId } }),
      db.checkInLog.count({ where: { eventId } }),
    ]);
    if (orders + tickets + cash + entries > 0) {
      throw new UserError("Este evento tem movimentação e não pode ser excluído. Desmarque 'Publicado'.");
    }
    const event = await db.event.findUniqueOrThrow({ where: { id: eventId }, include: { products: true } });
    await db.event.delete({ where: { id: eventId } });
    const images = [...event.products.map((product) => product.imageId), event.bannerId].filter((id) => id !== null);
    await db.image.deleteMany({ where: { id: { in: images } } });
    redirect("/admin/eventos");
  });
}

/** Cria ou altera um produto do evento. Sem preço, ele só aparece na página. */
export async function saveProduct(eventId: string, productId: string | null, _state: FormState, data: FormData) {
  return admin(async () => {
    const name = required(data, "name", "nome do produto", 80);
    const priceCents = money(data, "price", "Preço");
    const typed = field(data, "quantity", 10) ? integer(data, "quantity", "Quantidade", 0, 100_000) : null;
    if (priceCents > 0 && (typed === null || (!productId && typed === 0))) {
      throw new UserError("Informe quantas unidades estão à venda.");
    }
    const active = data.get("active") === "on";
    const imageId = await saveImage(data.get("image"));

    if (!productId) {
      const position = await db.product.count({ where: { eventId } });
      await db.product.create({ data: { eventId, name, priceCents, quantity: typed ?? 0, active, imageId, position } });
      return "Produto criado.";
    }
    const dropImage = imageId !== null || data.get("removeImage") === "on";
    let replaced: string | null = null;
    try {
      await db.$transaction(async (tx) => {
        // Travado para ninguém reservar entre a conferência e a gravação.
        await tx.$queryRaw`SELECT 1 FROM "Product" WHERE "id" = ${productId} FOR UPDATE`;
        const old = await tx.product.findFirst({ where: { id: productId, eventId } });
        if (!old) throw new UserError("Produto não encontrado.");
        const quantity = typed ?? old.quantity;
        const taken = old.sold + old.reserved;
        if (quantity < taken) {
          throw new UserError(`Já há ${taken} vendido(s) ou reservado(s). Para parar de vender, deixe a quantidade em ${taken}.`);
        }
        if (dropImage) replaced = old.imageId;
        await tx.product.update({
          where: { id: productId },
          data: { name, priceCents, quantity, active, ...(dropImage ? { imageId } : {}) },
        });
      });
    } catch (error) {
      if (imageId) await db.image.deleteMany({ where: { id: imageId } });
      throw error;
    }
    if (replaced) await db.image.deleteMany({ where: { id: replaced } });
    return "Produto salvo.";
  });
}

export async function removeProduct(eventId: string, _state: FormState, data: FormData) {
  return admin(async () => {
    const product = await db.product.findFirst({
      where: { id: field(data, "id"), eventId },
      include: { _count: { select: { items: true } } },
    });
    if (!product) return;
    if (product._count.items > 0) {
      throw new UserError("Este produto já tem pedidos. Em Editar, desligue 'Aparece na página do evento'.");
    }
    await db.product.delete({ where: { id: product.id } });
    if (product.imageId) await db.image.deleteMany({ where: { id: product.imageId } });
  });
}

export async function saveSector(eventId: string, sectorId: string | null, _state: FormState, data: FormData) {
  return admin(async () => {
    const mode = field(data, "lotMode");
    const values = {
      name: required(data, "name", "nome do setor", 60),
      description: field(data, "description", 600),
      lotMode: (["QUANTITY", "MANUAL"].includes(mode) ? mode : "QUANTITY_OR_DATE") as
        | "QUANTITY"
        | "MANUAL"
        | "QUANTITY_OR_DATE",
    };
    if (sectorId) {
      await db.sector.update({ where: { id: sectorId, eventId }, data: values });
      return "Setor salvo.";
    }
    const position = await db.sector.count({ where: { eventId } });
    await db.sector.create({ data: { ...values, eventId, position } });
    return "Setor criado. Agora adicione os lotes.";
  });
}

export async function deleteSector(eventId: string, sectorId: string, _state: FormState, _data: FormData) {
  return admin(async () => {
    const used =
      (await db.ticket.count({ where: { sectorId } })) +
      (await db.orderItem.count({ where: { lot: { sectorId } } }));
    if (used) throw new UserError("Este setor já tem pedidos ou ingressos e não pode ser excluído.");
    await db.sector.delete({ where: { id: sectorId, eventId } });
  });
}

export async function saveLot(sectorId: string, lotId: string | null, _state: FormState, data: FormData) {
  return admin(async () => {
    const { values, lines } = parseLot(data);

    await db.$transaction(async (tx) => {
      if (!lotId) {
        const last = await tx.lot.aggregate({ where: { sectorId }, _max: { position: true } });
        await tx.lot.create({
          data: { sectorId, ...values, position: (last._max.position ?? 0) + 1, prices: { create: lines.map((line) => line.values) } },
        });
        return;
      }
      await tx.lot.update({ where: { id: lotId, sectorId }, data: values });
      // Travados para ninguém reservar entre a conferência e a gravação.
      await tx.$queryRaw`SELECT 1 FROM "LotPrice" WHERE "lotId" = ${lotId} ORDER BY "id" FOR UPDATE`;
      const saved = await tx.lotPrice.findMany({ where: { lotId }, include: { _count: { select: { items: true } } } });

      for (const old of saved.filter((price) => !lines.some((line) => line.id === price.id))) {
        if (old._count.items > 0 || old.sold + old.reserved > 0) {
          throw new UserError(`${lineLabel(old)} já tem pedidos e não pode sair. Para parar de vender, deixe a quantidade em ${old.sold + old.reserved}.`);
        }
        await tx.lotPrice.delete({ where: { id: old.id } });
      }
      for (const { id, values: line } of lines) {
        if (!id) {
          await tx.lotPrice.create({ data: { ...line, lotId } });
          continue;
        }
        const old = saved.find((price) => price.id === id);
        if (!old) throw new UserError("Este lote mudou. Feche, abra de novo e refaça a alteração.");
        const taken = old.sold + old.reserved;
        if (line.quantity < taken) throw new UserError(`${lineLabel(old)} já tem ${taken} vendidos ou reservados.`);
        if (taken > 0 && (old.category !== line.category || old.couple !== line.couple || old.people !== line.people)) {
          throw new UserError(`${lineLabel(old)} já tem pedidos: dá para mudar nome, preço e quantidade, não o tipo.`);
        }
        await tx.lotPrice.update({ where: { id }, data: line });
      }
    });
    return "Lote salvo.";
  });
}

export async function lotCommand(lotId: string, _state: FormState, data: FormData) {
  return admin(async () => {
    const lot = await db.lot.findUniqueOrThrow({ where: { id: lotId } });
    const command = field(data, "command");
    if (command === "open") {
      // No modo manual existe um único lote aberto por setor.
      await db.$transaction([
        db.lot.updateMany({ where: { sectorId: lot.sectorId }, data: { manualOpen: false } }),
        db.lot.update({ where: { id: lotId }, data: { manualOpen: true, closed: false } }),
      ]);
    } else if (command === "close") {
      await db.lot.update({ where: { id: lotId }, data: { closed: true, manualOpen: false } });
    } else if (command === "reopen") {
      await db.lot.update({ where: { id: lotId }, data: { closed: false } });
    } else if (command === "delete") {
      if (await db.orderItem.count({ where: { lotId } })) {
        throw new UserError("Este lote já tem pedidos. Use 'Encerrar'.");
      }
      await db.lot.delete({ where: { id: lotId } });
    }
  });
}

export async function issueCourtesy(eventId: string, _state: FormState, data: FormData) {
  return admin(async () => {
    const sector = await db.sector.findFirst({ where: { id: field(data, "sectorId"), eventId } });
    if (!sector) throw new UserError("Escolha um setor.");
    const event = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { status: true } });
    if (event.status === "CANCELLED") throw new UserError("Este evento foi cancelado.");
    const holderName = required(data, "holderName", "nome do convidado", 120);
    const quantity = integer(data, "quantity", "Quantidade", 1, 50);
    await db.ticket.createMany({
      data: Array.from({ length: quantity }, () => ({
        code: newCode(),
        eventId,
        sectorId: sector.id,
        category: "CORTESIA" as const,
        holderName,
      })),
    });
    return `${quantity} cortesia(s) emitida(s) para ${holderName}.`;
  });
}

export async function cancelCourtesy(eventId: string, _state: FormState, data: FormData) {
  return admin(async () => {
    await db.ticket.updateMany({
      where: { id: field(data, "ticketId"), eventId, category: "CORTESIA", checkedInAt: null },
      data: { status: "CANCELLED" },
    });
  });
}

export async function cancelOrderAction(eventId: string, _state: FormState, data: FormData) {
  return admin(async () => {
    const order = await db.order.findFirst({
      where: { id: field(data, "orderId"), eventId },
      include: { tickets: true, products: true },
    });
    if (!order) throw new UserError("Pedido não encontrado.");
    if (order.tickets.some((t) => t.checkedInAt)) {
      throw new UserError("Um ingresso deste pedido já entrou no evento.");
    }
    if (order.products.some((p) => p.deliveredAt)) {
      throw new UserError("Um produto deste pedido já foi entregue na portaria.");
    }
    const refunds = await cancelAndRefund(order.id);
    const message = refunds.includes("MANUAL")
      ? "Pedido cancelado. Faça o estorno do cartão: está em Caixa > Pagamentos."
      : refunds.includes("FAILED")
        ? "Pedido cancelado, mas a devolução falhou. Veja em Caixa > Pagamentos."
        : refunds.includes("LATER")
          ? "Pedido cancelado. O provedor ainda não aceita a devolução; o site pede de novo em instantes."
          : refunds.includes("PROCESSING")
            ? "Pedido cancelado. A devolução foi pedida e está em Caixa > Pagamentos até concluir."
            : refunds.includes("DONE")
              ? "Pedido cancelado e dinheiro devolvido."
              : "Pedido cancelado.";
    // Quem comprou produto à parte e ficou sem ingresso não tem com o que retirar.
    const stranded =
      order.userId !== null &&
      order.tickets.length > 0 &&
      !(await hasValidTicket(db, order.userId, eventId)) &&
      (await db.orderProduct.count({ where: { deliveredAt: null, order: { userId: order.userId, eventId, status: "PAID" } } })) > 0;
    return stranded
      ? `${message} Atenção: o comprador ficou sem ingresso e tem produtos em outro pedido. Cancele-o também ou combine a retirada.`
      : message;
  });
}

export async function cancelEventAction(eventId: string, _state: FormState, data: FormData) {
  return admin(async () => {
    if (field(data, "confirm", 20).toUpperCase() !== "CANCELAR") throw new UserError("Digite CANCELAR para confirmar.");
    const { orders, refunds } = await cancelEvent(eventId, field(data, "note", 500));
    return `Evento cancelado. ${orders} pedido(s) encerrado(s) e ${refunds} pagamento(s) para devolver.`;
  });
}

export async function postponeEventAction(eventId: string, _state: FormState, data: FormData) {
  return admin(async () => {
    await postponeEvent(eventId, optionalDate(data, "newDate"), field(data, "note", 500));
    return "Evento adiado e vendas pausadas.";
  });
}

export async function resumeEventAction(eventId: string, _state: FormState, data: FormData) {
  return admin(async () => {
    await resumeEvent(eventId, optionalDate(data, "newDate"));
    return "Vendas retomadas.";
  });
}

export async function adminAddNames(eventId: string, _state: FormState, data: FormData) {
  return admin(() => addNames(eventId, String(data.get("names") ?? ""), null));
}

export async function adminRemoveName(eventId: string, _state: FormState, data: FormData) {
  return admin(async () => {
    await db.guestListEntry.deleteMany({ where: { id: field(data, "entryId"), eventId, checkedInAt: null } });
  });
}
