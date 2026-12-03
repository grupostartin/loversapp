-- Situação do evento (adiado/cancelado), fim das vendas e aceite dos termos.
CREATE TYPE "EventStatus" AS ENUM ('ACTIVE', 'POSTPONED', 'CANCELLED');

ALTER TABLE "Event" ADD COLUMN     "salesEndAt" TIMESTAMP(3),
ADD COLUMN     "status" "EventStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "dateTbd" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "statusNote" TEXT NOT NULL DEFAULT '';

ALTER TABLE "User" ADD COLUMN     "termsAcceptedAt" TIMESTAMP(3);
