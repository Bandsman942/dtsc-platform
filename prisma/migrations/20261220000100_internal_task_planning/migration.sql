ALTER TABLE "CooTask" ADD COLUMN "estimatedMinutes" INTEGER,
  ADD COLUMN "prerequisiteId" TEXT,
  ADD CONSTRAINT "CooTask_positive_estimate" CHECK ("estimatedMinutes" BETWEEN 1 AND 525600),
  ADD CONSTRAINT "CooTask_distinct_prerequisite" CHECK ("prerequisiteId" <> id),
  ADD CONSTRAINT "CooTask_prerequisiteId_fkey" FOREIGN KEY ("prerequisiteId")
  REFERENCES "CooTask"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "CooTask_prerequisiteId_idx" ON "CooTask" ("prerequisiteId");
