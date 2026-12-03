// Roda uma vez quando o servidor sobe. O site usa uma única instância (ver README).
const TICK = 10_000; // reservas vencidas e o Pix delas
const FULL_EVERY = 6; // a cada 6 voltas (1 minuto), confere também pagamentos e devoluções

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { expireReservations, reconcile } = await import("./lib/payments");
  const state = globalThis as unknown as { laReconcile?: NodeJS.Timeout };
  if (state.laReconcile) return;

  let running = false;
  let ticks = 0;
  state.laReconcile = setInterval(async () => {
    ticks++;
    if (running) return;
    running = true;
    try {
      if (ticks >= FULL_EVERY) {
        ticks = 0;
        await reconcile();
      } else {
        await expireReservations();
      }
    } catch (error) {
      console.error("Falha na conferência de pagamentos", error);
    } finally {
      running = false;
    }
  }, TICK);
  state.laReconcile.unref();
}
