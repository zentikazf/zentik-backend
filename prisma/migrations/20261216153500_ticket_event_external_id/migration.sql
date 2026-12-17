-- AlterTable
ALTER TABLE "ticket_events" ADD COLUMN     "external_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "ticket_events_ticket_id_external_id_key" ON "ticket_events"("ticket_id", "external_id");

