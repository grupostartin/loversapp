"use client";

import type { InputHTMLAttributes } from "react";
import { formatCpf, formatPhone } from "@/lib/format";

const MASKS = { cpf: { format: formatCpf, inputMode: "numeric" }, phone: { format: formatPhone, inputMode: "tel" } } as const;

/** CPF e WhatsApp com a pontuação colocada enquanto se digita. O servidor lê só os números. */
export function MaskedInput({
  mask,
  defaultValue = "",
  ...input
}: { mask: keyof typeof MASKS; defaultValue?: string } & Omit<InputHTMLAttributes<HTMLInputElement>, "defaultValue">) {
  const { format, inputMode } = MASKS[mask];
  return (
    <input
      {...input}
      type={mask === "phone" ? "tel" : "text"}
      inputMode={inputMode}
      defaultValue={format(defaultValue)}
      onInput={(event) => {
        const field = event.currentTarget;
        // Só reescreve quando se digita no fim: no meio do texto o cursor pularia.
        if (field.selectionStart === field.value.length) field.value = format(field.value);
      }}
    />
  );
}
