"use client";

import { useState, type KeyboardEvent } from "react";
import { change, niceMax, type Series } from "@/lib/dashboard-math";
import { money } from "@/lib/format";
import { AreaChart } from "./AreaChart";
import { CountUp } from "./CountUp";
import { LiveIcon } from "./LiveIcon";

const PERIODS = [
  ["week", "7 dias"],
  ["month", "30 dias"],
  ["year", "12 meses"],
] as const;

type Period = (typeof PERIODS)[number][0];

const axis = (cents: number) => {
  const value = cents / 100;
  return value >= 1000 ? `${(value / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : value.toLocaleString("pt-BR");
};

export function RevenueChart({ series }: { series: Record<Period, Series> }) {
  const [period, setPeriod] = useState<Period>("year");
  const [hover, setHover] = useState<number | null>(null);
  const { bars, groups, total } = series[period];
  const selected = hover !== null && hover < groups.length ? hover : groups.length - 1;
  const group = groups[selected];
  const max = niceMax(Math.max(...bars.map((bar) => bar.cents)));

  // O balão fica centralizado sobre o grupo e logo acima da barra mais alta dele.
  const members = bars.flatMap((bar, index) => (bar.group === selected ? [index] : []));
  const center = ((members[0] + members[members.length - 1] + 1) / 2 / bars.length) * 100;
  const peak = (Math.max(...members.map((i) => bars[i].cents)) / max) * 100;
  const delta = group.previous === null ? null : change(group.cents, group.previous);
  const versus = period === "year" ? "mês anterior" : "dia anterior";

  // Eixo do gráfico de área: meses no ano, um dia a cada cinco no mês, todos na semana.
  const tick = (index: number) => {
    if (period === "year") return groups[index].title.slice(0, 3);
    return period === "week" || (groups.length - 1 - index) % 7 === 0 ? groups[index].title : "";
  };
  const balloon = (
    <>
      <div>
        <strong>{money(group.cents)}</strong>
        {delta !== null && (
          <em className={delta >= 0 ? "good" : "bad"}>{delta >= 0 ? "↗" : "↘"} {Math.abs(delta).toFixed(0)}%</em>
        )}
      </div>
      <span>{group.title}{delta !== null ? ` · vs. ${versus}` : ""}</span>
    </>
  );

  const keys = (event: KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = selected + (event.key === "ArrowLeft" ? -1 : 1);
    setHover(Math.max(0, Math.min(groups.length - 1, next)));
  };

  return (
    <section className="panel-card chart-card rise" style={{ "--i": 1 } as React.CSSProperties}>
      <header className="chart-head" data-icon-host>
        <div>
          <h2><LiveIcon name="chart" /> Vendas</h2>
          <p className="chart-total"><CountUp key={period} value={total} kind="money" /></p>
        </div>
        <div className="segmented" role="group" aria-label="Período do gráfico">
          {PERIODS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={period === key}
              onClick={() => {
                setPeriod(key);
                setHover(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div
        className="plot"
        tabIndex={0}
        role="img"
        aria-label={`Vendas pagas: ${money(total)} no período. ${group.title}: ${money(group.cents)}. Use as setas para percorrer.`}
        onKeyDown={keys}
        onPointerLeave={(event) => event.pointerType === "mouse" && setHover(null)}
      >
        <div className="plot-scale" aria-hidden="true">
          {[4, 3, 2, 1, 0].map((step) => (
            <div key={step} style={{ bottom: `${step * 25}%` }}><span>{axis((max / 4) * step)}</span></div>
          ))}
        </div>
        <div className={`plot-bars ${period}`} key={period} aria-hidden="true">
          {bars.map((bar, index) => (
            <div
              key={index}
              className={bar.group === selected ? "bar on" : "bar"}
              onPointerEnter={() => setHover(bar.group)}
              onPointerDown={() => setHover(bar.group)}
              style={{ "--i": index, "--n": bars.length } as React.CSSProperties}
            >
              <i style={{ height: `max(2px, ${(bar.cents / max) * 100}%)` }} />
              {bar.tick && <span>{bar.tick}</span>}
            </div>
          ))}
        </div>
        <div className="plot-overlay" aria-hidden="true">
          <div className="tooltip" style={{ "--at": center, bottom: `calc(${peak}% + 12px)` } as React.CSSProperties}>
            {balloon}
          </div>
        </div>
      </div>

      <AreaChart
        key={`area-${period}`}
        groups={groups}
        selected={selected}
        onSelect={setHover}
        tick={tick}
        axis={axis}
        label="Vendas pagas."
      >
        {balloon}
      </AreaChart>

      <details className="chart-table">
        <summary>Ver em tabela</summary>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Período</th><th className="num">Vendas pagas</th></tr></thead>
            <tbody>
              {groups.map((item) => (
                <tr key={item.title}><td>{item.title}</td><td className="num">{money(item.cents)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
