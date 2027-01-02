import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";

/**
 * Who receives the newsletter: everyone who agreed and did not leave. The other statuses only follow the prospect,
 * so qualifying someone never takes them off the list (#1508).
 */
export const newsletterReaders: Prisma.NewsletterSubscriberWhereInput = { consent: true, status: { notIn: ["UNSUBSCRIBED", "ARCHIVED"] } };

export const NEWSLETTER_REPEAT_WINDOW_MS = 10 * 60_000;

/** Same subject and content, whoever sends it. The text itself never leaves this function. */
export function newsletterAttemptKey(input: { subject: string; content: string; contentHtml?: string }) {
  const parts = [input.subject.trim(), input.content.trim(), (input.contentHtml || "").trim()];
  return `admin-newsletter-send:${createHash("sha256").update(JSON.stringify(parts)).digest("hex")}`;
}
