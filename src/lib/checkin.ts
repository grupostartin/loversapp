// Check-in usado tanto na leitura online quanto na sincronização do que foi lido offline.
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { doorGroup, type DoorProduct } from "./door";
import { birthDay, CATEGORY_LABEL, dateTime, money } from "./format";
import { ageOn, listAmountDue, maskCpf } from "./rules";

export const QR_PREFIX = "LA1:";
export const qrContent = (code: string) => `${QR_PREFIX}${code}`;
export const sha256Hex = (content: string) => createHash("sha256").update(content).digest("hex");

/** Texto que a portaria mostra para conferir a pessoa com o documento. */
export function ticketDetail(ticket: {
  sector: { name: string };
  category: keyof typeof CATEGORY_LABEL;
  isTest: boolean;
  holderBirthDate: Date | null;
  holderCpf: string | null;
  order: { buyerName: string } | null;
}) {
  const lines = [`${ticket.sector.name} · ${CATEGORY_LABEL[ticket.category]}${ticket.isTest ? " · TESTE" : ""}`];
  if (ticket.holderBirthDate) {
    const born = `Nasc. ${birthDay(ticket.holderBirthDate)} (${ageOn(ticket.holderBirthDate)} anos)`;
    const identity = ticket.holderCpf
      ? `CPF ${maskCpf(ticket.holderCpf)}`
      : ticket.order && `Comprado por ${ticket.order.buyerName}`;
    lines.push([born, identity].filter(Boolean).join(" · "));
  }
  return lines.join("\n");
}

export interface CheckInAction {
  clientId: string;
  /** "PRODUCT": entrega de produto; `targetId` é o item do pedido. */
  kind: "TICKET" | "LIST" | "PRODUCT";
  targetId?: string;
  qr?: string;
  scannedAt: string;
  method?: string;
  /** Sem QR Code: achado pela busca por nome ou CPF, com o documento conferido pela portaria. */
  manual?: boolean;
}

export interface CheckInOutcome {
  clientId: string;
  result: "OK" | "DUPLICATE" | "INVALID";
  message: string;
  name?: string;
  detail?: string;
  /** Na leitura de um ingresso: os produtos que essa pessoa tem a retirar ou já retirou. */
  products?: DoorProduct[];
}

