import assert from "node:assert/strict";
import { test } from "node:test";
import { change, dailySeries, niceMax, yearSeries } from "../src/lib/dashboard-math";

const now = new Date("2026-11-27T15:00:00Z");
const sale = (iso: string, cents: number) => ({ at: new Date(iso), cents });

test("variação sem base de comparação não inventa porcentagem", () => {
  assert.equal(change(10, 0), null);
  assert.equal(change(150, 100), 50);
  assert.equal(change(50, 100), -50);
});

test("venda de madrugada em UTC conta no dia anterior em Brasília", () => {
  const series = dailySeries([sale("2026-11-27T02:00:00Z", 500)], 7, now);
  assert.equal(series.bars.at(-1)?.cents, 0);
  assert.equal(series.bars.at(-2)?.cents, 500);
  assert.equal(series.bars.at(-1)?.label, "27/11");
});

test("o total do mês é a soma das barras daquele mês", () => {
  const series = yearSeries(
    [sale("2026-11-01T12:00:00Z", 100), sale("2026-11-27T12:00:00Z", 200), sale("2026-10-31T12:00:00Z", 50)],
    now,
  );
  const november = series.groups.at(-1)!;
  assert.equal(november.title, "Nov 2026");
  assert.equal(november.cents, 300);
  assert.equal(november.previous, 50);
  assert.equal(series.bars.filter((b) => b.group === 11).reduce((s, b) => s + b.cents, 0), 300);
  assert.equal(series.groups.length, 12);
  assert.equal(series.total, 350);
});

test("vendas com mais de 12 meses ficam fora do ano", () => {
  assert.equal(yearSeries([sale("2025-11-30T12:00:00Z", 999)], now).total, 0);
});

test("o teto do eixo é redondo e nunca menor que o maior valor", () => {
  for (const value of [1, 7, 999, 12_345, 8_000_000]) {
    assert.ok(niceMax(value) >= value);
  }
});
