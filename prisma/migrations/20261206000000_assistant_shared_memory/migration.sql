CREATE TABLE "AssistantSharedMemory" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AssistantSharedMemory_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssistantSharedMemory_revision_check" CHECK ("revision" > 0)
);
CREATE UNIQUE INDEX "AssistantSharedMemory_organizationId_key" ON "AssistantSharedMemory"("organizationId");
ALTER TABLE "AssistantSharedMemory" ADD CONSTRAINT "AssistantSharedMemory_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
