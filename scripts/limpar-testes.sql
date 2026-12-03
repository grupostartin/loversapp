\pset pager off
-- Limpeza dos dados de teste antes de abrir as vendas de verdade. Rodar UMA vez, no psql.
--
-- APAGA: todos os pedidos, cobrancas e ingressos (inclusive cortesias), nomes da lista,
-- registros da portaria, vendas e entradas de porta no caixa, os cupons e as contas listados
-- abaixo. Zera os vendidos e reservados dos lotes e o uso dos cupons que ficarem.
-- MANTEM: eventos, banners, produtos, setores, lotes, precos, quantidades, taxa do Pix, lancamentos
-- manuais do caixa (que nao sejam de teste) e as demais contas.
--
-- Nao da para desfazer. Se der qualquer erro, nada e apagado.

BEGIN;

-- Contas e cupons de teste. Para apagar mais algum, acrescente uma linha; para manter, remova.
CREATE TEMP TABLE contas_teste (email text) ON COMMIT DROP;
INSERT INTO contas_teste (email) VALUES
  ('erickteste@teste.com'),
  ('teste@teste.com');

CREATE TEMP TABLE cupons_teste (code text) ON COMMIT DROP;
INSERT INTO cupons_teste (code) VALUES
  ('TESTE100');

-- Trava: se ja houve venda com dinheiro de verdade, para tudo.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Order" WHERE "isTest" = false AND "status" = 'PAID' AND "totalCents" > 0)
     OR EXISTS (SELECT 1 FROM "Payment" WHERE "isTest" = false AND "status" IN ('PAID', 'REFUND_PENDING', 'REFUNDED'))
  THEN
    RAISE EXCEPTION 'Existe venda com dinheiro de verdade. Nada foi apagado.';
  END IF;
END $$;

CREATE TEMP VIEW resumo AS
  SELECT 1 AS n, 'eventos' AS item, count(*) AS total FROM "Event"
  UNION ALL SELECT 2, 'pedidos', count(*) FROM "Order"
  UNION ALL SELECT 3, 'cobrancas', count(*) FROM "Payment"
  UNION ALL SELECT 4, 'ingressos e cortesias', count(*) FROM "Ticket"
  UNION ALL SELECT 5, 'nomes na lista', count(*) FROM "GuestListEntry"
  UNION ALL SELECT 6, 'registros da portaria', count(*) FROM "CheckInLog"
  UNION ALL SELECT 7, 'lancamentos no caixa', count(*) FROM "CashEntry"
  UNION ALL SELECT 8, 'cupons', count(*) FROM "Coupon"
  UNION ALL SELECT 9, 'contas', count(*) FROM "User";

SELECT item, total AS antes FROM resumo ORDER BY n;

DELETE FROM "CheckInLog";
DELETE FROM "GuestListEntry";
DELETE FROM "Ticket";
DELETE FROM "CashEntry" WHERE "source" <> 'MANUAL' OR "isTest";
DELETE FROM "Order"; -- leva junto os itens e as cobrancas

UPDATE "LotPrice" SET "sold" = 0, "reserved" = 0;
UPDATE "Product" SET "sold" = 0, "reserved" = 0;
DELETE FROM "Coupon" WHERE upper("code") IN (SELECT upper(code) FROM cupons_teste);
UPDATE "Coupon" SET "uses" = 0, "held" = 0;

DELETE FROM "User" WHERE lower("email") IN (SELECT lower(email) FROM contas_teste);

-- Trava: o site nao pode ficar sem administrador.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE "role" = 'ADMIN' AND "active") THEN
    RAISE EXCEPTION 'A limpeza deixaria o site sem administrador. Nada foi apagado.';
  END IF;
END $$;

SELECT item, total AS depois FROM resumo ORDER BY n;
SELECT "role" AS tipo, "name" AS nome, "email" AS conta_que_ficou FROM "User" ORDER BY "role", "name";

DROP VIEW resumo;
COMMIT;
