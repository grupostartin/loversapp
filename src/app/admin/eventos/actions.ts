"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { fromLocalInput, parseMoney } from "@/lib/format";
import { field, handle, integer, required, type FormState } from "@/lib/forms";
import { addNames } from "@/lib/guestlist";
import { cancelOrder, newCode, UserError } from "@/lib/orders";
import { slugify } from "@/lib/rules";
import { saveImage } from "@/lib/uploads";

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

function optionalDate(data: FormData, name: string): Date | null {
  const value = field(data, name);
  if (!value) return null;
  const date = fromLocalInput(value);
  if (!date) throw new UserError("Data inválida.");
  return date;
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
    const bannerId = await saveImage(data.get("banner"));

    const values = {
      title,
      slug,
      startsAt,
      description: field(data, "description", 5000),
      venue: field(data, "venue", 160),
      city: field(data, "city", 100),
      published: data.get("published") === "on",
      listEnabled: data.get("listEnabled") === "on",
      listFreeUntil: optionalDate(data, "listFreeUntil"),
      doorPriceCents: money(data, "doorPrice", "Preço na portaria"),
      listDiscountType: discountType as "PERCENT" | "FIXED",
      listDiscountValue: discountValue,
      ...(bannerId ? { bannerId } : {}),
    };

    if (!eventId) {
      const event = await db.event.create({ data: values });
      redirect(`/admin/eventos/${event.id}?aba=lotes`);
    }
    const before = await db.event.findUniqueOrThrow({ where: { id: eventId } });
    await db.event.update({ where: { id: eventId }, data: values });
    if (bannerId && before.bannerId) await db.image.deleteMany({ where: { id: before.bannerId } });
    return "Evento salvo.";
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
    const event = await db.event.findUniqueOrThrow({ where: { id: eventId }, include: { images: true } });
    await db.event.delete({ where: { id: eventId } });
    await db.image.deleteMany({
      where: { id: { in: [...event.images.map((i) => i.imageId), ...(event.bannerId ? [event.bannerId] : [])] } },
    });
    redirect("/admin/eventos");
  });
}

export async function addProductImage(eventId: string, _state: FormState, data: FormData) {
  return admin(async () => {
    const imageId = await saveImage(data.get("image"));
    if (!imageId) throw new UserError("Escolha uma imagem.");
    const position = await db.eventImage.count({ where: { eventId } });
    await db.eventImage.create({ data: { eventId, imageId, caption: field(data, "caption", 80), position } });
    return "Imagem adicionada.";
  });
}

export async function removeProductImage(eventId: string, _state: FormState, data: FormData) {
  return admin(async () => {
    const image = await db.eventImage.findFirst({ where: { id: field(data, "id"), eventId } });
    if (!image) return;
    await db.eventImage.delete({ where: { id: image.id } });
    await db.image.deleteMany({ where: { id: image.imageId } });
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

const PRICE_CATEGORIES = ["UNISSEX", "MASCULINO", "FEMININO", "MEIA"] as const;

export async function saveLot(sectorId: string, lotId: string | null, _state: FormState, data: FormData) {
  return admin(async () => {
    const name = required(data, "name", "nome do lote", 60);
    const quantity = integer(data, "quantity", "Quantidade", 1);
    const endsAt = optionalDate(data, "endsAt");
    const prices = PRICE_CATEGORIES.map((category) => {
      const raw = field(data, `price_${category}`);
      const cents = raw ? parseMoney(raw) : null;
      if (raw && cents === null) throw new UserError("Preço inválido.");
      return { category, cents };
    });
    if (prices.every((p) => p.cents === null)) throw new UserError("Preencha pelo menos um preço.");

    await db.$transaction(async (tx) => {
      let id = lotId;
      if (id) {
        const lot = await tx.lot.findUniqueOrThrow({ where: { id, sectorId } });
        if (quantity < lot.sold) throw new UserError(`Já foram vendidos ${lot.sold} ingressos deste lote.`);
        await tx.lot.update({ where: { id }, data: { name, quantity, endsAt } });
      } else {
        const last = await tx.lot.aggregate({ where: { sectorId }, _max: { position: true } });
        const lot = await tx.lot.create({
          data: { sectorId, name, quantity, endsAt, position: (last._max.position ?? 0) + 1 },
        });
        id = lot.id;
      }
      for (const { category, cents } of prices) {
        if (cents === null) await tx.lotPrice.deleteMany({ where: { lotId: id, category } });
        else {
          await tx.lotPrice.upsert({
            where: { lotId_category: { lotId: id, category } },
            create: { lotId: id, category, priceCents: cents },
            update: { priceCents: cents },
          });
        }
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
      if (lot.sold > 0 || (await db.orderItem.count({ where: { lotId } }))) {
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
      include: { tickets: true },
    });
    if (!order) throw new UserError("Pedido não encontrado.");
    if (order.tickets.some((t) => t.checkedInAt)) {
      throw new UserError("Um ingresso deste pedido já entrou no evento.");
    }
    await cancelOrder(order.id);
    return "Pedido cancelado.";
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
