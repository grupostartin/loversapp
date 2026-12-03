import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { GuestListSection } from "@/components/GuestListSection";
import { Modal } from "@/components/Modal";
import { SectionMenu } from "@/components/SectionMenu";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateTime, eventDate } from "@/lib/format";
import { eventSituation, salesDeadline, SITUATION_LABEL } from "@/lib/rules";
import {
  addProductImage,
  adminAddNames,
  adminRemoveName,
  cancelCourtesy,
  deleteEvent,
  issueCourtesy,
  removeProductImage,
} from "../actions";
import { EventForm } from "../EventForm";
import { EventStatusBar } from "./EventStatusBar";
import { LotsTab } from "./LotsTab";
import { SoldTab } from "./SoldTab";

const TABS = [
  ["vendidos", "Ingressos vendidos"],
  ["lotes", "Lotes e preços"],
  ["cortesias", "Cortesias"],
  ["lista", "Lista"],
  ["produtos", "Produtos"],
  ["dados", "Dados e banner"],
];

export default async function AdminEvent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string; q?: string }>;
}) {
  await requireRole("ADMIN");
  const { id } = await params;
  const { aba = "vendidos", q = "" } = await searchParams;
  const event = await db.event.findUnique({ where: { id } });
  if (!event) notFound();

  return (
    <>
      <div className="row between">
        <h1>{event.title}</h1>
        <Link className="btn secondary" href={`/evento/${event.slug}`}>Ver página</Link>
      </div>
      <p className="muted event-sub">{eventDate(event)}{event.venue && ` · ${event.venue}`}</p>
      <EventStatusBar event={event} />
      <SectionMenu
        current={aba}
        options={TABS.map(([key, label]) => ({ key, label, href: `/admin/eventos/${id}?aba=${key}` }))}
      />
      <nav className="tabs">
        {TABS.map(([key, label]) => (
          <Link key={key} href={`/admin/eventos/${id}?aba=${key}`} className={aba === key ? "active" : ""}>{label}</Link>
        ))}
      </nav>
      {aba === "vendidos" && <SoldTab eventId={id} query={q.trim().slice(0, 80)} />}
      {aba === "dados" && (
        <section className="card">
          {event.bannerId && <img className="banner summary-banner" src={`/api/img/${event.bannerId}`} alt="Banner do evento" />}
          <dl className="summary">
            <div><dt>Data e horário</dt><dd>{eventDate(event)}</dd></div>
            <div><dt>Vendas até</dt><dd>{dateTime(salesDeadline(event))}</dd></div>
            <div><dt>Local</dt><dd>{[event.venue, event.city].filter(Boolean).join(" · ") || "-"}</dd></div>
            <div><dt>Situação</dt><dd>{event.published ? "Publicado no site" : "Rascunho"} · {SITUATION_LABEL[eventSituation(event)]}</dd></div>
            <div><dt>Lista</dt><dd>{event.listEnabled ? "Ativada" : "Desativada"}</dd></div>
            <div className="full"><dt>Descrição</dt><dd className="pre">{event.description || "-"}</dd></div>
          </dl>
          <div className="row">
            <Modal label="Editar evento" title="Editar evento">
              <EventForm event={event} />
            </Modal>
            <ActionForm action={deleteEvent.bind(null, id)} confirm="Excluir este evento definitivamente?">
              <button className="btn secondary">Excluir evento</button>
            </ActionForm>
          </div>
        </section>
      )}
      {aba === "produtos" && <Products eventId={id} />}
      {aba === "lotes" && <Lots eventId={id} />}
      {aba === "cortesias" && <Courtesies eventId={id} />}
      {aba === "lista" && <List eventId={id} enabled={event.listEnabled} />}
    </>
  );
}

