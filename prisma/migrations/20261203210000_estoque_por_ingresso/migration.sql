-- O estoque sai do lote e passa a ser de cada ingresso (tipo ou promoção) dentro do lote.
ALTER TABLE "LotPrice"
  ADD COLUMN "name" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "people" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "couple" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "sold" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "reserved" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;

DROP INDEX "LotPrice_lotId_category_key";
CREATE INDEX "LotPrice_lotId_idx" ON "LotPrice"("lotId");

-- Tipo que já teve pedido e depois foi tirado do lote volta, para o pedido apontar para ele.
INSERT INTO "LotPrice" ("id", "lotId", "category", "priceCents")
SELECT 'mig' || md5(i."lotId" || i."category"::text), i."lotId", i."category", max(i."unitPriceCents")
FROM "OrderItem" i
WHERE NOT EXISTS (SELECT 1 FROM "LotPrice" p WHERE p."lotId" = i."lotId" AND p."category" = i."category")
GROUP BY i."lotId", i."category";

UPDATE "LotPrice" SET "position" =
  CASE "category" WHEN 'UNISSEX' THEN 0 WHEN 'MASCULINO' THEN 1 WHEN 'FEMININO' THEN 2 ELSE 3 END;

ALTER TABLE "OrderItem"
  ADD COLUMN "priceId" TEXT,
  ADD COLUMN "name" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "people" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "couple" BOOLEAN NOT NULL DEFAULT false;

UPDATE "OrderItem" i SET "priceId" = p."id"
FROM "LotPrice" p WHERE p."lotId" = i."lotId" AND p."category" = i."category";

ALTER TABLE "OrderItem" ALTER COLUMN "priceId" SET NOT NULL;

-- Vendidos e reservados de cada tipo, contados pelos pedidos.
UPDATE "LotPrice" p SET "sold" = s."sold", "reserved" = s."reserved"
FROM (
  SELECT i."priceId",
    COALESCE(sum(i."quantity") FILTER (WHERE o."status" = 'PAID'), 0) AS "sold",
    COALESCE(sum(i."quantity") FILTER (WHERE o."status" = 'PENDING' AND o."reservedUntil" IS NOT NULL), 0) AS "reserved"
  FROM "OrderItem" i JOIN "Order" o ON o."id" = i."orderId"
  GROUP BY i."priceId"
) s
WHERE s."priceId" = p."id";

-- Cada tipo fica com o que já tem ocupado; o que estava livre no lote é repartido por igual.
-- A sobra da divisão, e alguma diferença entre o lote e os pedidos, fica no primeiro tipo.
WITH "totals" AS (
  SELECT l."id" AS "lotId", count(*)::int AS "n",
    GREATEST(l."quantity" - l."sold" - l."reserved", 0) AS "free",
    GREATEST(l."sold" - sum(p."sold"), 0)::int AS "extraSold",
    GREATEST(l."reserved" - sum(p."reserved"), 0)::int AS "extraReserved"
  FROM "Lot" l JOIN "LotPrice" p ON p."lotId" = l."id"
  GROUP BY l."id"
), "ranked" AS (
  SELECT "id", row_number() OVER (PARTITION BY "lotId" ORDER BY "position", "id") AS "rank" FROM "LotPrice"
)
UPDATE "LotPrice" p SET
  "sold" = p."sold" + CASE WHEN r."rank" = 1 THEN t."extraSold" ELSE 0 END,
  "reserved" = p."reserved" + CASE WHEN r."rank" = 1 THEN t."extraReserved" ELSE 0 END,
  "quantity" = p."sold" + p."reserved" + t."free" / t."n"
    + CASE WHEN r."rank" = 1 THEN t."extraSold" + t."extraReserved" + t."free" % t."n" ELSE 0 END
FROM "totals" t, "ranked" r
WHERE t."lotId" = p."lotId" AND r."id" = p."id";

ALTER TABLE "LotPrice" ALTER COLUMN "quantity" DROP DEFAULT;

ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_priceId_fkey"
  FOREIGN KEY ("priceId") REFERENCES "LotPrice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Lot" DROP COLUMN "quantity", DROP COLUMN "sold", DROP COLUMN "reserved";
