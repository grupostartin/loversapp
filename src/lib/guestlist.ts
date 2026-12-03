import { db } from "./db";
import { UserError } from "./orders";
import { searchableName } from "./rules";

/** Adiciona um nome por linha, ignorando quem já está na lista do evento. */
export async function addNames(eventId: string, text: string, promoterId: string | null): Promise<string> {
  const event = await db.event.findUnique({ where: { id: eventId } });
  if (!event?.listEnabled) throw new UserError("A lista não está ativa para este evento.");
  if (event.status === "CANCELLED") throw new UserError("Este evento foi cancelado.");
  const names = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim().slice(0, 120))
    .filter((name) => name.length >= 3);
  if (names.length === 0) throw new UserError("Digite pelo menos um nome (um por linha).");
  if (names.length > 500) throw new UserError("Envie no máximo 500 nomes por vez.");
  const { count } = await db.guestListEntry.createMany({
    data: names.map((name) => ({ eventId, name, searchName: searchableName(name), promoterId })),
    skipDuplicates: true,
  });
  const skipped = names.length - count;
  return `${count} nome(s) adicionado(s).${skipped ? ` ${skipped} já estava(m) na lista.` : ""}`;
}
