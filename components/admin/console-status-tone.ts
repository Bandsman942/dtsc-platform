import type { StatusBadgeTone } from "@/components/workspace/status-badge";

const TONES: Array<[StatusBadgeTone, string[]]> = [
  ["danger", ["CRITICAL", "MAJOR", "MAJOR_OUTAGE", "ERROR", "FAILED", "HIGH", "URGENT", "DENY", "DENIED", "SECURITY", "SUSPENDED", "PAST_DUE", "REJECTED", "BLOCKED", "LATE", "OVERDUE", "OUT_OF_STOCK"]],
  ["warning", ["WARNING", "MEDIUM", "DEGRADED", "OUTAGE", "MAINTENANCE", "PENDING", "WAITING", "SUBMITTED", "TRIAL", "ATTENTION", "EXPIRING", "EXPIRED", "RETRY_REQUIRED", "INVESTIGATING", "LOW_STOCK", "TO_CORRECT", "TO_REVIEW"]],
  ["success", ["ACTIVE", "PAID", "ACCEPTED", "SUCCESS", "OPERATIONAL", "PROCESSED", "RESOLVED", "ENABLED", "ALLOW", "LOW", "VALIDATED", "APPROVED", "COMPLETED", "DELIVERED", "SIGNED", "DONE"]],
  ["info", ["OPEN", "IDENTIFIED", "MONITORING", "IN_PROGRESS", "PROCESSING", "RECEIVED", "REVIEW"]],
];

/** One meaning per Console status: the same code has the same colour on every screen. */
export function consoleStatusTone(status: string): StatusBadgeTone {
  const http = /^HTTP (\d)/.exec(status)?.[1];
  if (http) return http === "5" ? "danger" : http === "4" ? "warning" : "success";
  const code = status.toUpperCase();
  const exact = TONES.find(([, codes]) => codes.includes(code));
  if (exact) return exact[0];
  // Compound codes such as PENDING_PAYMENT follow their strongest word; INACTIVE is never read as ACTIVE.
  const words = code.split("_");
  return TONES.find(([, codes]) => codes.some((item) => words.includes(item)))?.[0] || "neutral";
}
