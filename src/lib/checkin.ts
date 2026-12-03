// Check-in usado tanto na leitura online quanto na sincronização do que foi lido offline.
import { createHash } from "node:crypto";
import { db } from "./db";
import { birthDay, CATEGORY_LABEL, dateTime, money } from "./format";
import { ageOn, listAmountDue, maskCpf } from "./rules";

export const QR_PREFIX = "LA1:";
export const qrContent = (code: string) => `${QR_PREFIX}${code}`;
export const qrHash = (content: string) => createHash("sha256").update(content).digest("hex");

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
  kind: "TICKET" | "LIST";
  targetId?: string;
  qr?: string;
  scannedAt: string;
  method?: string;
}

export interface CheckInOutcome {
  clientId: string;
  result: "OK" | "DUPLICATE" | "INVALID";
  message: string;
  name?: string;
  detail?: string;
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

  return db.$transaction(async (tx) => {
    let outcome: CheckInOutcome;
    let targetId = action.targetId ?? "";

    if (kind === "TICKET") {
      const code = action.qr?.startsWith(QR_PREFIX) ? action.qr.slice(QR_PREFIX.length) : undefined;
      const where = code ? { code } : targetId ? { id: targetId } : null;
      const ticket = where
        ? await tx.ticket.findUnique({ where, include: { sector: true, order: { select: { buyerName: true } } } })
        : null;
      if (!ticket || ticket.eventId !== eventId) {
        outcome = { clientId, result: "INVALID", message: "Ingresso não pertence a este evento." };
      } else {
        targetId = ticket.id;
        const info = {
          clientId,
          name: ticket.holderName,
          detail: ticketDetail(ticket),
        };
        if (ticket.status !== "VALID") {
          outcome = { ...info, result: "INVALID", message: "Ingresso cancelado." };
        } else {
          const claimed = await tx.ticket.updateMany({
            where: { id: ticket.id, status: "VALID", checkedInAt: null },
            data: { checkedInAt: scannedAt },
          });
          if (claimed.count === 1) {
            outcome = { ...info, result: "OK", message: "Entrada liberada." };
          } else {
            const fresh = await tx.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
            outcome = {
              ...info,
              result: "DUPLICATE",
              message: `Ingresso já usado em ${dateTime(fresh.checkedInAt ?? new Date())}.`,
            };
          }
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
