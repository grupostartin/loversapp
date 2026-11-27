"use client";

import { useEffect, useRef } from "react";
import { money } from "@/lib/format";

/** No dinheiro, os centavos ficam apagados, como na referência. */
function html(value: number, kind: "money" | "int") {
  if (kind === "int") return Math.round(value).toLocaleString("pt-BR");
  const [whole, cents] = money(Math.round(value)).split(",");
  return `${whole}<small>,${cents}</small>`;
}

/** Número que conta de zero até o valor. O servidor já entrega o valor final. */
export function CountUp({ value, kind = "int", duration = 1300 }: { value: number; kind?: "money" | "int"; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = ref.current!;
    let frame = 0;
    let start = 0;
    const tick = (time: number) => {
      start ||= time;
      const progress = Math.min(1, (time - start) / duration);
      element.innerHTML = html(value * (1 - (1 - progress) ** 3), kind);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // Se o navegador pausar os quadros, o valor certo aparece mesmo assim.
    const safety = window.setTimeout(() => (element.innerHTML = html(value, kind)), duration + 400);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(safety);
    };
  }, [value, kind, duration]);

  return <span ref={ref} className="count" dangerouslySetInnerHTML={{ __html: html(value, kind) }} />;
}
