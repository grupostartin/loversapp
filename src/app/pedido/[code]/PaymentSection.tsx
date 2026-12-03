import QRCode from "qrcode";
import { ActionForm } from "@/components/ActionForm";
import { CopyLink } from "@/components/CopyButton";
import type { Payment } from "@/generated/prisma/client";
import { clock, money } from "@/lib/format";
import { providerNamed } from "@/lib/payment-providers";
import { paymentOptions } from "@/lib/payments";
import { checkAction, payAction, simulateAction } from "./actions";

/** Escolha da forma de pagamento e a cobrança aberta. Só aparece com a reserva ativa. */
export async function PaymentSection({
  code,
  totalCents,
  payments,
  allowed,
  held,
}: {
  code: string;
  totalCents: number;
  payments: Payment[];
  allowed: boolean;
  held: string; // o que volta para a venda se não houver pagamento
}) {
  if (totalCents === 0) {
    return (
      <section className="card">
        <h2>Pagamento</h2>
        <ActionForm action={payAction.bind(null, code)}>
          <button className="btn block" name="method" value="FREE">Emitir ingressos</button>
        </ActionForm>
      </section>
    );
  }

  const options = allowed ? await paymentOptions(totalCents) : [];
  const current = allowed ? payments.find((payment) => payment.status === "PENDING" && payment.externalId) : undefined;

  return (
    <section className="card">
      <h2>Pagamento</h2>
      {options.length === 0 ? (
        <p className="alert warn">O pagamento online estará disponível em breve.</p>
      ) : (
        <ActionForm action={payAction.bind(null, code)}>
          <div className="pay-options">
            {options.map((option) => (
              <button
                key={option.method}
                className={`pay-option ${current?.method === option.method ? "active" : ""}`}
                name="method"
                value={option.method}
              >
                <span>{option.method === "PIX" ? "Pix" : "Cartão de crédito"}</span>
                <strong>{money(option.amountCents)}</strong>
                <small>
                  {option.method === "CARD" && option.provider.addsOwnFee
                    ? "+ taxa e parcelas, mostradas na página do cartão"
                    : option.feeCents > 0
                      ? `inclui ${money(option.feeCents)} de taxa`
                      : "sem taxa"}
                </small>
              </button>
            ))}
          </div>
        </ActionForm>
      )}
      {current && <OpenCharge code={code} payment={current} held={held} />}
    </section>
  );
}

async function OpenCharge({ code, payment, held }: { code: string; payment: Payment; held: string }) {
  const amount = payment.baseCents + payment.feeCents;
  const qr = payment.pixPayload ? await QRCode.toDataURL(payment.pixPayload, { width: 520, margin: 1 }) : null;
  return (
    <div className="pay-charge">
      {qr && payment.pixPayload && (
        <>
          <p>Abra o app do seu banco e pague {money(amount)} com o QR Code ou o código abaixo.</p>
          <img src={qr} alt="QR Code do Pix" />
          <CopyLink url={payment.pixPayload} label="Pix copia e cola" />
          <p className="alert warn">
            Este Pix vale só até as {clock(payment.expiresAt)}. Sem pagamento até lá, o código fica inválido e {held}{" "}
            voltam para a venda.
          </p>
        </>
      )}
      {payment.method === "CARD" && payment.checkoutUrl && (
        <a className="btn block" href={payment.checkoutUrl} rel="noreferrer">Abrir a página do cartão</a>
      )}
      <p className="muted small-text">Depois de pagar, a confirmação aparece aqui.</p>
      <ActionForm action={checkAction.bind(null, code)}>
        <button className="btn secondary block">Já paguei, conferir agora</button>
      </ActionForm>
      {payment.isTest && providerNamed(payment.provider)?.simulate && (
        <ActionForm action={simulateAction.bind(null, code)} className="pay-test">
          <p className="alert warn">Modo de teste: nenhum dinheiro é cobrado.</p>
          <button className="btn block" name="paymentId" value={payment.id}>Simular pagamento aprovado</button>
        </ActionForm>
      )}
    </div>
  );
}
