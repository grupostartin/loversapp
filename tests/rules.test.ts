import assert from "node:assert/strict";
import { test } from "node:test";
import { fromLocalInput, parseMoney, toLocalInput } from "../src/lib/format";
import {
  activeLot,
  couponProblem,
  discountCents,
  isValidCpf,
  listAmountDue,
  lotStatus,
  searchableName,
  type LotLike,
} from "../src/lib/rules";

const lot = (position: number, extra: Partial<LotLike> = {}): LotLike => ({
  position,
  quantity: 10,
  sold: 0,
  endsAt: null,
  manualOpen: false,
  closed: false,
  ...extra,
});
const now = new Date("2026-12-01T12:00:00Z");
const past = new Date("2026-11-30T12:00:00Z");

test("lote vira quando esgota", () => {
  const lots = [lot(1, { sold: 10 }), lot(2)];
  assert.equal(activeLot(lots, "QUANTITY", now), lots[1]);
});

test("modo quantidade ou data vira pela data; modo quantidade ignora a data", () => {
  const lots = [lot(1, { endsAt: past }), lot(2)];
  assert.equal(activeLot(lots, "QUANTITY_OR_DATE", now), lots[1]);
  assert.equal(activeLot(lots, "QUANTITY", now), lots[0]);
  assert.equal(lotStatus(lots[0], lots, "QUANTITY_OR_DATE", now), "EXPIRED");
});

test("modo manual só vende lote aberto pelo admin", () => {
  const lots = [lot(1), lot(2)];
  assert.equal(activeLot(lots, "MANUAL", now), null);
  lots[1].manualOpen = true;
  assert.equal(activeLot(lots, "MANUAL", now), lots[1]);
});

test("lote encerrado manualmente é pulado em qualquer modo", () => {
  const lots = [lot(1, { closed: true }), lot(2)];
  assert.equal(activeLot(lots, "QUANTITY", now), lots[1]);
});

test("desconto nunca passa do valor", () => {
  assert.equal(discountCents(5000, "PERCENT", 10), 500);
  assert.equal(discountCents(5000, "PERCENT", 150), 5000);
  assert.equal(discountCents(5000, "FIXED", 9000), 5000);
});

test("cupom: evento, validade e limite de uso", () => {
  const base = { active: true, eventId: null, maxUses: null, uses: 0, validUntil: null };
  assert.equal(couponProblem(base, "a", now), null);
  assert.ok(couponProblem(null, "a", now));
  assert.ok(couponProblem({ ...base, eventId: "b" }, "a", now));
  assert.ok(couponProblem({ ...base, validUntil: past }, "a", now));
  assert.ok(couponProblem({ ...base, maxUses: 1, uses: 1 }, "a", now));
});

test("lista: grátis até o limite, depois portaria com desconto", () => {
  const rules = { listFreeUntil: now, doorPriceCents: 6000, listDiscountType: "FIXED" as const, listDiscountValue: 2000 };
  assert.equal(listAmountDue(rules, past), 0);
  assert.equal(listAmountDue(rules, now), 0);
  assert.equal(listAmountDue(rules, new Date(now.getTime() + 1000)), 4000);
  assert.equal(listAmountDue({ ...rules, listFreeUntil: null }, now), 0);
});

test("CPF e nomes", () => {
  assert.equal(isValidCpf("529.982.247-25"), true);
  assert.equal(isValidCpf("529.982.247-26"), false);
  assert.equal(isValidCpf("111.111.111-11"), false);
  assert.equal(searchableName("  João   da Conceição "), "joao da conceicao");
});

test("dinheiro e horário de Brasília", () => {
  assert.equal(parseMoney("R$ 1.234,56"), 123456);
  assert.equal(parseMoney("50"), 5000);
  assert.equal(parseMoney("1.000"), 100000);
  assert.equal(parseMoney("-3"), null);
  assert.equal(parseMoney("abc"), null);
  const date = fromLocalInput("2026-12-31T23:00")!;
  assert.equal(date.toISOString(), "2027-01-01T02:00:00.000Z");
  assert.equal(toLocalInput(date), "2026-12-31T23:00");
});

test("lote com início futuro fica programado e nenhum lote posterior passa na frente", () => {
  const now = new Date("2026-11-27T12:00:00Z");
  const base = { quantity: 10, sold: 0, endsAt: null, manualOpen: false, closed: false };
  const first = { ...base, position: 1, startsAt: new Date("2026-11-28T12:00:00Z") };
  const second = { ...base, position: 2, startsAt: null };
  assert.equal(activeLot([first, second], "QUANTITY_OR_DATE", now), null);
  assert.equal(lotStatus(first, [first, second], "QUANTITY_OR_DATE", now), "SCHEDULED");
  assert.equal(activeLot([first, second], "QUANTITY_OR_DATE", new Date("2026-11-29T00:00:00Z")), first);
});
