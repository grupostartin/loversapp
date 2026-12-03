// Roda uma vez quando o servidor sobe. O site usa uma única instância (ver README).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reconcile } = await import("./lib/payments");
  const state = globalThis as unknown as { laReconcile?: NodeJS.Timeout };
  if (state.laReconcile) return;

  let running = false;
  state.laReconcile = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await reconcile();
    } catch (error) {
      console.error("Falha na conferência de pagamentos", error);
    } finally {
      running = false;
    }
  }, 60_000);
  state.laReconcile.unref();
}
