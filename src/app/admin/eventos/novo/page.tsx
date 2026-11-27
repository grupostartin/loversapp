import { requireRole } from "@/lib/auth";
import { EventForm } from "../EventForm";

export default async function NewEvent() {
  await requireRole("ADMIN");
  return (
    <>
      <h1>Novo evento</h1>
      <EventForm />
    </>
  );
}