/** Produtos pagos deste evento, de um grupo (uma pessoa) ou de todos. */
export async function doorProducts(client: Prisma.TransactionClient, eventId: string, group?: string): Promise<DoorProduct[]> {
  const items = await client.orderProduct.findMany({
    where: { order: { eventId, status: "PAID", ...(group ? { OR: [{ userId: group }, { id: group, userId: null }] } : {}) } },
    include: { order: { select: { id: true, userId: true } } },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return items.map((item) => ({
    id: item.id,
    group: doorGroup(item.order),
    name: item.name,
    quantity: item.quantity,
    deliveredAt: item.deliveredAt?.toISOString() ?? null,
  }));
}

export async function checkIn(
  eventId: string,
  userId: string,
  deviceName: string,
  action: CheckInAction,
): Promise<CheckInOutcome> {
  const { clientId, kind } = action;
  // Reenvio da mesma leitura (rede instável) devolve o mesmo resultado.
  const previous = await db.checkInLog.findUnique({ where: { clientId } });
  if (previous) return { clientId, result: previous.result, message: previous.message };

  // O relógio do celular não pode estar no futuro.
  const parsed = new Date(action.scannedAt);
  const scannedAt = Number.isNaN(parsed.getTime()) || parsed > new Date() ? new Date() : parsed;

  const manual = kind === "TICKET" && action.manual === true;

  return db.$transaction(async (tx) => {
    let outcome: CheckInOutcome;
    let targetId = action.targetId ?? "";

    if (kind === "TICKET") {
      const code = !manual && action.qr?.startsWith(QR_PREFIX) ? action.qr.slice(QR_PREFIX.length) : undefined;
      const where = code ? { code } : targetId ? { id: targetId } : null;
      const ticket = where
        ? await tx.ticket.findUnique({ where, include: { sector: true, order: { select: { id: true, userId: true, buyerName: true } } } })
        : null;
      if (!ticket || ticket.eventId !== eventId) {
        outcome = { clientId, result: "INVALID", message: "Ingresso não pertence a este evento." };
      } else {
        targetId = ticket.id;
        const info = {
          clientId,
          name: ticket.holderName,
          detail: ticketDetail(ticket),
          products:
            ticket.status === "VALID" && ticket.order ? await doorProducts(tx, eventId, doorGroup(ticket.order)) : [],
        };
        if (ticket.status !== "VALID") {
          outcome = { ...info, result: "INVALID", message: "Ingresso cancelado." };
        } else {
          const claimed = await tx.ticket.updateMany({
            where: { id: ticket.id, status: "VALID", checkedInAt: null },
            data: { checkedInAt: scannedAt },
          });
          if (claimed.count === 1) {
            const message = manual ? "Entrada liberada sem QR Code, com documento conferido." : "Entrada liberada.";
            outcome = { ...info, result: "OK", message };
          } else {
            const fresh = await tx.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
            // Quem chega depois com o QR precisa saber que a primeira entrada foi pela busca.
            const searched = await tx.checkInLog.count({ where: { eventId, targetId, result: "OK", manual: true } });
            outcome = {
              ...info,
              result: "DUPLICATE",
              message: `Ingresso já usado em ${dateTime(fresh.checkedInAt ?? new Date())}${searched ? ", liberado sem QR Code" : ""}.`,
            };
          }
        }
      }
    } else if (kind === "PRODUCT") {
      const item = await tx.orderProduct.findUnique({ where: { id: targetId }, include: { order: true } });
      if (!item || item.order.eventId !== eventId) {
        outcome = { clientId, result: "INVALID", message: "Produto não é deste evento." };
      } else {
        const name = `${item.quantity}x ${item.name}`;
        const claimed = await tx.orderProduct.updateMany({
          where: { id: item.id, deliveredAt: null, order: { status: "PAID" } },
          data: { deliveredAt: scannedAt },
        });
        if (claimed.count === 1) {
          outcome = { clientId, result: "OK", name, message: "Produto entregue." };
        } else {
          const fresh = await tx.orderProduct.findUniqueOrThrow({ where: { id: item.id } });
          outcome = fresh.deliveredAt
            ? { clientId, result: "DUPLICATE", name, message: `Produto já entregue em ${dateTime(fresh.deliveredAt)}.` }
            : { clientId, result: "INVALID", name, message: "Pedido cancelado: não entregar." };
        }
      }
    } else {
      const entry = await tx.guestListEntry.findUnique({ where: { id: targetId }, include: { event: true } });
      if (!entry || entry.eventId !== eventId) {
        outcome = { clientId, result: "INVALID", message: "Nome não está mais na lista." };
      } else if (entry.event.status === "CANCELLED") {
        outcome = { clientId, result: "INVALID", name: entry.name, message: "Evento cancelado." };
      } else {
        const due = listAmountDue(entry.event, scannedAt);
        const claimed = await tx.guestListEntry.updateMany({
          where: { id: entry.id, checkedInAt: null },
          data: { checkedInAt: scannedAt, paidCents: due },
        });
        if (claimed.count !== 1) {
          outcome = { clientId, result: "DUPLICATE", name: entry.name, message: "Este nome já entrou." };
        } else {
          if (due > 0) {
            await tx.cashEntry.create({
              data: {
                eventId,
                type: "INCOME",
                source: "DOOR",
                category: "Portaria (lista)",
                description: `Entrada de ${entry.name}`,
                amountCents: due,
                method: action.method?.slice(0, 20) || "Dinheiro",
                date: scannedAt,
              },
            });
          }
          outcome = {
            clientId,
            result: "OK",
            name: entry.name,
            message: due > 0 ? `Entrada liberada. Cobrado ${money(due)}.` : "Entrada liberada (grátis).",
          };
        }
      }
    }

    await tx.checkInLog.create({
      data: {
        clientId,
        eventId,
        kind,
        targetId,
        manual,
        result: outcome.result,
        message: outcome.message,
        deviceName: deviceName.slice(0, 40),
        userId,
        scannedAt,
      },
    });
    return outcome;
  });
}
