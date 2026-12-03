import Link from "next/link";
import { redirect } from "next/navigation";
import { GuestListSection } from "@/components/GuestListSection";
import { requirePromoter } from "@/lib/auth";
import { db } from "@/lib/db";
import { promoterAddNames, promoterRemoveName } from "./actions";

export default async function PromoterList({ searchParams }: { searchParams: Promise<{ evento?: string }> }) {
  const { promoter } = await requirePromoter();
  if (!promoter.canManageList) redirect("/promotor");
  const events = await db.event.findMany({
    where: { published: true, listEnabled: true, status: { not: "CANCELLED" }, startsAt: { gte: new Date(Date.now() - 12 * 3600_000) } },
    orderBy: { startsAt: "asc" },
  });
  const { evento } = await searchParams;
  const selected = events.find((e) => e.id === evento) ?? events[0];
  if (!selected) return <p className="card muted">Nenhum evento com lista aberta no momento.</p>;

  const entries = await db.guestListEntry.findMany({
    where: { eventId: selected.id, promoterId: promoter.id },
    include: { promoter: { include: { user: { select: { name: true } } } } },
    orderBy: { searchName: "asc" },
  });
  return (
    <>
      <h1>Lista</h1>
      <nav className="tabs">
        {events.map((event) => (
          <Link key={event.id} href={`/promotor/lista?evento=${event.id}`} className={event.id === selected.id ? "active" : ""}>
            {event.title}
          </Link>
        ))}
      </nav>
      <GuestListSection
        key={selected.id}
        entries={entries}
        addAction={promoterAddNames.bind(null, selected.id)}
        removeAction={promoterRemoveName.bind(null, selected.id)}
      />
    </>
  );
}
