import { currentUser } from "@/lib/auth";
import { doorProducts, qrContent, sha256Hex, ticketDetail } from "@/lib/checkin";
import { db } from "@/lib/db";
import { cpfKey, doorGroup, type DoorManifest } from "@/lib/door";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user || !["ADMIN", "DOOR"].includes(user.role)) return new Response("Não autorizado", { status: 401 });

  const event = await db.event.findUnique({
    where: { id: (await params).id },
    include: {
      tickets: { include: { sector: true, order: { select: { id: true, userId: true, buyerName: true, buyerCpf: true } } } },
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
    products: await doorProducts(db, event.id),
    tickets: event.tickets.map((t) => ({
      id: t.id,
      group: t.order ? doorGroup(t.order) : "",
      hash: sha256Hex(qrContent(t.code)),
      name: t.holderName,
      detail: ticketDetail(t),
      buyer: t.order?.buyerName ?? "",
      cpfHash: t.order ? sha256Hex(cpfKey(event.id, t.order.buyerCpf)) : null,
      own: t.holderCpf !== null,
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
