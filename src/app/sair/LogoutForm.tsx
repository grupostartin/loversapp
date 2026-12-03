"use client";

import { useEffect, useState } from "react";
import { pendingReads, wipeDoorData } from "@/lib/door-storage";
import { logout } from "../entrar/actions";

export function LogoutForm() {
  const [pending, setPending] = useState(0);
  useEffect(() => setPending(pendingReads()), []);

  return (
    <>
      {pending > 0 && (
        <>
          <p className="alert warn">
            Há {pending} leitura(s) da portaria ainda não enviada(s). Abra a portaria com internet antes de sair. Se sair
            agora, elas ficam guardadas neste aparelho, sem os nomes, até alguém da portaria entrar de novo.
          </p>
          <p style={{ marginBottom: 12 }}><a className="btn secondary block" href="/portaria">Ir para a portaria</a></p>
        </>
      )}
      {/* Os dados da portaria saem do aparelho junto com a conta. */}
      <form action={logout} onSubmit={() => wipeDoorData()}>
        <button className="btn block">{pending > 0 ? "Sair mesmo assim" : "Sair"}</button>
      </form>
    </>
  );
}
