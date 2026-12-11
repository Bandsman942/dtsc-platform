import { createHash } from "node:crypto";

/** Only accepted account contacts use this scope. Never infer it from organizationId=null. */
export const CONTACT_DIRECT_CONTEXT = "CONTACT_GLOBAL";
export function contactDirectKey(left: string, right: string) {
  return createHash("sha256").update(`CONTACT_GLOBAL:v1:${JSON.stringify([left, right].sort())}`).digest("hex");
}
export function isContactDirectGroup(group: { groupType: string; organizationId: string | null; contextType?: string | null }) {
  return group.groupType === "DIRECT" && group.organizationId === null && group.contextType === CONTACT_DIRECT_CONTEXT;
}
