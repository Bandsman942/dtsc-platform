// Pure presentation and filter rules, shared by the billing workspace and its regression tests.
export function getBillingRenewalState(expiresAt: string | null, status: string, nowMs: number) {
  const timestamp = expiresAt ? Date.parse(expiresAt) : NaN;
  const until = Number.isFinite(timestamp) ? timestamp - nowMs : null;
  const expired = (until !== null && until <= 0) || ["EXPIRED", "PAST_DUE", "SUSPENDED", "CANCELED"].includes(status);
  const days = until === null ? null : Math.max(0, Math.ceil(until / 86_400_000));
  return { expired, days, expiring: !expired && days !== null && days > 0 && days <= 30 };
}

export function parseBillingUtcDay(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? parsed : null;
}

export function getBillingCapacityState(used: number, limit: number | null) {
  const ratio = limit !== null && limit > 0 && Number.isFinite(limit) && Number.isFinite(used) && used >= 0 ? used / limit : null;
  const tone = ratio === null ? "neutral" : ratio >= 1 ? "danger" : ratio >= 0.8 ? "warning" : "info";
  return { ratio, tone, percent: ratio === null ? null : Math.max(0, Math.min(100, ratio * 100)) } as const;
}
