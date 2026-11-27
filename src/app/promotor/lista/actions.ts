"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePromoter } from "@/lib/auth";
import { db } from "@/lib/db";
import { field, handle, type FormState } from "@/lib/forms";
import { addNames } from "@/lib/guestlist";
import { UserError } from "@/lib/orders";

async function permitted() {
  const { promoter } = await requirePromoter();
  if (!promoter.canManageList) redirect("/promotor");
  return promoter;
}

/** Promotor só mexe na lista de eventos publicados que ainda não passaram. */
async function openEvent(eventId: string) {
  const event = await db.event.findFirst({
    where: { id: eventId, published: true, listEnabled: true, startsAt: { gte: new Date(Date.now() - 12 * 3600_000) } },
  });
  if (!event) throw new UserError("A lista deste evento está fechada.");
}

export async function promoterAddNames(eventId: string, _state: FormState, data: FormData): Promise<FormState> {
  const promoter = await permitted();
  return handle(async () => {
    await openEvent(eventId);
    const message = await addNames(eventId, String(data.get("names") ?? ""), promoter.id);
    revalidatePath("/promotor/lista");
    return message;
  });
}

export async function promoterRemoveName(eventId: string, _state: FormState, data: FormData): Promise<FormState> {
  const promoter = await permitted();
  return handle(async () => {
    await openEvent(eventId);
    await db.guestListEntry.deleteMany({
      where: { id: field(data, "entryId"), eventId, promoterId: promoter.id, checkedInAt: null },
    });
    revalidatePath("/promotor/lista");
  });
}
