CREATE TABLE "SupportTicketEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "ticketId" TEXT NOT NULL REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "actorId" TEXT NOT NULL,
  "status" "TicketStatus" NOT NULL,
  "priority" "TicketPriority" NOT NULL,
  "internalNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "SupportTicketEvent_ticketId_createdAt_id_idx" ON "SupportTicketEvent"("ticketId","createdAt","id");
