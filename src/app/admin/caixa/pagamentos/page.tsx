import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Affix } from "@/components/Fields";
import { Modal } from "@/components/Modal";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { asaasWebhookReady } from "@/lib/asaas";
import { centsToInput, dateTime, money, whatsappLink } from "@/lib/format";
import { liveMode } from "@/lib/orders";
import { providerFor, providerNamed } from "@/lib/payment-providers";
import { feeSettings, METHOD_LABEL } from "@/lib/payments";
import { withFee } from "@/lib/rules";
import { markRefunded, retryRefund, saveFees } from "./actions";

export const metadata = { title: "Pagamentos" };

const include = { order: { include: { event: { select: { title: true } } } } } as const;

export default async function Payments() {
  await requireRole("ADMIN");
  const [fees, pending, done] = await Promise.all([
    feeSettings(),
    db.payment.findMany({ where: { status: "REFUND_PENDING" }, include, orderBy: { paidAt: "asc" } }),
    db.payment.findMany({ where: { status: "REFUNDED" }, include, orderBy: { refundedAt: "desc" }, take: 20 }),
  ]);
  const pix = providerFor("PIX");
  const example = withFee(5000, fees.pixFeeCents, fees.pixFeeBps);
  const percent = fees.pixFeeBps > 0 ? ` + ${centsToInput(fees.pixFeeBps)}%` : "";

  return (
    <>
      <div className="toolbar">
        <h1>Pagamentos</h1>
        <Link className="btn secondary small" href="/admin/caixa">Voltar ao caixa</Link>
      </div>
      {!pix && (
        <p className="alert warn">
          O pagamento online está desligado no site.
          {liveMode() && " O modo de vendas está ligado, mas ASAAS_API_KEY não é uma chave de produção do Asaas."}
        </p>
      )}
      {pix && !pix.isTest && <p className="alert success">Pix no ar pelo Asaas: as cobranças são com dinheiro de verdade.</p>}
      {pix && !pix.isTest && !asaasWebhookReady() && (
        <p className="alert warn">Falta o aviso do Asaas (ASAAS_WEBHOOK_TOKEN): a confirmação do Pix pode levar cerca de 1 minuto.</p>
      )}
      {pix?.isTest && <p className="alert warn">Modo de teste: nenhum dinheiro é cobrado. Pix: {pix.name === "asaas-pix" ? "ambiente de testes do Asaas" : "simulado dentro do site"}. No site publicado, só o administrador vê o pagamento de teste.</p>}

      <section className="card">
        <h2>Taxa paga pelo comprador</h2>
        <dl className="summary">
          <div>
            <dt>Pix</dt>
            <dd>{money(fees.pixFeeCents)}{percent} por compra</dd>
          </div>
          <div>
            <dt>Num pedido de {money(5000)}</dt>
            <dd>o comprador paga {money(example.amountCents)} no Pix</dd>
          </div>
          <div className="full">
            <dt>Cartão</dt>
            <dd>
              {providerFor("CARD")
                ? "A taxa é somada na própria página do cartão. O site não soma nada, para não cobrar duas vezes."
                : "Ainda não está disponível no site."}
            </dd>
          </div>
        </dl>
        <Modal label="Alterar taxa do Pix" title="Taxa do Pix">
          <ActionForm action={saveFees}>
            <div className="form-grid pair">
              <label>Valor fixo<Affix sign="R$" name="fixed" defaultValue={centsToInput(fees.pixFeeCents)} /></label>
              <label>Percentual<Affix sign="%" name="percent" defaultValue={centsToInput(fees.pixFeeBps)} /></label>
            </div>
            <span className="field-hint">Use a tarifa que o provedor do Pix cobra de você.</span>
            <div className="form-actions"><button className="btn">Salvar taxa</button></div>
          </ActionForm>
        </Modal>
      </section>

      <h2 className="list-title">Estornos pendentes {pending.length > 0 && `(${pending.length})`}</h2>
      {pending.length === 0 ? (
        <p className="card muted">Nenhum dinheiro para devolver.</p>
      ) : (
        <ul className="buyers">
          {pending.map((payment) => {
            const value = money(payment.paidCents ?? payment.baseCents + payment.feeCents);
            const byApi = Boolean(providerNamed(payment.provider)?.refund);
            const processing = byApi && payment.refundStarted !== null;
            return (
              <li key={payment.id}>
                <div className="buyer-top">
                  <span className="avatar" aria-hidden="true">{payment.order.buyerName.charAt(0).toUpperCase()}</span>
                  <div>
                    <strong>{payment.order.buyerName}</strong>
                    <small>{payment.paidAt && `Pago em ${dateTime(payment.paidAt)}`}</small>
                  </div>
                  <span className="status PENDING">{METHOD_LABEL[payment.method]}{payment.isTest ? " (teste)" : ""}</span>
                </div>
                <dl className="buyer-contact">
                  <div><dt>E-mail</dt><dd><a href={`mailto:${payment.order.buyerEmail}`}>{payment.order.buyerEmail}</a></dd></div>
                  <div>
                    <dt>WhatsApp</dt>
                    <dd><a className="btn secondary small" href={whatsappLink(payment.order.buyerPhone)} target="_blank" rel="noreferrer">Abrir conversa</a></dd>
                  </div>
                </dl>
                <p className="buyer-items">{payment.order.event.title} · {payment.refundReason}</p>
                {payment.refundError && <p className="alert error">{payment.refundError}</p>}
                <p className="buyer-items">
                  {processing
                    ? "Devolução pedida, ainda não concluída. Se o provedor pedir autorização, aprove no painel dele. A lista atualiza sozinha."
                    : byApi
                      ? "O site tenta devolver pelo provedor."
                      : "Devolva no aplicativo do provedor e depois marque aqui."}
                </p>
                <div className="buyer-bottom">
                  <b>{value}</b>
                  <div className="row">
                    <Link className="btn secondary small" href={`/pedido/${payment.order.code}`}>Ver pedido</Link>
                    {payment.receiptUrl && <a className="btn secondary small" href={payment.receiptUrl} target="_blank" rel="noreferrer">Comprovante</a>}
                    {byApi && (
                      <ActionForm action={retryRefund}>
                        <button className="btn small" name="paymentId" value={payment.id}>Devolver agora</button>
                      </ActionForm>
                    )}
                    <ActionForm action={markRefunded} confirm={`Você já devolveu ${value} para ${payment.order.buyerName}? Esta marcação não pode ser desfeita.`}>
                      <button className="btn secondary small" name="paymentId" value={payment.id}>Já devolvi</button>
                    </ActionForm>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {done.length > 0 && (
        <details className="card fold">
          <summary>Estornos concluídos</summary>
          <ul className="result-list">
            {done.map((payment) => (
              <li key={payment.id}>
                <strong>{payment.order.buyerName}</strong>
                <b>{money(payment.paidCents ?? payment.baseCents + payment.feeCents)}</b>
                <small>{payment.order.event.title} · {METHOD_LABEL[payment.method]} · {dateTime(payment.refundedAt!)}</small>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
