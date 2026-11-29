"use client";

import { useActionState, useTransition } from "react";
import { CopyLink } from "@/components/CopyButton";
import { createCustomerReset, type ResetState } from "./actions";

/** Não usa ActionForm porque ele fecha o popup ao dar certo, e o link precisa ficar na tela. */
export function CustomerReset({ minutes }: { minutes: number }) {
  const [state, dispatch] = useActionState<ResetState, FormData>(createCustomerReset, {});
  const [pending, startTransition] = useTransition();
  const result = state.result;

  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          startTransition(() => dispatch(data));
        }}
      >
        <div className="stack">
          <label>E-mail da conta<input name="email" type="email" required autoComplete="off" /></label>
          <button className="btn block" disabled={pending}>Gerar link</button>
        </div>
      </form>
      {state.error && <p className="alert error" role="alert">{state.error}</p>}
      {result && (
        <div className="stack" style={{ marginTop: 16 }}>
          <p><strong>{result.name}</strong><br /><span className="muted small-text">{result.email}</span></p>
          {result.buyer ? (
            <>
              <p className="alert warn">
                Confirme a identidade antes de enviar. Última compra: CPF {result.buyer.cpf}, WhatsApp {result.buyer.phoneLabel}.
                Envie o link para esse número, não para outro.
              </p>
              <a className="btn block" href={result.buyer.send} target="_blank" rel="noreferrer">
                Enviar para o WhatsApp da compra
              </a>
            </>
          ) : (
            <p className="alert warn">
              Esta conta não tem compras para conferir. Confirme que a pessoa é a dona do e-mail antes de enviar.
            </p>
          )}
          <CopyLink url={result.link} />
          <p className="muted small-text">O link vale por {minutes} minutos e funciona uma única vez.</p>
        </div>
      )}
    </>
  );
}
