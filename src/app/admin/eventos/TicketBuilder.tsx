"use client";

import { useCallback, useRef, useState } from "react";
import { More } from "@/components/Fields";
import { LOT_MODE_LABEL } from "@/lib/format";
import { emptyLot, type LineDraft, type LotDraft } from "./lot-draft";
import { LotEditor } from "./LotEditor";

interface Block {
  key: number;
  sector: string;
  draft: LotDraft;
}

/** Ingressos configurados já na criação do evento: um bloco por lote. */
export function TicketBuilder() {
  const [blocks, setBlocks] = useState<Block[]>([{ key: 0, sector: "Pista", draft: emptyLot() }]);
  // O que está preenchido em cada bloco, para o próximo já começar parecido.
  const filled = useRef(new Map<number, LineDraft[]>());

  const add = () => {
    const last = blocks[blocks.length - 1];
    const key = Math.max(...blocks.map((block) => block.key)) + 1;
    const lots = blocks.filter((block) => block.sector === last.sector).length;
    const lines = (filled.current.get(last.key) ?? last.draft.lines).map((line) => ({ ...line, price: "" }));
    setBlocks([...blocks, { key, sector: last.sector, draft: { ...emptyLot(`${lots + 1}º lote`), lines } }]);
  };

  return (
    <>
      {blocks.map((block, index) => (
        <section className="ticket-block" key={block.key}>
          <header>
            <h2>Lote {index + 1}</h2>
            {blocks.length > 1 && (
              <button type="button" className="text-btn" onClick={() => setBlocks(blocks.filter((other) => other.key !== block.key))}>
                Remover
              </button>
            )}
          </header>
          <input type="hidden" name="ticketRow" value={block.key} />
          <div className="form-stack">
            <label>
              Setor
              <input
                name={`t${block.key}_sector`}
                required
                maxLength={60}
                placeholder="Pista, VIP, Camarote..."
                value={block.sector}
                onChange={(e) => setBlocks(blocks.map((other) => (other.key === block.key ? { ...other, sector: e.target.value } : other)))}
              />
            </label>
            <BlockEditor block={block} filled={filled.current} />
            <More title="Virada de lote">
              <select name={`t${block.key}_lotMode`} defaultValue="QUANTITY_OR_DATE" aria-label="Virada de lote">
                {Object.entries(LOT_MODE_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              <span className="field-hint">Vale a escolha do primeiro lote de cada setor.</span>
            </More>
          </div>
        </section>
      ))}
      <button type="button" className="add-block" onClick={add}>+ Outro lote ou setor</button>
    </>
  );
}

function BlockEditor({ block, filled }: { block: Block; filled: Map<number, LineDraft[]> }) {
  const remember = useCallback((lines: LineDraft[]) => filled.set(block.key, lines), [filled, block.key]);
  return <LotEditor initial={block.draft} prefix={`t${block.key}_`} onLines={remember} />;
}
