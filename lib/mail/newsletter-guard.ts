import { createHash } from "node:crypto";

export const NEWSLETTER_REPEAT_WINDOW_MS = 10 * 60_000;

/** Same subject and content, whoever sends it. The text itself never leaves this function. */
export function newsletterAttemptKey(input: { subject: string; content: string; contentHtml?: string }) {
  const parts = [input.subject.trim(), input.content.trim(), (input.contentHtml || "").trim()];
  return `admin-newsletter-send:${createHash("sha256").update(JSON.stringify(parts)).digest("hex")}`;
}
