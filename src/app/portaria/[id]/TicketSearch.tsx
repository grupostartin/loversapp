"use client";

import { useEffect, useRef, useState } from "react";
import { cpfKey, findTickets, parseDoorQuery, type DoorProduct, type DoorTicket } from "@/lib/door";
import { dateTime } from "@/lib/format";
import { Products } from "./Products";
import { sha256 } from "./sha256";

const LIMIT = 30;

/** Cliente sem o QR Code: procura pelo nome ou CPF e libera só depois de conferir o documento. */
export function TicketSearch({
  eventId,
  tickets,
  products,
  notes,
  onConfirm,
  onDeliver,
}: {
  eventId: string;
  tickets: DoorTicket[] | null;
  products: DoorProduct[];
  notes: Record<string, string>;
  onConfirm: (ticket: DoorTicket) => void;
  onDeliver: (item: DoorProduct, person: string) => void;
}) {
  const [text, setText] = useState("");
  const [hashed, setHashed] = useState({ cpf: "", hash: "" });
  const [chosen, setChosen] = useState<string | null>(null);

  const query = parseDoorQuery(text);
  const cpf = "cpf" in query ? query.cpf : "";

  useEffect(() => {
    if (!cpf) return;
    let current = true;
    void sha256(cpfKey(eventId, cpf)).then((hash) => current && setHashed({ cpf, hash }));
    return () => {
      current = false;
    };
  }, [cpf, eventId]);

  let found: DoorTicket[] | null = null;
  if (tickets && "words" in query) found = findTickets(tickets, query);
  if (tickets && cpf && hashed.cpf === cpf) found = findTickets(tickets, { cpfHash: hashed.hash });
  const selected = tickets?.find((ticket) => ticket.id === chosen);
  // Uma pessoa pode ter vários ingressos na busca; os produtos dela aparecem uma vez só.
  const owners = new Map<string, string>();
  for (const ticket of found?.slice(0, LIMIT) ?? []) {
    if (ticket.group && !ticket.cancelled && !owners.has(ticket.group)) owners.set(ticket.group, ticket.buyer || ticket.name);
  }

  return (
    <section>
      <label>
        Nome completo ou CPF
        <input type="search" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
      </label>
      {!tickets && <p className="muted">Baixando dados do evento...</p>}
      {text.trim() && "hint" in query && <p className="muted small-text">{query.hint}</p>}
      {found?.length === 0 && (
        <p className="alert warn">
          Nenhum ingresso encontrado. Confira o que foi digitado. Quem veio como acompanhante não informou CPF: busque
          pelo nome ou pelo CPF de quem comprou.
        </p>
      )}
      <ul className="door-list">
        {found?.slice(0, LIMIT).map((ticket) => (
          <li key={ticket.id}>
            <span>
              <strong>{ticket.name}</strong>
              <br />
              <span className="muted small-text door-detail">{ticket.detail}</span>
              {ticket.checkedInAt && !ticket.cancelled && (
                <span className="muted small-text door-detail">{`\nEntrou em ${dateTime(ticket.checkedInAt)}`}</span>
              )}
            </span>
            {ticket.cancelled ? (
              <span className="badge brand">Cancelado</span>
            ) : ticket.checkedInAt ? (
              <span className="badge warn">Já entrou</span>
            ) : (
              <button type="button" className="btn small" onClick={() => setChosen(ticket.id)}>Conferir</button>
            )}
          </li>
        ))}
      </ul>
      {found && found.length > LIMIT && <p className="muted small-text">Digite mais para refinar a busca.</p>}
      {[...owners].map(([group, person]) => {
        const items = products.filter((item) => item.group === group);
        return (
          items.length > 0 && (
            <section className="card" key={group}>
              <h3>Produtos de {person}</h3>
              <Products items={items} notes={notes} onDeliver={(item) => onDeliver(item, person)} />
            </section>
          )
        );
      })}
      {selected && (
        <ConfirmEntry
          ticket={selected}
          onClose={() => setChosen(null)}
          onConfirm={() => {
            setChosen(null);
            onConfirm(selected);
          }}
        />
      )}
    </section>
  );
}

/** Popup de confirmação. É montado a cada escolha, então a caixa sempre começa desmarcada. */
function ConfirmEntry({ ticket, onClose, onConfirm }: { ticket: DoorTicket; onClose: () => void; onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [checked, setChecked] = useState(false);
  const unavailable = ticket.cancelled || Boolean(ticket.checkedInAt);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  return (
    <dialog ref={dialog} className="modal" aria-labelledby="confirm-entry" onClose={onClose}>
      <div className="modal-box">
        <header>
          <h2 id="confirm-entry">Entrada sem QR Code</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Fechar">×</button>
        </header>
        <div className="door-person">
          <strong>{ticket.name}</strong>
          <span className="door-detail">{ticket.detail}</span>
        </div>
        {unavailable ? (
          // Outro aparelho pode ter liberado enquanto o popup estava aberto.
          <p className="alert error">{ticket.cancelled ? "Ingresso cancelado." : "Este ingresso já entrou."}</p>
        ) : (
          <>
            <p className="muted small-text">Peça um documento com foto e compare com os dados acima.</p>
            <label className="check">
              <span>Conferi o documento com foto</span>
              <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            </label>
          </>
        )}
        <div className="form-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Voltar</button>
          <button type="button" className="btn" disabled={!checked || unavailable} onClick={onConfirm}>Confirmar entrada</button>
        </div>
      </div>
    </dialog>
  );
}
