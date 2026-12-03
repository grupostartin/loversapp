import assert from "node:assert/strict";
import { test } from "node:test";
import { cpfKey, findTickets, parseDoorQuery } from "../src/lib/door";
import { fromLocalInput, localPhone, parseMoney, toLocalInput, whatsappLink } from "../src/lib/format";
import {
  ageOn,
  buildHolders,
  canSeeOrder,
  canTestPayments,
  canWithdraw,
  eventSituation,
  justPaid,
  safeNext,
  maskCpf,
  parseBirthDate,
  couponProblem,
  discountCents,
  isValidCpf,
  linesOnSale,
  listAmountDue,
  lotStatus,
  searchableName,
  seatCategory,
  ticketTotals,
  withFee,
  type LineLike,
  type LotLike,
} from "../src/lib/rules";

const line = (extra: Partial<LineLike> = {}): LineLike => ({ category: "UNISSEX", quantity: 10, sold: 0, ...extra });
const lot = (position: number, extra: Partial<LotLike> & Partial<LineLike> = {}): LotLike => {
  const { sold, reserved, quantity, category, prices, ...rest } = extra;
  return {
    position,
    endsAt: null,
    manualOpen: false,
    closed: false,
    prices: prices ?? [line(JSON.parse(JSON.stringify({ sold, reserved, quantity, category })))],
    ...rest,
  };
};
/** Primeiro lote com algo à venda. */
const activeLot = (lots: LotLike[], mode: "QUANTITY" | "MANUAL" | "QUANTITY_OR_DATE", at: Date) => linesOnSale(lots, mode, at)[0]?.lot ?? null;
/** "1:MASCULINO" para cada ingresso à venda. */
const selling = (lots: LotLike[], mode: "QUANTITY" | "MANUAL" | "QUANTITY_OR_DATE", at: Date) =>
  linesOnSale(lots, mode, at).map((sale) => `${sale.lot.position}:${sale.line.name || sale.line.category}`);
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
  const first = lot(1, { startsAt: new Date("2026-11-28T12:00:00Z") });
  const second = lot(2);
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

test("situação do evento segue o fim das vendas escolhido ou 12 h depois do início", () => {
  const startsAt = new Date("2027-01-10T22:00:00-03:00");
  const at = (hours: number) => new Date(startsAt.getTime() + hours * 3600_000);
  const base = { status: "ACTIVE" as const, startsAt, salesEndAt: null };
  assert.equal(eventSituation(base, at(11)), "OPEN");
  assert.equal(eventSituation(base, at(12)), "FINISHED");
  assert.equal(eventSituation({ ...base, salesEndAt: at(-2) }, at(-3)), "OPEN");
  assert.equal(eventSituation({ ...base, salesEndAt: at(-2) }, at(-1)), "CLOSED");
  assert.equal(eventSituation({ ...base, salesEndAt: at(-2) }, at(13)), "FINISHED");
  assert.equal(eventSituation({ ...base, salesEndAt: at(30) }, at(20)), "OPEN");
  assert.equal(eventSituation({ ...base, status: "POSTPONED" }, at(100)), "POSTPONED");
  assert.equal(eventSituation({ ...base, status: "CANCELLED" }, at(-100)), "CANCELLED");
});

test("desistência vale por 7 dias e até 48 h antes do evento", () => {
  const paid = new Date("2027-01-01T12:00:00Z");
  const after = (days: number) => new Date(paid.getTime() + days * 86_400_000);
  assert.equal(canWithdraw(paid, after(30), after(7)), true);
  assert.equal(canWithdraw(paid, after(30), after(8)), false);
  assert.equal(canWithdraw(paid, after(5), after(3)), true);
  assert.equal(canWithdraw(paid, after(5), after(3.5)), false);
});

test("cada ingresso vira de lote sozinho", () => {
  const both = (f: number) => [line({ category: "MASCULINO" }), line({ category: "FEMININO", sold: f })];
  const lots = [lot(1, { prices: both(10) }), lot(2, { prices: both(0) })];
  assert.deepEqual(selling(lots, "QUANTITY", now), ["1:MASCULINO", "2:FEMININO"]);
  assert.equal(lotStatus(lots[0], lots, "QUANTITY", now), "ACTIVE");
  assert.equal(lotStatus(lots[1], lots, "QUANTITY", now), "ACTIVE");
});

