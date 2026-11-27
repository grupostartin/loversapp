import { UserError } from "./orders";

export type FormState = { error?: string; ok?: string };

export const field = (data: FormData, name: string, max = 200) =>
  String(data.get(name) ?? "")
    .trim()
    .slice(0, max);

export function required(data: FormData, name: string, label: string, max = 200): string {
  const value = field(data, name, max);
  if (!value) throw new UserError(`Preencha o campo ${label}.`);
  return value;
}

export function integer(data: FormData, name: string, label: string, min = 0, max = 1_000_000): number {
  const value = Number(field(data, name));
  if (!Number.isInteger(value) || value < min || value > max) throw new UserError(`${label}: número inválido.`);
  return value;
}

/** Transforma erros esperados em mensagem no formulário. Outros erros (e redirects) seguem em frente. */
export async function handle(work: () => Promise<string | void>): Promise<FormState> {
  try {
    const ok = await work();
    return ok ? { ok } : {};
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    if ((error as { code?: string }).code === "P2002") return { error: "Já existe um cadastro com esses dados." };
    throw error;
  }
}
