"use client";

import Link from "next/link";
import { useActionState, useTransition } from "react";
import { searchOrders, type SearchState } from "./actions";

export function SearchForm() {
  const [state, dispatch] = useActionState<SearchState, FormData>(searchOrders, {});
  const [pending, startTransition] = useTransition();
  return (
    <>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          startTransition(() => dispatch(data));
        }}
      >
        <label>CPF<input name="cpf" required inputMode="numeric" /></label>
        <label>E-mail usado na compra<input name="email" type="email" required /></label>
        <button className="btn block" disabled={pending}>Buscar ingressos</button>
      </form>
      {state.error && <p className="alert error">{state.error}</p>}
      {state.orders?.map((order) => (
        <Link key={order.code} href={`/pedido/${order.code}`} className="ticket-line">
          <span>
            <strong>{order.title}</strong>
            <br />
            <span className="muted small-text">{order.date}</span>
          </span>
          <span className="btn small">Abrir</span>
        </Link>
      ))}
    </>
  );
}
