"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";

/** Cartão que inclina de leve na direção do ponteiro, com um brilho que o acompanha. */
export function TiltCard({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const box = ref.current!.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    const style = ref.current!.style;
    style.setProperty("--rx", `${-y * 10}deg`);
    style.setProperty("--ry", `${x * 12}deg`);
    style.setProperty("--gx", `${(x + 0.5) * 100}%`);
    style.setProperty("--gy", `${(y + 0.5) * 100}%`);
  };
  const leave = () => {
    ref.current!.style.setProperty("--rx", "0deg");
    ref.current!.style.setProperty("--ry", "0deg");
  };
  return (
    <div ref={ref} className={`tilt ${className ?? ""}`} onPointerMove={move} onPointerLeave={leave} data-icon-host>
      {children}
    </div>
  );
}
