"use client";

import { useEffect, useRef, useState } from "react";
import type { TicketArt } from "./draw";

// No iPhone e no iPad o link de download só abre o PDF em outra página. A folha do sistema
// tem "Salvar em Arquivos", onde a pessoa escolhe a pasta. O iPad se apresenta como Mac.
const onIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

// O desenho do ingresso só é carregado por quem vai usar.
const build = async (tickets: TicketArt[]) => (await import("./draw")).ticketsPdf(tickets);

function saveByLink(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function DownloadButton({ tickets, label, className = "btn block" }: { tickets: TicketArt[]; label: string; className?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "again" | "error">("idle");
  const ready = useRef<File | null>(null);
  const content = JSON.stringify(tickets);

  // A folha do iPhone só abre logo depois do toque, então o PDF é montado antes dele.
  useEffect(() => {
    ready.current = null;
    if (!onIos()) return;
    let current = true;
    const timer = setTimeout(() => {
      build(JSON.parse(content))
        .then((file) => {
          if (current) ready.current = file;
        })
        .catch(console.error); // o toque tenta de novo e mostra o erro
    }, 600);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [content]);

  async function share(file: File) {
    try {
      // Só o arquivo: com título ou texto, o iOS salva um arquivo de texto junto.
      await navigator.share({ files: [file] });
      setState("idle");
    } catch (error) {
      const { name } = error as Error;
      if (name === "AbortError") setState("idle"); // a pessoa fechou a folha
      // O toque "venceu" enquanto o PDF era montado: com ele pronto, o próximo toque abre na hora.
      else if (name === "NotAllowedError" && state !== "again") setState("again");
      else {
        console.error(error);
        saveByLink(file);
        setState("idle");
      }
    }
  }

  async function download() {
    try {
      let file = ready.current;
      if (!file) {
        setState("busy");
        file = ready.current = await build(tickets);
      }
      // Sem nenhuma espera entre o toque e a folha quando o PDF já está pronto.
      if (onIos() && navigator.canShare?.({ files: [file] })) await share(file);
      else {
        saveByLink(file);
        setState("idle");
      }
    } catch (error) {
      console.error(error);
      setState("error");
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={download} disabled={state === "busy"}>
        {state === "busy" ? "Preparando o PDF..." : state === "again" ? "Toque de novo para salvar" : label}
      </button>
      {state === "error" && <p className="alert error">Não foi possível gerar o PDF. Tente de novo.</p>}
    </>
  );
}
