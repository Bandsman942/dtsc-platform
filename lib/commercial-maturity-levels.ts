// Client-safe part of the commercial maturity governance: the levels and the
// transition rule. lib/commercial-maturity-governance.ts reads the database and
// must stay out of client bundles (#1455).
export const COMMERCIAL_MATURITY_LEVELS = ["BACKEND_READY", "READ_ONLY_UI", "OPERATIONAL_UI", "PROFESSIONAL_READY", "COMMERCIAL_READY"] as const;
export type CommercialMaturity = (typeof COMMERCIAL_MATURITY_LEVELS)[number];

export function canTransitionCommercialMaturity(from: CommercialMaturity, to: CommercialMaturity) {
  const fromIndex = COMMERCIAL_MATURITY_LEVELS.indexOf(from);
  const toIndex = COMMERCIAL_MATURITY_LEVELS.indexOf(to);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return false;
  return toIndex < fromIndex || toIndex === fromIndex + 1;
}
