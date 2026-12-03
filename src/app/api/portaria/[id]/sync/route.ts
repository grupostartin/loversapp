import { currentUser } from "@/lib/auth";
import { checkIn, type CheckInAction, type CheckInOutcome } from "@/lib/checkin";
import { db } from "@/lib/db";

function isAction(value: unknown): value is CheckInAction {
  const a = value as CheckInAction;
  return (
    !!a &&
    typeof a.clientId === "string" &&
    a.clientId.length >= 8 &&
    a.clientId.length <= 64 &&
    (a.kind === "TICKET" || a.kind === "LIST" || a.kind === "PRODUCT") &&
    typeof a.scannedAt === "string" &&
    (a.manual === undefined || typeof a.manual === "boolean") &&
    [a.targetId, a.qr, a.method].every((v) => v === undefined || (typeof v === "string" && v.length <= 200))
  );
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user || !["ADMIN", "DOOR"].includes(user.role)) return new Response("Não autorizado", { status: 401 });
  // Só aceita chamadas feitas pelo próprio site.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return new Response("Formato inválido", { status: 415 });
  }
  const eventId = (await params).id;
  if (!(await db.event.findUnique({ where: { id: eventId }, select: { id: true } }))) {
    return new Response("Evento não encontrado", { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as { device?: string; actions?: unknown[] } | null;
  const actions = body?.actions;
  if (!Array.isArray(actions) || actions.length > 100 || !actions.every(isAction)) {
    return new Response("Dados inválidos", { status: 400 });
  }
  const results: CheckInOutcome[] = [];
  // Em ordem de leitura, uma por vez, para a primeira entrada ser a que vale.
  for (const action of actions) {
    results.push(await checkIn(eventId, user.id, String(body?.device ?? ""), action));
  }
  return Response.json({ results });
}
