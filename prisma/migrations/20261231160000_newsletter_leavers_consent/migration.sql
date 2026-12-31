-- #1508. The newsletter now goes to everyone who agreed and did not leave, whatever the follow-up status.
-- People who left must therefore carry it in their agreement, not only in a status that can change later.
-- Someone who signed up again since is ACTIVE and keeps the agreement given that day.
UPDATE "NewsletterSubscriber" s
SET "consent" = false
WHERE s."consent" = true
  AND (
    s."status" = 'UNSUBSCRIBED'
    OR (
      s."status" <> 'ACTIVE'
      AND EXISTS (
        SELECT 1 FROM "AuditLog" a
        WHERE a."entity" = 'NewsletterSubscriber'
          AND a."entityId" = s."id"
          AND (a."action" = 'NEWSLETTER_SUBSCRIBER_UNSUBSCRIBE' OR a."metadata"->>'status' = 'UNSUBSCRIBED')
      )
    )
  );
