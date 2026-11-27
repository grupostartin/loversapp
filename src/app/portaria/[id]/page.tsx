import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { DoorApp } from "./DoorApp";

export const metadata = { title: "Portaria" };

export default async function DoorEvent({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole("ADMIN", "DOOR");
  const event = await db.event.findUnique({ where: { id: (await params).id }, select: { id: true, title: true } });
  if (!event) notFound();
  return <DoorApp eventId={event.id} title={event.title} isAdmin={user.role === "ADMIN"} />;
}
