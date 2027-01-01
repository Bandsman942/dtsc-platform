/**
 * Partner API scopes (#1538, programme #1537).
 *
 * The catalogue is closed: a key or an establishment grant can only name a
 * scope listed here. Version 1 is read-only and carries no clinical data, so
 * no scope reaches patients, consultations, prescriptions, laboratory results
 * or medical documents until the legal framework is validated.
 */
export const PARTNER_API_SCOPES = [
  "partner:read",
  "pharmacy.catalog:read",
  "pharmacy.stock:read",
  "health.appointment-slots:read",
] as const;

export type PartnerApiScope = (typeof PARTNER_API_SCOPES)[number];

const KNOWN = new Set<string>(PARTNER_API_SCOPES);

/** Words that must never appear in a version 1 scope. */
export const CLINICAL_SCOPE_MARKERS = [
  "patient",
  "consultation",
  "prescription",
  "laboratory",
  "medical-record",
  "diagnosis",
  "document",
] as const;

export function isPartnerApiScope(value: unknown): value is PartnerApiScope {
  return typeof value === "string" && KNOWN.has(value);
}

/** Only a write ends with ":write"; version 1 has none. */
export function isReadOnlyScope(scope: string) {
  return scope.endsWith(":read");
}

/**
 * Keeps known scopes once each, in catalogue order. Returns null when any
 * value is unknown, so a caller refuses the whole request instead of
 * silently dropping what it did not understand.
 */
export function normalizePartnerScopes(values: readonly unknown[]): PartnerApiScope[] | null {
  const wanted = new Set<string>();
  for (const value of values) {
    if (!isPartnerApiScope(value)) return null;
    wanted.add(value);
  }
  return PARTNER_API_SCOPES.filter((scope) => wanted.has(scope));
}

/**
 * A partner may use a scope on an organization only when both its key and
 * the organization's grant include it.
 */
export function effectivePartnerScopes(
  credentialScopes: readonly string[],
  grantScopes: readonly string[],
): PartnerApiScope[] {
  const granted = new Set(grantScopes);
  return PARTNER_API_SCOPES.filter((scope) => credentialScopes.includes(scope) && granted.has(scope));
}
