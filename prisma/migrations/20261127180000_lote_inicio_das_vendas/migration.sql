-- Data a partir da qual o lote pode ser vendido (vazio = desde já).
ALTER TABLE "Lot" ADD COLUMN "startsAt" TIMESTAMP(3);
