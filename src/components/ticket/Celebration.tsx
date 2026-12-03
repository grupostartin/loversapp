"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { DownloadButton } from "./DownloadButton";
import type { TicketArt } from "./draw";

// Posição (%), atraso (s), tamanho (px) e desvio lateral (px) de cada coração.
const HEARTS = [
  [8, 0.55, 22, 20], [18, 0.9, 34, -14], [27, 0.65, 18, 10], [38, 1.15, 26, -26], [47, 0.75, 16, 18],
  [58, 1, 30, 24], [67, 0.6, 20, -12], [76, 1.2, 24, 14], [86, 0.8, 32, -22], [93, 1.05, 18, -8],
];

/** Festa curta logo depois da compra, uma vez por pedido em cada aparelho. */
export function Celebration({ orderCode, eventTitle, tickets }: { orderCode: string; eventTitle: string; tickets: TicketArt[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const many = tickets.length > 1;

  useEffect(() => {
    const key = `la:comemorou:${orderCode}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      // Sem armazenamento (aba anônima antiga): a festa aparece de novo, sem problema.
    }
    if (!dialog.current?.open) dialog.current?.showModal();
  }, [orderCode]);

  return (
    <dialog ref={dialog} className="celebrate" aria-labelledby="celebrate-title">
      <div className="hearts" aria-hidden="true">
        {HEARTS.map(([x, delay, size, drift]) => (
          <svg key={x} viewBox="0 0 24 22" style={{ left: `${x}%`, width: size, animationDelay: `${delay}s`, "--drift": `${drift}px` } as CSSProperties}>
            <path d="M12 21s-10-6.4-10-13.2C2 4.6 4.5 2 7.6 2 9.5 2 11.1 3 12 4.4 12.9 3 14.5 2 16.4 2 19.5 2 22 4.6 22 7.8 22 14.6 12 21 12 21z" />
          </svg>
        ))}
      </div>
      <div className="celebrate-box">
        <svg className="celebrate-check" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="44" />
          <path d="M30 52l14 14 27-30" />
        </svg>
        <h2 id="celebrate-title">{many ? "Ingressos garantidos!" : "Ingresso garantido!"}</h2>
        <p>{eventTitle}</p>
        <div className="celebrate-actions">
          <DownloadButton tickets={tickets} label={many ? `Baixar ${tickets.length} ingressos (PDF)` : "Baixar ingresso (PDF)"} />
          <button type="button" className="btn secondary block" onClick={() => dialog.current?.close()}>
            {many ? "Ver ingressos" : "Ver ingresso"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
