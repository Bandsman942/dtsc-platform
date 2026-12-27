-- #1408: lets the data-retention worker find old ApiLog rows by date without
-- reading the whole table (933k rows on 2026-12-25). Additive only.
CREATE INDEX IF NOT EXISTS "ApiLog_createdAt_idx" ON "ApiLog"("createdAt");
