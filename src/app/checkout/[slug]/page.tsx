import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { CATEGORY_LABEL, money } from "@/lib/format";
import { resolveSelection, UserError } from "@/lib/orders";
import { createOrder } from "./actions";

export default async function Checkout({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { slug } = await params;
  const event = await db.event.findUnique({ where: { slug } });
  if (!event) notFound();
  const user = await currentUser();
  const selection = Object.entries(await searchParams)
    .filter(([key]) => key.startsWith("q_"))
    .map(([key, value]) => ({ priceId: key.slice(2), quantity: Number(value) }));

  let items: Awaited<ReturnType<typeof resolveSelection>>;
  try {
    items = await resolveSelection(event.id, selection);
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    return (
      <div className="card medium">
        <p className="alert error">{error.message}</p>
        <p style={{ marginTop: 16 }}>
          <Link className="btn" href={`/evento/${slug}`}>Voltar ao evento</Link>
        </p>
      </div>
    );
  }
  const total = items.reduce((sum, i) => sum + i.quantity * i.unitPriceCents, 0);
  const customer = user?.role === "CUSTOMER" ? user : null;

  return (
    <div className="container medium">
      <section className="card">
        <h1>{event.title}</h1>
        {items.map((item) => (
          <div className="total-line" key={`${item.lotId}-${item.category}`}>
            <span>
              {item.quantity}x {item.label} ({CATEGORY_LABEL[item.category]})
            </span>
            <span>{money(item.quantity * item.unitPriceCents)}</span>
          </div>
        ))}
        <div className="total-line big">
          <span>Total</span>
          <span>{money(total)}</span>
        </div>
      </section>
      <section className="card">
        <h2>Seus dados</h2>
        {!customer && (
          <p className="muted small-text">
            Não precisa criar conta. Se preferir, <Link href="/entrar"><u>entre</u></Link> ou{" "}
            <Link href="/cadastro"><u>cadastre-se</u></Link> antes de comprar.
          </p>
        )}
        <ActionForm action={createOrder.bind(null, event.id)}>
          <div className="form-grid">
            <label className="full">Nome completo<input name="name" required defaultValue={customer?.name} autoComplete="name" /></label>
            <label>CPF<input name="cpf" required inputMode="numeric" /></label>
            <label>WhatsApp com DDD<input name="phone" required type="tel" autoComplete="tel" /></label>
            <label className="full">E-mail<input name="email" required type="email" defaultValue={customer?.email} autoComplete="email" /></label>
          </div>
          {selection
            .filter((s) => s.quantity > 0)
            .map((s) => (
              <input key={s.priceId} type="hidden" name={`q_${s.priceId}`} value={s.quantity} />
            ))}
          <p className="muted small-text" style={{ marginTop: 14 }}>O cupom de desconto é aplicado no próximo passo.</p>
          <button className="btn block">Continuar para o pagamento</button>
        </ActionForm>
      </section>
    </div>
  );
}
