import assert from "node:assert/strict";
import { test } from "node:test";
import { fromLocalInput, parseMoney, toLocalInput } from "../src/lib/format";
import {
  activeLot,
  ageOn,
  buildHolders,
  canSeeOrder,
  canTestPayments,
  safeNext,
  maskCpf,
  parseBirthDate,
  couponProblem,
  discountCents,
  isValidCpf,
  listAmountDue,
  lotStatus,
  searchableName,
  withFee,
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

test("data de nascimento recusa data inexistente, futura ou antiga demais", () => {
  assert.ok(parseBirthDate("2000-02-29", now));
  for (const bad of ["", "29/02/2000", "2001-02-29", "2026-12-02", "1899-12-31"]) {
    assert.equal(parseBirthDate(bad, now), null, bad);
  }
});

test("idade muda no dia do aniversário, no horário de Brasília", () => {
  const birth = new Date("2008-12-01T00:00:00Z");
  assert.equal(ageOn(birth, new Date("2026-12-01T02:00:00Z")), 17); // ainda 30/11 em Brasília
  assert.equal(ageOn(birth, now), 18);
});

test("CPF aparece mascarado", () => {
  assert.equal(maskCpf("52998224725"), "***.982.247-**");
});

const buyer = { name: "Pedro", cpf: "52998224725", birthDate: "1995-05-10" };
const form = (fields: Record<string, string>) => (key: string) => fields[key] ?? "";

test("quem compra um ingresso só informa os próprios dados", () => {
  assert.deepEqual(buildHolders([{ priceId: "a", quantity: 1 }], buyer, "", form({}), now), {
    holders: { a: [buyer] },
  });
});

test("acompanhante informa nome e nascimento, sem CPF, e o comprador escolhe o ingresso dele", () => {
  const slots = [{ priceId: "f", quantity: 1 }, { priceId: "m", quantity: 1 }];
  const fields = { p_f_0_name: " Ana ", p_f_0_birth: "1998-03-12" };
  assert.deepEqual(buildHolders(slots, buyer, "m_0", form(fields), now), {
    holders: { f: [{ name: "Ana", birthDate: "1998-03-12" }], m: [buyer] },
  });
});

test("falta de nome ou nascimento de acompanhante é recusada", () => {
  const slots = [{ priceId: "a", quantity: 2 }];
  assert.ok("error" in buildHolders(slots, buyer, "a_0", form({ p_a_1_birth: "1998-03-12" }), now));
  assert.ok("error" in buildHolders(slots, buyer, "a_0", form({ p_a_1_name: "Ana" }), now));
  assert.ok("error" in buildHolders(slots, buyer, "outro_0", form({}), now));
  assert.ok("error" in buildHolders(slots, { ...buyer, birthDate: "" }, "a_0", form({}), now));
});

test("depois do login só volta para um caminho do próprio site", () => {
  assert.equal(safeNext("/checkout/festa?q_a=2"), "/checkout/festa?q_a=2");
  for (const bad of [undefined, "", "https://outro.com", "//outro.com", "/\\outro.com", "/..//outro.com", "/\t/outro.com"]) {
    assert.equal(safeNext(bad), null, String(bad));
  }
});

test("pedido só aparece para o dono da conta ou o administrador", () => {
  assert.ok(canSeeOrder({ id: "1", role: "CUSTOMER" }, { userId: "1" }));
  assert.ok(canSeeOrder({ id: "9", role: "ADMIN" }, { userId: null }));
  assert.ok(!canSeeOrder({ id: "2", role: "CUSTOMER" }, { userId: "1" }));
  assert.ok(!canSeeOrder({ id: "2", role: "PROMOTER" }, { userId: null }));
});

test("ingresso reservado conta como ocupado", () => {
  const lots = [lot(1, { sold: 7, reserved: 3 }), lot(2)];
  assert.equal(activeLot(lots, "QUANTITY", now), lots[1]);
  assert.equal(lotStatus(lots[0], lots, "QUANTITY", now), "HELD");
});

test("taxa do pagamento é somada ao comprador sem faltar para o vendedor", () => {
  assert.deepEqual(withFee(5000, 159, 0), { amountCents: 5159, feeCents: 159 });
  assert.deepEqual(withFee(0, 159, 99), { amountCents: 0, feeCents: 0 });
  const { amountCents } = withFee(5000, 0, 99);
  assert.ok(amountCents - Math.round((amountCents * 99) / 10_000) >= 5000);
});

test("pagamento de teste em site publicado é só do administrador", () => {
  const online = "https://exemplo.test";
  assert.equal(canTestPayments("ADMIN", online), true);
  assert.equal(canTestPayments("CUSTOMER", online), false);
  assert.equal(canTestPayments(undefined, online), false);
  assert.equal(canTestPayments("CUSTOMER"), false);
  assert.equal(canTestPayments("CUSTOMER", "http://localhost:3000"), true);
  assert.equal(canTestPayments("CUSTOMER", "https://localhost.exemplo.test"), false);
});
