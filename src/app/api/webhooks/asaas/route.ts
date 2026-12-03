// Avisos do Asaas. O corpo só serve para saber de qual cobrança se trata: quem libera o ingresso é
// `syncPayment`, pelo que o Asaas responder quando o site perguntar.
import { asaasWebhookAuthorized } from "@/lib/asaas";
import { db } from "@/lib/db";
import { syncPayment } from "@/lib/payments";

export async function POST(request: Request) {
  if (!asaasWebhookAuthorized(request.headers.get("asaas-access-token"))) return new Response(null, { status: 401 });
  const body = (await request.json().catch(() => null)) as { payment?: { id?: unknown } } | null;
  const externalId = body?.payment?.id;
  if (typeof externalId === "string" && externalId) {
    const payment = await db.payment.findFirst({ where: { externalId, provider: { startsWith: "asaas-" } }, select: { id: true } });
    // Falha na consulta não é devolvida ao Asaas: 15 seguidas param a fila dele, e a rotina de cada minuto repete.
    if (payment) await syncPayment(payment.id).catch((error) => console.error("Falha no aviso do Asaas", payment.id, error));
  }
  return new Response(null, { status: 200 });
}