test("ingresso que o lote anterior não tem espera ele acabar", () => {
  const first = lot(1, { prices: [line({ category: "MASCULINO" })] });
  const next = lot(2, { prices: [line({ category: "MASCULINO" }), line({ category: "MEIA" })] });
  assert.deepEqual(selling([first, next], "QUANTITY", now), ["1:MASCULINO"]);
  first.prices[0].sold = 10;
  assert.deepEqual(selling([first, next], "QUANTITY", now), ["2:MASCULINO", "2:MEIA"]);
});

test("promoção tem estoque próprio e vira pelo nome", () => {
  const duo = (sold: number) => line({ name: "Lote Duplo", people: 2, quantity: 5, sold });
  const lots = [lot(1, { prices: [line(), duo(5)] }), lot(2, { prices: [line(), duo(0)] })];
  assert.deepEqual(selling(lots, "QUANTITY", now), ["1:UNISSEX", "2:Lote Duplo"]);
});

test("totais contam pessoas, e o casal é um de cada", () => {
  const lots = [lot(1, { prices: [line({ sold: 3 }), line({ name: "Casal", people: 2, couple: true, quantity: 5, sold: 2, reserved: 1 })] })];
  assert.deepEqual(ticketTotals(lots), { capacity: 20, sold: 7, reserved: 2 });
  assert.deepEqual([0, 1].map((n) => seatCategory({ category: "UNISSEX", couple: true }, n)), ["MASCULINO", "FEMININO"]);
  assert.equal(seatCategory({ category: "FEMININO" }, 1), "FEMININO");
});

test("a festa da compra só aparece logo depois do pagamento", () => {
  const paidAt = new Date("2026-12-03T12:00:00Z");
  assert.equal(justPaid("PAID", paidAt, new Date("2026-12-03T12:14:00Z")), true);
  assert.equal(justPaid("PAID", paidAt, new Date("2026-12-03T12:16:00Z")), false);
  assert.equal(justPaid("PENDING", paidAt, paidAt), false);
  assert.equal(justPaid("PAID", null, paidAt), false);
});

test("portaria: a busca distingue CPF completo de nome", () => {
  assert.deepEqual(parseDoorQuery("529.982.247-25"), { cpf: "52998224725" });
  assert.ok("hint" in parseDoorQuery("529982"));
  assert.ok("hint" in parseDoorQuery("an"));
  assert.deepEqual(parseDoorQuery("  João  da Silva "), { words: ["joao", "da", "silva"] });
  assert.equal(cpfKey("ev", "529.982.247-25"), "cpf:ev:52998224725");
});

test("portaria: pelo CPF vem a compra toda; pelo nome, o titular primeiro", () => {
  const ticket = (name: string, buyer: string, own: boolean, cpfHash = "a") => ({ name, buyer, own, cpfHash });
  const tickets = [
    ticket("Bruno Lima", "Ana Souza", false),
    ticket("Ana Souza", "Ana Souza", true),
    ticket("Ana Paula Reis", "Ana Paula Reis", true, "b"),
  ];
  const names = (found: typeof tickets) => found.map((t) => t.name);
  assert.deepEqual(names(findTickets(tickets, { cpfHash: "a" })), ["Ana Souza", "Bruno Lima"]);
  assert.deepEqual(names(findTickets(tickets, { words: ["ana", "souza"] })), ["Ana Souza", "Bruno Lima"]);
  assert.deepEqual(names(findTickets(tickets, { words: ["bruno"] })), ["Bruno Lima"]);
  assert.deepEqual(findTickets(tickets, { words: ["carlos"] }), []);
});

test("WhatsApp: o 55 entra uma vez só, mesmo quando o comprador já digitou", () => {
  assert.equal(localPhone("5531999998888"), "31999998888");
  assert.equal(localPhone("031999998888"), "31999998888");
  assert.equal(localPhone("55999998888"), "55999998888"); // DDD 55 não é o código do país
  for (const typed of ["31999998888", "5531999998888", "+55 (31) 99999-8888"]) {
    assert.equal(whatsappLink(typed.replace(/\D/g, "")), "https://wa.me/5531999998888");
  }
});
