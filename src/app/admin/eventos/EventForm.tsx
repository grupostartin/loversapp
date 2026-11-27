import { ActionForm } from "@/components/ActionForm";
import type { Event } from "@/generated/prisma/client";
import { centsToInput, toLocalInput } from "@/lib/format";
import { saveEvent } from "./actions";
import { TicketBuilder } from "./TicketBuilder";

export function EventForm({ event }: { event?: Event }) {
  const discount = event
    ? event.listDiscountType === "PERCENT"
      ? String(event.listDiscountValue)
      : centsToInput(event.listDiscountValue)
    : "0";
  return (
    <ActionForm action={saveEvent.bind(null, event?.id ?? null)}>
      <section className="card">
        <h2>Dados do evento</h2>
        <div className="form-grid">
          <label className="full">Nome do evento<input name="title" required defaultValue={event?.title} /></label>
          <label>Data e horário<input type="datetime-local" name="startsAt" required defaultValue={toLocalInput(event?.startsAt)} /></label>
          <label>Local<input name="venue" defaultValue={event?.venue} /></label>
          <label>Cidade<input name="city" defaultValue={event?.city} /></label>
          <label>Endereço da página (opcional)<input name="slug" defaultValue={event?.slug} placeholder="gerado pelo nome" /></label>
          <label className="full">Descrição<textarea name="description" rows={5} defaultValue={event?.description} /></label>
          <label className="full">
            Banner (JPG, PNG ou WEBP, até 5 MB; ideal 1600x600)
            <input type="file" name="banner" accept="image/jpeg,image/png,image/webp" />
          </label>
          {event?.bannerId && <img className="full banner" src={`/api/img/${event.bannerId}`} alt="Banner atual" />}
        </div>
      </section>
      {!event && <TicketBuilder />}
      <section className="card">
        <h2>Lista</h2>
        <label className="check"><input type="checkbox" name="listEnabled" defaultChecked={event?.listEnabled} />Este evento tem lista</label>
        <p className="muted small-text">
          Quem está na lista entra de graça. Se houver horário limite, quem chegar depois paga o preço de portaria menos o desconto.
        </p>
        <div className="form-grid">
          <label>Grátis até (vazio = sem limite)<input type="datetime-local" name="listFreeUntil" defaultValue={toLocalInput(event?.listFreeUntil)} /></label>
          <label>Preço cheio na portaria (R$)<input name="doorPrice" inputMode="decimal" defaultValue={centsToInput(event?.doorPriceCents ?? 0)} /></label>
          <label>
            Tipo de desconto
            <select name="listDiscountType" defaultValue={event?.listDiscountType ?? "FIXED"}>
              <option value="FIXED">Valor em R$</option>
              <option value="PERCENT">Porcentagem</option>
            </select>
          </label>
          <label>Desconto após o limite<input name="listDiscountValue" inputMode="decimal" defaultValue={discount} /></label>
        </div>
      </section>
      <section className="card">
        <label className="check"><input type="checkbox" name="published" defaultChecked={event?.published} />Publicado (aparece no site)</label>
        <button className="btn block" style={{ marginTop: 14 }}>{event ? "Salvar alterações" : "Criar evento"}</button>
      </section>
    </ActionForm>
  );
}
