"use client";

import { useState } from "react";
import { LOT_MODE_LABEL } from "@/lib/format";
import { LotFields } from "./LotFields";

/** Ingressos configurados já na criação do evento: um bloco por setor e lote. */
export function TicketBuilder() {
  const [rows, setRows] = useState([0]);
  const [next, setNext] = useState(1);

  return (
    <section className="card">
      <h2>Ingressos e preços</h2>
      <p className="muted small-text">
        Cada bloco é um lote. Use o mesmo nome de setor para os lotes que vendem em sequência.
      </p>
      {rows.map((id, index) => (
        <div className="ticket-block" key={id}>
          <header>
            <strong>Ingresso {index + 1}</strong>
            {rows.length > 0 && (
              <button type="button" className="btn secondary small" onClick={() => setRows(rows.filter((row) => row !== id))}>
                Remover
              </button>
            )}
          </header>
          <input type="hidden" name="ticketRow" value={id} />
          <div className="form-grid">
            <label>Setor<input name={`t${id}_sector`} required defaultValue="Pista" placeholder="Pista, VIP, Camarote..." /></label>
            <label>
              Virada de lote
              <select name={`t${id}_lotMode`} defaultValue="QUANTITY_OR_DATE">
                {Object.entries(LOT_MODE_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          </div>
          <LotFields prefix={`t${id}_`} />
        </div>
      ))}
      <button
        type="button"
        className="btn secondary block"
        onClick={() => {
          setRows([...rows, next]);
          setNext(next + 1);
        }}
      >
        + Adicionar outro lote ou setor
      </button>
      <p className="muted small-text" style={{ marginTop: 8 }}>
        Quando vários blocos são do mesmo setor, vale a virada de lote escolhida no primeiro.
      </p>
    </section>
  );
}
