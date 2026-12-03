// Tipos compartilhados entre a portaria (celular) e a API.
import { onlyDigits, searchableName, type DiscountTypeName } from "./rules";

export interface DoorProduct {
  id: string; // item do pedido
  group: string; // liga o produto aos ingressos da mesma pessoa
  name: string;
  quantity: number;
  deliveredAt: string | null;
}

/** De quem é a compra: a conta, para juntar pedidos diferentes; sem conta, o próprio pedido. */
export const doorGroup = (order: { id: string; userId: string | null }) => order.userId ?? order.id;

export interface DoorTicket {
  group?: string; // `?`: dados guardados no aparelho antes dos produtos não têm
  id: string;
  hash: string; // SHA-256 do conteúdo do QR; o código em si nunca é baixado
  name: string;
  detail: string;
  buyer: string; // quem comprou; vazio na cortesia
  cpfHash: string | null; // SHA-256 de `cpfKey` com o CPF de quem comprou
  own: boolean; // é o ingresso do próprio comprador
  cancelled: boolean;
  checkedInAt: string | null;
}

export interface DoorGuest {
  id: string;
  name: string;
  promoter: string;
  checkedInAt: string | null;
}

export interface DoorManifest {
  generatedAt: string;
  rules: {
    listFreeUntil: string | null;
    doorPriceCents: number;
    listDiscountType: DiscountTypeName;
    listDiscountValue: number;
  };
  tickets: DoorTicket[];
  guests: DoorGuest[];
  products?: DoorProduct[];
}

// ---------------------------------------------------------------- Quem esqueceu o QR Code

/** Texto que vira o hash do CPF, no servidor e no aparelho: o CPF em si não é baixado. */
export const cpfKey = (eventId: string, cpf: string) => `cpf:${eventId}:${onlyDigits(cpf)}`;

export type DoorQuery = { cpf: string } | { words: string[] } | { hint: string };

/** O que foi digitado na busca: CPF completo ou parte do nome. */
export function parseDoorQuery(text: string): DoorQuery {
  if (/^[\d.\-\s]*\d[\d.\-\s]*$/.test(text)) {
    const cpf = onlyDigits(text);
    return cpf.length === 11 ? { cpf } : { hint: "Digite os 11 números do CPF." };
  }
  const name = searchableName(text);
  return name.length >= 3 ? { words: name.split(" ") } : { hint: "Digite o nome completo ou o CPF." };
}

/**
 * Ingressos de quem foi procurado. Pelo CPF vêm todos os da compra, primeiro o do próprio comprador.
 * Pelo nome vêm os do titular e depois os que a pessoa comprou para outros.
 */
export function findTickets<T extends Pick<DoorTicket, "name" | "buyer" | "cpfHash" | "own">>(
  tickets: T[],
  query: { cpfHash: string } | { words: string[] },
): T[] {
  const has = (name: string, words: string[]) => {
    const full = searchableName(name);
    return words.every((word) => full.includes(word));
  };
  const rank = (ticket: T) => {
    if ("cpfHash" in query) return ticket.cpfHash !== query.cpfHash ? null : ticket.own ? 0 : 1;
    if (has(ticket.name, query.words)) return 0;
    // `?? ""`: dados guardados no aparelho antes desta busca não têm o comprador.
    return has(ticket.buyer ?? "", query.words) ? 1 : null;
  };
  return tickets
    .map((ticket) => ({ ticket, rank: rank(ticket) }))
    .filter((found) => found.rank !== null)
    .sort((a, b) => a.rank! - b.rank! || a.ticket.name.localeCompare(b.ticket.name, "pt-BR"))
    .map((found) => found.ticket);
}
