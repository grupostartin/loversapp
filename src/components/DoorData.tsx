"use client";

import { useEffect } from "react";
import { purgeOldEvents, wipeDoorData } from "@/lib/door-storage";

/** Nas páginas de quem não é da portaria (saiu, sessão vencida, outra conta): nada de dados no aparelho. */
export function ForgetDoorData() {
  useEffect(() => wipeDoorData(), []);
  return null;
}

/** Na lista da portaria: tira do aparelho os eventos que já passaram. */
export function PurgeDoorData({ keep }: { keep: string[] }) {
  useEffect(() => {
    purgeOldEvents(keep);
  }, [keep]);
  return null;
}
