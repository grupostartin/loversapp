"use client";

import { useState } from "react";
import type { TicketArt } from "./draw";

export function DownloadButton({ tickets, label, className = "btn block" }: { tickets: TicketArt[]; label: string; className?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");

  async function download() {
    setState("busy");
    try {
      // O desenho só é baixado por quem toca no botão.
      const { downloadTickets } = await import("./draw");
      await downloadTickets(tickets);
      setState("idle");
    } catch (error) {
      console.error(error);
      setState("error");
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={download} disabled={state === "busy"}>
        {state === "busy" ? "Preparando o PDF..." : label}
      </button>
      {state === "error" && <p className="alert error">Não foi possível gerar o PDF. Tente de novo.</p>}
    </>
  );
}