async function Products({ eventId }: { eventId: string }) {
  const images = await db.eventImage.findMany({ where: { eventId }, orderBy: { position: "asc" } });
  return (
    <>
      <div className="toolbar">
        <p className="muted">Fotos dos produtos mostradas na página do evento.</p>
        <Modal label="+ Adicionar imagem" title="Nova imagem de produto">
          <ActionForm action={addProductImage.bind(null, eventId)} resetOnSuccess>
            <div className="form-stack">
              <label>Imagem<input type="file" name="image" required accept="image/jpeg,image/png,image/webp" /><span className="field-hint">Até 5 MB.</span></label>
              <label>Legenda <small>opcional</small><input name="caption" maxLength={80} placeholder="Copo, abadá, pulseira..." /></label>
            </div>
            <div className="form-actions"><button className="btn">Enviar</button></div>
          </ActionForm>
        </Modal>
      </div>
      <section className="card">
        <ActionForm action={removeProductImage.bind(null, eventId)} confirm="Remover esta imagem?">
          {images.length === 0 && <p className="muted">Nenhuma imagem ainda.</p>}
          <div className="gallery">
            {images.map((image) => (
              <figure key={image.id}>
                <img src={`/api/img/${image.imageId}`} alt={image.caption} />
                <figcaption>{image.caption}</figcaption>
                <button className="btn secondary small" name="id" value={image.id}>Remover</button>
              </figure>
            ))}
          </div>
        </ActionForm>
      </section>
    </>
  );
}

async function Lots({ eventId }: { eventId: string }) {
  const sectors = await db.sector.findMany({
    where: { eventId },
    orderBy: { position: "asc" },
    include: { lots: { orderBy: { position: "asc" }, include: { prices: { orderBy: [{ position: "asc" }, { id: "asc" }] } } } },
  });
  return <LotsTab eventId={eventId} sectors={sectors} />;
}

async function Courtesies({ eventId }: { eventId: string }) {
  const [sectors, tickets] = await Promise.all([
    db.sector.findMany({ where: { eventId }, orderBy: { position: "asc" } }),
    db.ticket.findMany({
      where: { eventId, category: "CORTESIA" },
      include: { sector: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return (
    <>
      <div className="toolbar">
        <p className="muted">Cortesias não descontam do estoque dos lotes.</p>
        {sectors.length > 0 && (
          <Modal label="+ Emitir cortesia" title="Emitir cortesia">
            <ActionForm action={issueCourtesy.bind(null, eventId)} resetOnSuccess>
              <div className="form-stack">
                <label>Nome do convidado<input name="holderName" required maxLength={120} /></label>
                <div className="form-grid pair">
                  <label>
                    Setor
                    <select name="sectorId">{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                  </label>
                  <label>Quantidade<input name="quantity" type="number" inputMode="numeric" min={1} max={50} defaultValue={1} /></label>
                </div>
              </div>
              <div className="form-actions"><button className="btn">Emitir</button></div>
            </ActionForm>
          </Modal>
        )}
      </div>
      {sectors.length === 0 && <p className="card muted">Crie um setor antes.</p>}
      <section className="card">
        <ActionForm action={cancelCourtesy.bind(null, eventId)} confirm="Cancelar esta cortesia?">
          <div className="table-wrap">
            <table className="stack-table">
              <thead><tr><th>Convidado</th><th>Setor</th><th>Situação</th><th /></tr></thead>
              <tbody>
                {tickets.map((ticket) => (
                  <tr key={ticket.id}>
                    <td data-label="Convidado"><strong>{ticket.holderName}</strong></td>
                    <td data-label="Setor">{ticket.sector.name}</td>
                    <td data-label="Situação">{ticket.status === "CANCELLED" ? "Cancelada" : ticket.checkedInAt ? "Já entrou" : "Válida"}</td>
                    <td className="num">
                      {ticket.status === "VALID" && (
                        <span className="row" style={{ justifyContent: "flex-end" }}>
                          <Link className="btn small" href={`/ingresso/${ticket.code}`} target="_blank">Abrir QR</Link>
                          {!ticket.checkedInAt && (
                            <button className="btn secondary small" name="ticketId" value={ticket.id}>Cancelar</button>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ActionForm>
      </section>
    </>
  );
}

async function List({ eventId, enabled }: { eventId: string; enabled: boolean }) {
  if (!enabled) return <p className="card muted">Ative a lista na aba "Dados e banner".</p>;
  const entries = await db.guestListEntry.findMany({
    where: { eventId },
    include: { promoter: { include: { user: { select: { name: true } } } } },
    orderBy: { searchName: "asc" },
  });
  return (
    <GuestListSection
      entries={entries}
      addAction={adminAddNames.bind(null, eventId)}
      removeAction={adminRemoveName.bind(null, eventId)}
    />
  );
}
