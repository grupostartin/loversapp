import { db } from "./db";

export interface CashFilter {
  evento?: string; // "" = todos, "geral" = sem evento, ou id do evento
  testes?: string; // "0" esconde movimentações de teste
}

export function cashEntries({ evento, testes }: CashFilter) {
  return db.cashEntry.findMany({
    where: {
      ...(evento ? { eventId: evento === "geral" ? null : evento } : {}),
      ...(testes === "0" ? { isTest: false } : {}),
    },
    include: { event: { select: { title: true } } },
    orderBy: { date: "desc" },
  });
}

export function totals(entries: { type: "INCOME" | "EXPENSE"; amountCents: number }[]) {
  let income = 0;
  let expense = 0;
  for (const entry of entries) {
    if (entry.type === "INCOME") income += entry.amountCents;
    else expense += entry.amountCents;
  }
  return { income, expense, balance: income - expense };
}
