"use client";

// Gráfico de área do celular: um ponto por dia (ou por mês) e um marcador que segue o dedo.
import type { PointerEvent } from "react";
import { niceMax, type Group } from "@/lib/dashboard-math";
import { money } from "@/lib/format";

interface Props {
  groups: Group[];
  selected: number;
  onSelect: (index: number) => void;
  /** Texto do eixo para cada ponto ("" esconde). */
  tick: (index: number) => string;
  axis: (cents: number) => string;
  children: React.ReactNode;
  label: string;
}

export function AreaChart({ groups, selected, onSelect, tick, axis, children, label }: Props) {
  const max = niceMax(Math.max(...groups.map((group) => group.cents)));
  const last = groups.length - 1;
  const x = (index: number) => (index / last) * 100;
  const y = (cents: number) => 100 - (cents / max) * 100;

  // Curva suave que nunca passa dos valores reais (os controles ficam na altura de cada ponto).
  const line = groups
    .map((group, index) => {
      if (index === 0) return `M0,${y(group.cents)}`;
      const middle = (x(index - 1) + x(index)) / 2;
      return `C${middle},${y(groups[index - 1].cents)} ${middle},${y(group.cents)} ${x(index)},${y(group.cents)}`;
    })
    .join(" ");

  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    onSelect(Math.max(0, Math.min(last, Math.round(((event.clientX - box.left) / box.width) * last))));
  };
  const at = x(selected);
  const height = 100 - y(groups[selected].cents);

  return (
    <div className="area-plot" role="img" aria-label={`${label} ${groups[selected].title}: ${money(groups[selected].cents)}.`}>
      <div className="area-scale" aria-hidden="true">
        {[4, 3, 2, 1, 0].map((step) => (
          <div key={step} style={{ bottom: `${step * 25}%` }}><span>{axis((max / 4) * step)}</span></div>
        ))}
      </div>
      <div className="area-canvas" onPointerDown={point} onPointerMove={point} aria-hidden="true">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs>
            <linearGradient id="area-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ff2b36" stopOpacity=".55" />
              <stop offset="1" stopColor="#ff2b36" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path className="area" d={`${line} L100,100 L0,100 Z`} fill="url(#area-fill)" />
          <path className="line" d={line} />
        </svg>
        <span className="marker-line" style={{ left: `${at}%`, height: `${height}%` }} />
        <span className="marker-dot" style={{ left: `${at}%`, bottom: `${height}%` }} />
        <div className="tooltip" style={{ "--at": at, bottom: `calc(${height}% + 16px)` } as React.CSSProperties}>
          {children}
        </div>
        <div className="area-ticks">
          {groups.map((group, index) =>
            tick(index) ? (
              <span key={group.title} className={index === selected ? "on" : ""} style={{ left: `${x(index)}%` }}>{tick(index)}</span>
            ) : null,
          )}
        </div>
      </div>
    </div>
  );
}
