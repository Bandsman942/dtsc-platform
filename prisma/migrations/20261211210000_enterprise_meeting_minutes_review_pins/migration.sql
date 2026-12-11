-- Durable review requirements and publication provenance; existing rows retain NULL.
ALTER TABLE "EnterpriseMeetingMinutesVersion"
  ADD COLUMN "reviewRequirementsJson" JSONB,
  ADD COLUMN "reviewedDraftVersionId" TEXT;
ALTER TABLE "EnterpriseMeetingMinutesVersion"
  ADD CONSTRAINT "EnterpriseMeetingMinutesVersion_review_requirements_check"
    CHECK ("reviewRequirementsJson" IS NULL OR (jsonb_typeof("reviewRequirementsJson") = 'array' AND jsonb_array_length("reviewRequirementsJson") <= 10)),
  ADD CONSTRAINT "EnterpriseMeetingMinutesVersion_reviewed_draft_check"
    CHECK ("reviewedDraftVersionId" IS NULL OR ("status" = 'PUBLISHED' AND "reviewedDraftVersionId" <> "id"));
