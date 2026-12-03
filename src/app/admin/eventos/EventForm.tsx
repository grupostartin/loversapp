import { ActionForm } from "@/components/ActionForm";
import { Affix, More, Segmented } from "@/components/Fields";
import type { Event } from "@/generated/prisma/client";
import { centsToInput, toLocalInput } from "@/lib/format";
import { saveEvent } from "./actions";
import { Steps } from "./Steps";
import { TicketBuilder } from "./TicketBuilder";

/** Evento novo é criado em passos; na edição fica tudo junto. */
export function EventForm({ event }: { event?: Event }) {
  return (
    <ActionForm action={saveEvent.bind(null, event?.id ?? null)}>
      {event ? (
        <div className="form-stack">
          <About event={event} />
          <List event={event} />
          <Publish event={event} />
          <div className="form-actions"><button className="btn">Salvar alterações</button></div>
        </div>
      ) : (
        <Steps
          submit="Criar evento"
          steps={[
            { title: "Evento", content: <section className="card"><About /></section> },
            { title: "Ingressos", content: <TicketBuilder /> },
            { title: "Publicar", content: <section className="card"><div className="form-stack"><List /><Publish /></div></section> },
          ]}
        />
      )}
    </ActionForm>
  );
}

function About({ event }: { event?: Event }) {
  return (
    <div className="form-stack">
      <label>Nome do evento<input name="title" required maxLength={120} defaultValue={event?.title} /></label>
      <label>Data e horário<input type="datetime-local" name="startsAt" required defaultValue={toLocalInput(event?.startsAt)} /></label>
      <div className="form-grid">
        <label>Local<input name="venue" maxLength={160} defaultValue={event?.venue} /></label>
        <label>Cidade<input name="city" maxLength={100} defaultValue={event?.city} /></label>
      </div>
      <label>Descrição <small>opcional</small><textarea name="description" rows={4} defaultValue={event?.description} /></label>
      <label>
        Banner <small>opcional</small>
        <input type="file" name="banner" accept="image/jpeg,image/png,image/webp" />
        <span className="field-hint">JPG, PNG ou WEBP, até 5 MB. Ideal: 1600 × 600.</span>
      </label>
      {event?.bannerId && <img className="banner summary-banner" src={`/api/img/${event.bannerId}`} alt="Banner atual" />}
      <More title="Mais opções" open={Boolean(event?.salesEndAt)}>
        <div className="form-stack">
          <label>
            Encerrar vendas em
            <input type="datetime-local" name="salesEndAt" defaultValue={toLocalInput(event?.salesEndAt)} />
            <span className="field-hint">Vazio: 12 horas depois do início.</span>
          </label>
          <label>
            Endereço da página
            <input name="slug" defaultValue={event?.slug} placeholder="gerado pelo nome" />
          </label>
        </div>
      </More>
    </div>
  );
}

function List({ event }: { event?: Event }) {
  const type = event?.listDiscountType ?? "FIXED";
  const discount = !event ? "0" : type === "PERCENT" ? String(event.listDiscountValue) : centsToInput(event.listDiscountValue);
  return (
    <div className="list-block form-stack">
      <label className="check">
        <span>Lista de entrada grátis</span>
        <input type="checkbox" name="listEnabled" defaultChecked={event?.listEnabled} />
      </label>
      <div className="list-fields form-stack">
        <label>
          Grátis até
          <input type="datetime-local" name="listFreeUntil" defaultValue={toLocalInput(event?.listFreeUntil)} />
          <span className="field-hint">Vazio: sem limite. Quem chegar depois paga na portaria.</span>
        </label>
        <label>Preço na portaria<Affix sign="R$" name="doorPrice" defaultValue={centsToInput(event?.doorPriceCents ?? 0)} /></label>
        <div className="combo">
          <Segmented name="listDiscountType" label="Desconto" options={[["FIXED", "R$"], ["PERCENT", "%"]]} defaultValue={type} />
          <input name="listDiscountValue" inputMode="decimal" aria-label="Valor do desconto" defaultValue={discount} />
        </div>
      </div>
    </div>
  );
}

function Publish({ event }: { event?: Event }) {
  return (
    <div>
      <label className="check publish">
        <span>Publicar no site</span>
        {/* Evento novo já sai publicado; quem quiser guardar como rascunho desmarca. */}
        <input type="checkbox" name="published" defaultChecked={event?.published ?? true} />
      </label>
      <p className="field-hint">Desmarcado, o evento fica como rascunho e não aparece no site.</p>
    </div>
  );
}
