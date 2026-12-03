// O site trabalha no horário de Brasília (UTC-3, sem horário de verão),
// mesmo que o servidor do Coolify esteja em UTC.
export const TIME_ZONE = "America/Sao_Paulo";
const OFFSET = "-03:00";

export function money(cents: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

/** "1.234,56", "1234.56" ou "50" -> centavos. Retorna null se não for um valor válido. */
export function parseMoney(input: string): number | null {
  let text = input.replace(/[R$\s]/g, "");
  if (!text) return null;
  if (text.includes(",")) text = text.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export function dateTime(date: Date | string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

/** Só a hora, para prazos do mesmo dia: "22:15". */
export const clock = (date: Date) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" }).format(date);

/** Data de nascimento (coluna DATE, meia-noite UTC): não pode passar pelo fuso de Brasília. */
export function birthDay(date: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

export function longDate(date: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function dateParts(date: Date): { day: string; month: string } {
  const day = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, day: "2-digit" }).format(date);
  const month = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, month: "short" })
    .format(date)
    .replace(".", "");
  return { day, month };
}

/** Valor de um <input type="datetime-local"> -> Date. */
export function fromLocalInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00${OFFSET}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function toLocalInput(date: Date | null | undefined): string {
  if (!date) return "";
  return new Date(date.getTime() - 3 * 3600_000).toISOString().slice(0, 16);
}

/** Data do evento, ou o aviso de que a nova data ainda não saiu. */
export const eventDate = (event: { startsAt: Date; dateTbd: boolean }) =>
  event.dateTbd ? "Nova data a confirmar" : dateTime(event.startsAt);

export const CATEGORY_LABEL = {
  UNISSEX: "Inteira / Unissex",
  MASCULINO: "Masculino",
  FEMININO: "Feminino",
  MEIA: "Meia-entrada",
  CORTESIA: "Cortesia",
} as const;

/** Tipos que o admin pode pôr à venda. */
export const PRICE_CATEGORIES = ["UNISSEX", "MASCULINO", "FEMININO", "MEIA"] as const;

/** Para quem é uma promoção. */
export const AUDIENCE_LABEL = {
  UNISSEX: "Sem distinção",
  MASCULINO: "Masculino",
  FEMININO: "Feminino",
  CASAL: "Casal",
} as const;

type LineName = { name: string; category: keyof typeof CATEGORY_LABEL; people: number; couple: boolean };

/** "2 ingressos · casal", ou vazio no ingresso comum. */
export function lineDetail(line: LineName): string {
  if (!line.name) return "";
  const who = line.couple ? "casal" : line.category === "UNISSEX" ? "" : CATEGORY_LABEL[line.category].toLowerCase();
  return [`${line.people} ingressos`, who].filter(Boolean).join(" · ");
}

export const lineLabel = (line: LineName) => line.name || CATEGORY_LABEL[line.category];

/** Nome completo em uma linha só: "Masculino" ou "Lote Duplo (2 ingressos · casal)". */
export const lineTitle = (line: LineName) => (line.name ? `${line.name} (${lineDetail(line)})` : CATEGORY_LABEL[line.category]);

export const LOT_MODE_LABEL = {
  QUANTITY_OR_DATE: "Quantidade ou data (o que vier primeiro)",
  QUANTITY: "Somente quantidade",
  MANUAL: "Manual",
} as const;

export const ORDER_STATUS_LABEL = {
  PENDING: "Aguardando pagamento",
  PAID: "Pago",
  CANCELLED: "Cancelado",
  EXPIRED: "Reserva expirada",
} as const;

/** WhatsApp digitado com ou sem o 55 do Brasil (ou um zero antes do DDD) -> só DDD e número. */
export function localPhone(digits: string): string {
  const trimmed = digits.replace(/^0+/, "");
  // Com 10 ou 11 números, um 55 no começo é o DDD do Rio Grande do Sul, não o país.
  return trimmed.length >= 12 && trimmed.startsWith("55") ? trimmed.slice(2) : trimmed;
}

/** Abre a conversa no WhatsApp. Número com mais de 11 dígitos depois de limpo já traz o país. */
export function whatsappLink(digits: string, text?: string): string {
  const local = localPhone(digits.replace(/\D/g, ""));
  const number = local.length > 11 ? local : `55${local}`;
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** CPF enquanto é digitado: "529.982.247-25". */
export function formatCpf(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 11);
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 9)].filter(Boolean).join(".") + (d.length > 9 ? `-${d.slice(9)}` : "");
}

/** WhatsApp enquanto é digitado: "(31) 99999-8888". */
export function formatPhone(value: string): string {
  const all = value.replace(/\D/g, "").slice(0, 13);
  const country = all.length > 11 && all.startsWith("55");
  if (all.length > 11 && !country) return all;
  const d = country ? all.slice(2) : all;
  if (d.length <= 2) return d;
  const split = d.length > 10 ? 7 : 6;
  const body = d.length > split ? `${d.slice(2, split)}-${d.slice(split)}` : d.slice(2);
  return `${country ? "+55 " : ""}(${d.slice(0, 2)}) ${body}`;
}

/** "31999998888" -> "(31) 99999-8888". Outros formatos voltam como vieram. */
export function phone(digits: string): string {
  const match = /^(\d{2})(\d{4,5})(\d{4})$/.exec(digits);
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : digits;
}
