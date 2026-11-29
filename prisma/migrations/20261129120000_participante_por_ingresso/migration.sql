-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "holders" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "holderBirthDate" DATE,
ADD COLUMN     "holderCpf" TEXT;
