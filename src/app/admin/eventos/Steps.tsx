"use client";

import { useRef, useState, type ReactNode } from "react";

/**
 * Formulário em passos. Todos os campos continuam na página (só escondidos), então o envio leva tudo.
 * Só avança quando o passo atual está preenchido.
 */
export function Steps({ steps, submit }: { steps: { title: string; content: ReactNode }[]; submit: string }) {
  const [current, setCurrent] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const last = current === steps.length - 1;

  const go = (step: number) => {
    setCurrent(step);
    root.current?.scrollIntoView({ block: "start" });
  };
  const next = () => {
    const fields = root.current?.querySelectorAll<HTMLInputElement>(`[data-step="${current}"] :is(input, select, textarea)`);
    for (const field of fields ?? []) {
      if (field.checkValidity()) continue;
      field.closest("details")?.setAttribute("open", "");
      field.reportValidity();
      return;
    }
    go(current + 1);
  };

  return (
    <div
      className="wizard"
      ref={root}
      onKeyDown={(event) => {
        // Enter nos primeiros passos avança, em vez de criar o evento pela metade.
        if (event.key !== "Enter" || last || !(event.target instanceof HTMLInputElement)) return;
        event.preventDefault();
        next();
      }}
    >
      <ol className="steps">
        {steps.map((step, index) => (
          <li key={step.title} className={index < current ? "done" : ""}>
            <button type="button" disabled={index > current} aria-current={index === current ? "step" : undefined} onClick={() => go(index)}>
              <b>{index + 1}</b>
              {step.title}
            </button>
          </li>
        ))}
      </ol>
      {steps.map((step, index) => (
        <div key={step.title} data-step={index} hidden={index !== current}>
          {step.content}
        </div>
      ))}
      <div className="form-actions">
        {current > 0 && <button key="back" type="button" className="btn secondary" onClick={() => go(current - 1)}>Voltar</button>}
        {last ? (
          <button key="submit" className="btn">{submit}</button>
        ) : (
          <button key="next" type="button" className="btn" onClick={next}>Continuar</button>
        )}
      </div>
    </div>
  );
}
