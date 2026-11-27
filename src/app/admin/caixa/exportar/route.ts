import { currentUser } from "@/lib/auth";
import { cashEntries } from "@/lib/cash";
import { centsToInput, dateTime } from "@/lib/format";

// Texto que começa com =, +, - ou @ vira fórmula no Excel; o apóstrofo neutraliza.
const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

export async function GET(request: Request) {
  const user = await currentUser();
  if (user?.role !== "ADMIN") return new Response("Não autorizado", { status: 403 });
  const params = new URL(request.url).searchParams;
  const entries = await cashEntries({ evento: params.get("evento") ?? "", testes: params.get("testes") ?? "" });

  const rows = entries.map((e) =>
    [
      dateTime(e.date),
      e.type === "INCOME" ? "Entrada" : "Saída",
      e.category,
      e.description,
      e.event?.title ?? "",
      e.method,
      e.isTest ? "sim" : "não",
    ]
      .map(cell)
      .concat(`"${e.type === "INCOME" ? "" : "-"}${centsToInput(e.amountCents)}"`)
      .join(";"),
  );
  const csv = ["Data;Tipo;Categoria;Descrição;Evento;Forma;Teste;Valor", ...rows].join("\r\n");
  return new Response("﻿" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="fluxo-de-caixa.csv"',
    },
  });
}
