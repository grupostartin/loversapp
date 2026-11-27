// Tipos compartilhados entre a portaria (celular) e a API.
import type { DiscountTypeName } from "./rules";

export interface DoorTicket {
  id: string;
  hash: string; // SHA-256 do conteúdo do QR; o código em si nunca é baixado
  name: string;
  detail: string;
  cancelled: boolean;
  checkedInAt: string | null;
}

export interface DoorGuest {
  id: string;
  name: string;
  promoter: string;
  checkedInAt: string | null;
}

export interface DoorManifest {
  generatedAt: string;
  rules: {
    listFreeUntil: string | null;
    doorPriceCents: number;
    listDiscountType: DiscountTypeName;
    listDiscountValue: number;
  };
  tickets: DoorTicket[];
  guests: DoorGuest[];
}
