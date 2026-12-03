"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Contagem da reserva. Com `watch`, a tela se atualiza sozinha para mostrar o ingresso assim que o
 * pagamento for confirmado; quando o prazo acaba, atualiza para mostrar a situação nova.
 */
export function ReservationClock({ until, watch }: { until: string; watch: boolean }) {
  const router = useRouter();
  const [seconds, setSeconds] = useState<number | null>(null);

  useEffect(() => {
    const end = new Date(until).getTime();
    let ticks = 0;
    let expired = false;
    const tick = () => {
      const left = Math.max(0, Math.round((end - Date.now()) / 1000));
      setSeconds(left);
      ticks++;
      if (left === 0 && !expired) {
        expired = true;
        router.refresh();
      } else if (watch && left > 0 && ticks % 5 === 0 && document.visibilityState === "visible") {
        router.refresh();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until, watch, router]);

  const text = seconds === null ? "--:--" : `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <p className="reserve-clock" role="timer">
      <span>Ingressos reservados para você</span>
      <strong>{text}</strong>
    </p>
  );
}
