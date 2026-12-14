-- AlterEnum
ALTER TYPE "TicketStatus" ADD VALUE 'WAITING_CLIENT';

-- AlterEnum
ALTER TYPE "TicketCloseReason" ADD VALUE 'CLIENT_INACTIVITY';

-- AlterTable
ALTER TABLE "tickets" ADD COLUMN     "waiting_reminders_sent" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "waiting_since" TIMESTAMP(3);

