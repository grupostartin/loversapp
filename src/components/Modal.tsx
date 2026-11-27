"use client";

import { createContext, useCallback, useId, useRef, type ReactNode } from "react";

/** Formulários dentro do popup usam isto para fechá-lo depois de salvar. */
export const ModalContext = createContext<(() => void) | null>(null);

/** Botão que abre um popup (no celular, uma folha que sobe de baixo). */
export function Modal({
  label,
  title,
  children,
  className = "btn",
}: {
  label: ReactNode;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const close = useCallback(() => dialog.current?.close(), []);

  return (
    <>
      <button type="button" className={className} onClick={() => dialog.current?.showModal()}>
        {label}
      </button>
      <dialog
        ref={dialog}
        className="modal"
        aria-labelledby={heading}
        // Toque no fundo escuro fecha; toque dentro do popup não.
        onClick={(event) => event.target === dialog.current && close()}
      >
        <div className="modal-box">
          <header>
            <h2 id={heading}>{title}</h2>
            <button type="button" className="modal-close" onClick={close} aria-label="Fechar">×</button>
          </header>
          <ModalContext.Provider value={close}>{children}</ModalContext.Provider>
        </div>
      </dialog>
    </>
  );
}
