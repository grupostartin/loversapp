import { headers } from "next/headers";

/** Endereço público do site, usado nos links dos promotores. */
export async function appUrl(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  return `http://${(await headers()).get("host") ?? "localhost:3000"}`;
}
