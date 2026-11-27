// Contas puras do dashboard (sem banco), cobertas por tests/dashboard.test.ts.
// Dias e meses seguem o horário de Brasília (UTC-3, sem horário de verão).

const DAY = 86_400_000;
const OFFSET = 3 * 3600_000;
const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export interface Sale {
  at: Date;
  cents: number;
}

export interface Bar {
  /** Texto do balão: "18/11" ou "1 a 7 de Nov". */
  label: string;
  /** Rótulo do eixo (só em algumas barras). */
  tick: string;
  /** Barras com o mesmo grupo são destacadas juntas. */
  group: number;
  cents: number;
}

export interface Group {
  title: string;
  cents: number;
  /** Total do período anterior, para a variação. */
  previous: number | null;
}

export interface Series {
  bars: Bar[];
  groups: Group[];
  total: number;
}

/** Relógio de Brasília expresso nos campos UTC de um Date. */
const local = (date: Date) => new Date(date.getTime() - OFFSET);
const dayNumber = (date: Date) => Math.floor(local(date).getTime() / DAY);

/** Variação em porcentagem, ou null quando não há base de comparação. */
export function change(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

/** Uma barra por dia, terminando hoje. */
export function dailySeries(sales: Sale[], days: number, now = new Date()): Series {
  const today = dayNumber(now);
  const totals = new Map<number, number>();
  for (const sale of sales) {
    const day = dayNumber(sale.at);
    totals.set(day, (totals.get(day) ?? 0) + sale.cents);
  }
  const bars: Bar[] = [];
  const groups: Group[] = [];
  const every = days > 10 ? 5 : 1;
  for (let i = 0; i < days; i++) {
    const day = today - (days - 1 - i);
    const date = new Date(day * DAY);
    const label = `${String(date.getUTCDate()).padStart(2, "0")}/${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    const cents = totals.get(day) ?? 0;
    bars.push({ label, tick: (days - 1 - i) % every === 0 ? label : "", group: i, cents });
    groups.push({ title: label, cents, previous: totals.get(day - 1) ?? 0 });
  }
  return { bars, groups, total: bars.reduce((sum, bar) => sum + bar.cents, 0) };
}

/** Últimos 12 meses; cada mês vira barras de 7 dias, então o total do mês é exato. */
export function yearSeries(sales: Sale[], now = new Date()): Series {
  const current = local(now);
  const index = (date: Date) => date.getUTCFullYear() * 12 + date.getUTCMonth();
  const first = index(current) - 11;
  const monthTotals = new Map<number, number>();
  const slices = new Map<string, number>();
  for (const sale of sales) {
    const date = local(sale.at);
    const month = index(date);
    monthTotals.set(month, (monthTotals.get(month) ?? 0) + sale.cents);
    const key = `${month}:${Math.floor((date.getUTCDate() - 1) / 7)}`;
    slices.set(key, (slices.get(key) ?? 0) + sale.cents);
  }
  const bars: Bar[] = [];
  const groups: Group[] = [];
  for (let group = 0; group < 12; group++) {
    const month = first + group;
    const year = Math.floor(month / 12);
    const name = MONTHS[month % 12];
    const length = new Date(Date.UTC(year, (month % 12) + 1, 0)).getUTCDate();
    const count = Math.ceil(length / 7);
    for (let slice = 0; slice < count; slice++) {
      const start = slice * 7 + 1;
      bars.push({
        label: `${start} a ${Math.min(length, start + 6)} de ${name}`,
        tick: slice === 2 ? name : "",
        group,
        cents: slices.get(`${month}:${slice}`) ?? 0,
      });
    }
    groups.push({ title: `${name} ${year}`, cents: monthTotals.get(month) ?? 0, previous: monthTotals.get(month - 1) ?? 0 });
  }
  return { bars, groups, total: groups.reduce((sum, g) => sum + g.cents, 0) };
}

/** Teto "redondo" do eixo, dividido em quatro partes iguais. */
export function niceMax(value: number): number {
  if (value <= 0) return 400;
  const quarter = value / 4;
  const power = 10 ** Math.floor(Math.log10(quarter));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= quarter)! * power;
  return step * 4;
}
