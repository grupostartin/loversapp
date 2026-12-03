// Rascunho do lote no formulário. Fica fora do LotEditor porque o servidor também usa.

export interface LineDraft {
  key: number;
  id: string; // vazio = ainda não salvo
  promo: boolean;
  category: string; // na promoção, o público (inclui CASAL)
  name: string;
  people: string;
  price: string;
  quantity: string;
  taken: number; // vendidos + reservados
}

export interface LotDraft {
  name: string;
  startsAt: string;
  endsAt: string;
  lines: LineDraft[];
}

export const blankLine = (key: number, category: string): LineDraft => ({
  key, id: "", promo: false, category, name: "", people: "2", price: "", quantity: "", taken: 0,
});

export const emptyLot = (name = "1º lote"): LotDraft => ({ name, startsAt: "", endsAt: "", lines: [blankLine(0, "UNISSEX")] });
