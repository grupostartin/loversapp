"use client";

import { useState } from "react";
import type { Companion } from "@/lib/account";
import { birthDay } from "@/lib/format";

/**
 * Nome e data de nascimento de quem vai com o comprador. O ingresso do comprador
 * usa os dados de "Seus dados", e o CPF só é pedido dele.
 */
export function TicketHolders({ tickets, companions }: { tickets: { key: string; label: string }[]; companions: Companion[] }) {
  const [mine, setMine] = useState(tickets[0]?.key ?? "");
  if (tickets.length < 2) return null;
  // Só faz sentido perguntar qual é o seu quando há ingressos diferentes no pedido.
  const mixed = new Set(tickets.map((t) => t.label)).size > 1;

  return (
    <div className="holders">
      <input type="hidden" name="mine" value={mine} />
      <h3>Quem vai com você</h3>
      <p className="muted small-text">Cada pessoa recebe um QR Code próprio. Não precisa do CPF delas.</p>
      {mixed && (
        <label>
          Qual ingresso é o seu?
          <select value={mine} onChange={(event) => setMine(event.target.value)}>
            {tickets.map((t, index) => (
              <option key={t.key} value={t.key}>{`Ingresso ${index + 1} · ${t.label}`}</option>
            ))}
          </select>
        </label>
      )}
      {tickets.map((ticket, index) => (
        <div className="holder" key={ticket.key}>
          <p>
            <strong>Ingresso {index + 1}</strong> <span className="muted small-text">{ticket.label}</span>
          </p>
          {ticket.key === mine ? (
            <p className="muted small-text">É o seu: usa os dados acima.</p>
          ) : (
            <Person id={ticket.key} companions={companions} />
          )}
        </div>
      ))}
    </div>
  );
}

/** Um acompanhante. Quem já foi com o comprador antes é preenchido com um toque. */
function Person({ id, companions }: { id: string; companions: Companion[] }) {
  const [person, setPerson] = useState<Companion>({ name: "", birthDate: "" });
  return (
    <div className="form-grid">
      {companions.length > 0 && (
        <label className="full">
          Já foi com você
          <select value="" onChange={(event) => setPerson(companions[Number(event.target.value)] ?? person)}>
            <option value="">Preencher com alguém de uma compra anterior</option>
            {companions.map((c, index) => (
              <option key={index} value={index}>{`${c.name} · ${birthDay(new Date(`${c.birthDate}T00:00:00Z`))}`}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Nome completo
        <input name={`p_${id}_name`} required maxLength={120} autoComplete="off" value={person.name} onChange={(e) => setPerson({ ...person, name: e.target.value })} />
      </label>
      <label>
        Data de nascimento
        <input name={`p_${id}_birth`} required type="date" min="1900-01-01" autoComplete="off" value={person.birthDate} onChange={(e) => setPerson({ ...person, birthDate: e.target.value })} />
      </label>
    </div>
  );
}
