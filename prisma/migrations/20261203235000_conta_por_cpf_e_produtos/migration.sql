-- Retirada de produto na portaria entra no mesmo registro das entradas.
ALTER TYPE "CheckInKind" ADD VALUE 'PRODUCT';

-- Uma conta por CPF, e os dados da ultima compra para preencher a proxima.
ALTER TABLE "User" ADD COLUMN "cpf" TEXT,
ADD COLUMN "phone" TEXT,
ADD COLUMN "birthDate" DATE;
CREATE UNIQUE INDEX "User_cpf_key" ON "User"("cpf");

-- As fotos de produtos viram produtos. Nada e apagado: as que ja existem ficam sem preco (so vitrine).
ALTER TABLE "EventImage" RENAME TO "Product";
ALTER TABLE "Product" RENAME CONSTRAINT "EventImage_pkey" TO "Product_pkey";
ALTER TABLE "Product" RENAME CONSTRAINT "EventImage_eventId_fkey" TO "Product_eventId_fkey";
ALTER TABLE "Product" RENAME COLUMN "caption" TO "name";
ALTER TABLE "Product" ALTER COLUMN "imageId" DROP NOT NULL,
ADD COLUMN "priceCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "sold" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "reserved" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;
CREATE INDEX "Product_eventId_idx" ON "Product"("eventId");

CREATE TABLE "OrderProduct" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPriceCents" INTEGER NOT NULL,
    "deliveredAt" TIMESTAMP(3),

    CONSTRAINT "OrderProduct_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OrderProduct_orderId_idx" ON "OrderProduct"("orderId");
CREATE INDEX "OrderProduct_productId_idx" ON "OrderProduct"("productId");
ALTER TABLE "OrderProduct" ADD CONSTRAINT "OrderProduct_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderProduct" ADD CONSTRAINT "OrderProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
