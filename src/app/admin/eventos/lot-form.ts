// Leitura e conferência dos campos de um lote (ver LotEditor).
import type { TicketCategory } from "@/generated/prisma/client";
import { fromLocalInput, lineLabel, parseMoney, PRICE_CATEGORIES } from "@/lib/format";
import { field, integer, required } from "@/lib/forms";
import { MAX_TICKETS_PER_ORDER, UserError } from "@/lib/orders";
import { lineKey } from "@/lib/rules";

export function optionalDate(data: FormData, name: string): Date | null {
  const value = field(data, name);
  if (!value) return null;
  const date = fromLocalInput(value);
  if (!date) throw new UserError("Data inválida.");
  return date;
}

function parseLine(data: FormData, prefix: string, position: number) {
  const id = field(data, `${prefix}id`, 60);
  const promo = field(data, `${prefix}promo`) === "1";
  const audience = field(data, `${prefix}category`, 20);
  const couple = promo && audience === "CASAL";
  const name = promo ? required(data, `${prefix}name`, "nome da promoção", 40) : "";
  const category = (PRICE_CATEGORIES.find((c) => c === audience) ?? "UNISSEX") as TicketCategory;
  if (!couple && category !== audience) throw new UserError("Escolha o tipo de cada ingresso.");
  if (promo && category === "MEIA") throw new UserError("Promoção não pode ser de meia-entrada.");
  const people = promo ? integer(data, `${prefix}people`, `${name}: ingressos em cada`, 2, MAX_TICKETS_PER_ORDER) : 1;
  if (couple && people !== 2) throw new UserError(`${name}: no casal são 2 ingressos.`);
  const line = { category, name, people, couple };
  const label = lineLabel(line);
  const priceCents = parseMoney(field(data, `${prefix}price`));
  if (priceCents === null) throw new UserError(`${label}: preço inválido.`);
  // Ingresso novo precisa de estoque; o que já existe pode ficar sem, para parar de vender.
  const quantity = integer(data, `${prefix}quantity`, `${label}: quantidade`, id ? 0 : 1);
  return { id, values: { ...line, priceCents, quantity, position } };
}

export function parseLot(data: FormData, prefix = "") {
  const name = required(data, `${prefix}name`, "nome do lote", 60);
  const startsAt = optionalDate(data, `${prefix}startsAt`);
  const endsAt = optionalDate(data, `${prefix}endsAt`);
  if (startsAt && endsAt && endsAt <= startsAt) {
    throw new UserError(`${name}: "Vender até" precisa ser depois de "Vender a partir de".`);
  }
  const lines = data
    .getAll(`${prefix}line`)
    .slice(0, 20)
    .map((key, position) => parseLine(data, `${prefix}l${String(key)}_`, position));
  if (lines.length === 0) throw new UserError(`${name}: adicione pelo menos um ingresso.`);
  const keys = new Set<string>();
  for (const { values } of lines) {
    const key = lineKey({ ...values, sold: 0 });
    if (keys.has(key)) throw new UserError(`${name}: ${lineLabel(values)} aparece duas vezes.`);
    keys.add(key);
  }
  return { values: { name, startsAt, endsAt }, lines };
}
