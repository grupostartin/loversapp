"use client";

import { useActionState, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { ModalContext } from "./Modal";
import type { FormState } from "@/lib/forms";

type Action = (state: FormState, data: FormData) => Promise<FormState>;

/**
 * Formulário ligado a uma server action. Envia por onSubmit para o React não
 * apagar o que foi digitado quando a ação devolve um erro.
 */
export function ActionForm({
  action,
  children,
  className,
  confirm,
  resetOnSuccess,
  keepOpen,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  confirm?: string;
  resetOnSuccess?: boolean;
  /** Dentro de um popup, não fecha ao dar certo: a mensagem de resultado fica à vista. */
  keepOpen?: boolean;
}) {
  const [initial] = useState<FormState>(() => ({}));
  const [state, dispatch] = useActionState(action, initial);
  const closeModal = useContext(ModalContext);
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLFormElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);

  // Em formulário longo, o erro pode estar fora da tela.
  useEffect(() => {
    alert.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [state]);

  useEffect(() => {
    if (resetOnSuccess && state.ok) ref.current?.reset();
  }, [state, resetOnSuccess]);

  // Dentro de um popup, ele fecha sozinho quando a ação termina sem erro.
  useEffect(() => {
    if (state !== initial && !state.error && !keepOpen) closeModal?.();
  }, [state, initial, closeModal, keepOpen]);

  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || (confirm && !window.confirm(confirm))) return;
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const data = new FormData(event.currentTarget, submitter);
        startTransition(() => dispatch(data));
      }}
    >
      <fieldset disabled={pending}>{children}</fieldset>
      {state.error && <p ref={alert} className="alert error" role="alert">{state.error}</p>}
      {state.ok && <p className="alert success" role="status">{state.ok}</p>}
    </form>
  );
}
