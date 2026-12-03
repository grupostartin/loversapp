"use client";

import type { DoorProduct } from "@/lib/door";
import { dateTime } from "@/lib/format";

/** Produtos de uma pessoa na portaria, com o botão de entrega. */
export function Products({
  items,
  notes = {},
  onDeliver,
}: {
  items: DoorProduct[];
  notes?: Record<string, string>;
  onDeliver: (item: DoorProduct) => void;
}) {
  if (items.length === 0) return null;
  return (
    <ul className="door-products">
      {items.map((item) => (
        <li key={item.id}>
          <span>
            <strong>{item.quantity}x {item.name}</strong>
            <small>{notes[item.id] ?? (item.deliveredAt ? `Entregue em ${dateTime(item.deliveredAt)}` : "A entregar")}</small>
          </span>
          {!item.deliveredAt && (
            <button type="button" className="btn small" onClick={() => onDeliver(item)}>Entregar</button>
          )}
        </li>
      ))}
    </ul>
  );
}
