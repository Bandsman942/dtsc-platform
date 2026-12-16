-- Optional and additive: never infer a handle for existing accounts.
ALTER TABLE "User" ADD COLUMN "profileHandle" TEXT;
CREATE UNIQUE INDEX "User_profileHandle_key" ON "User"("profileHandle");
ALTER TABLE "User" ADD CONSTRAINT "User_profileHandle_format_check" CHECK ("profileHandle" IS NULL OR "profileHandle" ~ '^[a-z][a-z0-9_]{2,29}$');
