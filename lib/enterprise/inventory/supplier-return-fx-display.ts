/** Read-only business projection of immutable approval evidence, not posting authority. */
export function projectSupplierReturnHistoricalFx(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const positiveDecimal = (v: unknown, integerDigits: number, scale: number): v is string =>
    typeof v === "string" && new RegExp("^\\d{1," + integerDigits + "}(?:\\.\\d{1," + scale + "})?$").test(v) && /[1-9]/.test(v);
  if (typeof row.functionalCurrencyCode !== "string" || !/^[A-Z]{3}$/.test(row.functionalCurrencyCode) ||
    !positiveDecimal(row.rate, 12, 12) || !positiveDecimal(row.functionalAmount, 14, 6)) return null;
  return { functionalCurrencyCode: row.functionalCurrencyCode, rate: row.rate, functionalAmount: row.functionalAmount, basis: "ORIGINAL_ACQUISITION" as const };
}
export type SupplierReturnHistoricalFxDisplay = NonNullable<ReturnType<typeof projectSupplierReturnHistoricalFx>>;
export function readSupplierReturnHistoricalFxSnapshot(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
  return projectSupplierReturnHistoricalFx((snapshot as Record<string, unknown>).historicalFx);
}
