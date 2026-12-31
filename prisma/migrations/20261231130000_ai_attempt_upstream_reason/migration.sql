-- Why a provider refused an attempt (#1496): its HTTP status and a code from a closed list. No text of the provider. Additive.
ALTER TABLE "AiProviderAttempt" ADD COLUMN "upstreamStatusCode" INTEGER, ADD COLUMN "upstreamReason" TEXT;
