import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { GuestListSection } from "@/components/GuestListSection";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateTime, money, ORDER_STATUS_LABEL } from "@/lib/format";
import {
  addProductImage,
  adminAddNames,
  adminRemoveName,
  cancelCourtesy,
  cancelOrderAction,
  deleteEvent,
  issueCourtesy,
  removeProductImage,
} from "../actions";
import { EventForm } from "../EventForm";
import { LotsTab } from "./LotsTab";

const TABS = [
  ["dados", "Dados e banner"],
  ["produtos", "Produtos"],
  ["lotes", "Setores e lotes"],
  ["cortesias", "Cortesias"],
  ["lista", "Lista"],
  ["pedidos", "Pedidos"],
];

export default async function AdminEvent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string }>;
}) {
  await requireRole("ADMIN");
  const { id } = await params;
  const { aba = "dados" } = await searchParams;
  const event = await db.event.findUnique({ where: { id } });
  if (!event) notFound();

  return (
    <>
      <div className="row between">
        <h1>{event.title}</h1>
        <Link className="btn secondary" href={`/evento/${event.slug}`}>Ver página</Link>
      </div>
      <nav className="tabs">
        {TABS.map(([key, label]) => (
          <Link key={key} href={`/admin/eventos/${id}?aba=${key}`} className={aba === key ? "active" : ""}>{label}</Link>
        ))}
      </nav>
      {aba === "dados" && (
        <>
          <EventForm event={event} />
          <ActionForm action={deleteEvent.bind(null, id)} confirm="Excluir este evento definitivamente?">
            <button className="btn secondary small" style={{ marginTop: 16 }}>Excluir evento</button>
          </ActionForm>
        </>
      )}
      {aba === "produtos" && <Products eventId={id} />}
      {aba === "lotes" && <Lots eventId={id} />}
      {aba === "cortesias" && <Courtesies eventId={id} />}
      {aba === "lista" && <List eventId={id} enabled={event.listEnabled} />}
      {aba === "pedidos" && <Orders eventId={id} />}
    </>
  );
}

async function Products({ eventId }: { eventId: string }) {
  const images = await db.eventImage.findMany({ where: { eventId }, orderBy: { position: "asc" } });
  return (
    <>
      <section className="card">
        <h2>Adicionar imagem de produto</h2>
        <ActionForm action={addProductImage.bind(null, eventId)} resetOnSuccess>
          <div className="form-grid">
            <label>Imagem (até 5 MB)<input type="file" name="image" required accept="image/jpeg,image/png,image/webp" /></label>
            <label>Legenda<input name="caption" placeholder="Copo, abadá, pulseira..." /></label>
            <button className="btn">Enviar</button>
          </div>
        </ActionForm>
      </section>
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
    include: { lots: { orderBy: { position: "asc" }, include: { prices: { orderBy: { category: "asc" } } } } },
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
      <section className="card">
        <h2>Emitir cortesia</h2>
        {sectors.length === 0 ? (
          <p className="muted">Crie um setor antes.</p>
        ) : (
          <ActionForm action={issueCourtesy.bind(null, eventId)} resetOnSuccess>
            <div className="form-grid">
              <label>Nome do convidado<input name="holderName" required /></label>
              <label>
                Setor
                <select name="sectorId">{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              </label>
              <label>Quantidade<input name="quantity" type="number" min={1} max={50} defaultValue={1} /></label>
              <button className="btn">Emitir</button>
            </div>
          </ActionForm>
        )}
        <p className="muted small-text" style={{ marginTop: 10 }}>Cortesias não descontam do estoque dos lotes.</p>
      </section>
      <section className="card">
        <ActionForm action={cancelCourtesy.bind(null, eventId)} confirm="Cancelar esta cortesia?">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Convidado</th><th>Setor</th><th>Situação</th><th /></tr></thead>
              <tbody>
                {tickets.map((ticket) => (
                  <tr key={ticket.id}>
                    <td>{ticket.holderName}</td>
                    <td>{ticket.sector.name}</td>
                    <td>{ticket.status === "CANCELLED" ? "Cancelada" : ticket.checkedInAt ? "Já entrou" : "Válida"}</td>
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

async function Orders({ eventId }: { eventId: string }) {
  const orders = await db.order.findMany({
    where: { eventId },
    include: { items: true, promoter: { include: { user: { select: { name: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  return (
    <section className="card">
      <ActionForm
        action={cancelOrderAction.bind(null, eventId)}
        confirm="Cancelar este pedido? Os ingressos deixam de valer. O dinheiro NÃO é devolvido automaticamente."
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Comprador</th><th>Data</th><th>Promotor</th><th>Situação</th><th className="num">Qtd</th><th className="num">Total</th><th /></tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td>
                    <Link href={`/pedido/${order.code}`}><u>{order.buyerName}</u></Link>
                    <br />
                    <span className="muted small-text">{order.buyerEmail} · {order.buyerPhone}</span>
                  </td>
                  <td>{dateTime(order.createdAt)}</td>
                  <td>{order.promoter?.user.name ?? "-"}</td>
                  <td>
                    {ORDER_STATUS_LABEL[order.status]}
                    {order.isTest && order.status === "PAID" ? " (teste)" : ""}
                  </td>
                  <td className="num">{order.items.reduce((s, i) => s + i.quantity, 0)}</td>
                  <td className="num">{money(order.totalCents)}</td>
                  <td className="num">
                    {order.status !== "CANCELLED" && (
                      <button className="btn secondary small" name="orderId" value={order.id}>Cancelar</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {orders.length === 0 && <p className="muted">Nenhum pedido ainda.</p>}
      </ActionForm>
    </section>
  );
}
