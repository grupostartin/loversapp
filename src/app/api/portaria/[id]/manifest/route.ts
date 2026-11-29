import { currentUser } from "@/lib/auth";
import { qrContent, qrHash, ticketDetail } from "@/lib/checkin";
import { db } from "@/lib/db";
import type { DoorManifest } from "@/lib/door";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user || !["ADMIN", "DOOR"].includes(user.role)) return new Response("Não autorizado", { status: 401 });

  const event = await db.event.findUnique({
    where: { id: (await params).id },
    include: {
      tickets: { include: { sector: true, order: { select: { buyerName: true } } } },
      listEntries: {
        include: { promoter: { include: { user: { select: { name: true } } } } },
        orderBy: { searchName: "asc" },
      },
    },
  });
  if (!event) return new Response("Evento não encontrado", { status: 404 });

  const manifest: DoorManifest = {
    generatedAt: new Date().toISOString(),
    rules: {
      listFreeUntil: event.listFreeUntil?.toISOString() ?? null,
      doorPriceCents: event.doorPriceCents,
      listDiscountType: event.listDiscountType,
      listDiscountValue: event.listDiscountValue,
    },
    tickets: event.tickets.map((t) => ({
      id: t.id,
      hash: qrHash(qrContent(t.code)),
      name: t.holderName,
      detail: ticketDetail(t),
      cancelled: t.status !== "VALID",
      checkedInAt: t.checkedInAt?.toISOString() ?? null,
    })),
    guests: event.listEntries.map((g) => ({
      id: g.id,
      name: g.name,
      promoter: g.promoter?.user.name ?? "Administração",
      checkedInAt: g.checkedInAt?.toISOString() ?? null,
    })),
  };
  return Response.json(manifest, { headers: { "Cache-Control": "no-store" } });
}
