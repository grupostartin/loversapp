import { LegalPage } from "@/components/legal/LegalPage";
import { REFUND_DAYS, REFUND_HOURS_BEFORE } from "@/lib/rules";

export const metadata = { title: "Política de reembolso" };

export default function Refunds() {
  return (
    <LegalPage title="Política de reembolso">
      <h2>Desistência da compra</h2>
      <p>
        Você pode desistir em até <strong>{REFUND_DAYS} dias corridos</strong> depois do pagamento, desde que o pedido chegue
        pelo menos <strong>{REFUND_HOURS_BEFORE} horas antes do início do evento</strong>. Dentro desse prazo, devolvemos o
        valor integral, inclusive a taxa do pagamento.
      </p>
      <ul>
        <li>Em compras feitas a menos de {REFUND_HOURS_BEFORE} horas do evento não há reembolso por desistência.</li>
        <li>Depois do prazo, e em caso de não comparecimento, não há reembolso.</li>
        <li>Pedido com ingresso já usado ou produto já entregue na portaria não é reembolsado.</li>
      </ul>

      <h2>Como pedir</h2>
      <p>
        Fale com o suporte pelo WhatsApp ou e-mail abaixo, informando o e-mail da sua conta e o evento. Podemos pedir
        informações para confirmar que o pedido é seu. O cancelamento vale para o pedido, e os ingressos dele deixam de
        funcionar.
      </p>

      <h2>Evento cancelado</h2>
      <p>
        Você recebe de volta o valor integral, inclusive a taxa do pagamento, sem precisar pedir. Os ingressos deixam de
        valer.
      </p>

      <h2>Evento adiado</h2>
      <p>
        Seu ingresso continua valendo para a nova data. Se não puder ou não quiser ir, peça o reembolso integral ao suporte
        até {REFUND_HOURS_BEFORE} horas antes da nova data. Enquanto a nova data não for anunciada, o pedido pode ser feito a
        qualquer momento.
      </p>

      <h2>Problemas no pagamento</h2>
      <p>
        Pagamento em duplicidade, com valor diferente, de pedido cancelado ou que chegou depois de a reserva acabar, quando já
        não há lugar, é devolvido.
      </p>

      <h2>Como o dinheiro volta</h2>
      <ul>
        <li><strong>Pix:</strong> para a mesma conta que pagou.</li>
        <li><strong>Cartão:</strong> estorno no mesmo cartão. O prazo para aparecer depende da operadora e pode levar até duas faturas.</li>
        <li>Cortesias não têm valor a devolver.</li>
      </ul>

      <p>Esta política não reduz nenhum direito garantido pelo Código de Defesa do Consumidor.</p>
    </LegalPage>
  );
}
