/** Second approval of the sensitive Console changes: what waits, and who may decide. No database here. */

export type ApprovalPost = "CEO" | "COO";

export const APPROVAL_DAYS = 14;

/** Who decides first. The other post takes over when nobody there can decide. */
export const APPROVAL_ACTIONS = {
  ADMIN_ROLE: "CEO",
  ADMIN_RESTORE: "CEO",
  PERMISSION_ALLOW: "CEO",
  PERMISSION_RESTORE: "CEO",
  ACCESS_MATRIX: "CEO",
  EMPLOYEE_CREATE: "CEO",
  EMPLOYEE_CHANGE: "CEO",
  POSITION_CODE: "CEO",
  CLIENT_STATUS: "COO",
  CLIENT_ARCHIVE: "COO",
  SUBSCRIPTION_STEP: "COO",
  SUBSCRIPTION_TERMS: "COO",
  APPROVAL_RULE_OFF: "CEO",
} as const satisfies Record<string, ApprovalPost>;

export type ApprovalAction = keyof typeof APPROVAL_ACTIONS;
export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELED" | "EXPIRED" | "OBSOLETE";

export type PostHolder = { userId: string; name: string };
export type PostHolders = Record<ApprovalPost, PostHolder[]>;

export function isApprovalAction(value: string): value is ApprovalAction {
  return Object.prototype.hasOwnProperty.call(APPROVAL_ACTIONS, value);
}

/**
 * The people who may decide now. The author and the person concerned never do, whatever their role.
 * Null when nobody can: the change is then refused, it never goes through on its own.
 */
export function approversFor(
  input: { action: ApprovalAction; requestedById: string; subjectUserId?: string | null },
  holders: PostHolders,
): { post: ApprovalPost; people: PostHolder[] } | null {
  const first: ApprovalPost = APPROVAL_ACTIONS[input.action];
  for (const post of [first, first === "CEO" ? "COO" : "CEO"] as const) {
    const people = holders[post].filter(({ userId }) => userId !== input.requestedById && userId !== input.subjectUserId);
    if (people.length) return { post, people };
  }
  return null;
}

/** The rule starts only when two different people can decide for each other. */
export function canStartApprovals(holders: PostHolders) {
  return holders.CEO.some((ceo) => holders.COO.some((coo) => coo.userId !== ceo.userId));
}

/** The same content gives the same text, whatever the order of the keys. */
export function stableText(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableText).join(",")}]`;
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, item]) => `${key}:${stableText(item)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export type ApprovalField =
  | "role" | "accountStatus" | "permission" | "permissionEffect" | "validUntil" | "managerBlocks" | "supportBlocks"
  | "salary" | "position" | "positionCode" | "employeeStatus" | "clientStatus" | "subscriptionStatus" | "plan" | "endDate" | "rule";
export type ApprovalChange = { field: ApprovalField; before: string | null; after: string | null };
