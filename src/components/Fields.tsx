import type { InputHTMLAttributes, ReactNode } from "react";

/** Poucas opções lado a lado, no lugar de uma lista suspensa. */
export function Segmented({
  name,
  label,
  options,
  defaultValue,
}: {
  name: string;
  label: string;
  options: readonly (readonly [string, string])[];
  defaultValue: string;
}) {
  return (
    <div role="radiogroup" aria-label={label}>
      <span className="field-label">{label}</span>
      <div className="seg">
        {options.map(([value, text]) => (
          <label key={value}>
            <input type="radio" name={name} value={value} defaultChecked={value === defaultValue} />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** Campo com "R$" ou "%" dentro. */
export function Affix({ sign, ...input }: { sign: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <span className="affix">
      <i aria-hidden="true">{sign}</i>
      <input inputMode="decimal" {...input} />
    </span>
  );
}

/** O que quase ninguém precisa mexer fica recolhido. Não coloque campo obrigatório aqui. */
export function More({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="more" open={open}>
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}
