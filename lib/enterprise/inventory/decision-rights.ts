import { canUseSelfApprovalOverride } from "@/lib/enterprise/approval-assignment";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";

const MODULE_CODE = "INVENTORY_LOGISTICS";

export type InventoryDecisionItem = { status: string; requestedByUserId: string | null; approvedByUserId: string | null; lossReason?: string | null };
export type InventoryDecisionActor = { userId: string; canAdminister: boolean; canApprove: boolean; canApproveOwn: boolean };

/** The person named as approver, and nobody else, while the operation waits for the decision. */
function isNamedApprover(item: InventoryDecisionItem, userId: string) {
  return ["PENDING_APPROVAL", "SUBMITTED"].includes(item.status) && item.approvedByUserId === userId;
}

/** What the decision routes accept: the named approver, with the right to manage and to approve, on an allowed site. */
export function mayDecideInventoryOperation(item: InventoryDecisionItem, actor: InventoryDecisionActor, siteAllowed: boolean) {
  if (!siteAllowed || !actor.canAdminister || !actor.canApprove || !isNamedApprover(item, actor.userId)) return false;
  if (item.requestedByUserId !== actor.userId) return true;
  // A loss always needs a second person.
  return actor.canApproveOwn && !item.lossReason;
}

/**
 * Read model for the lists: it says whether a decision button leads somewhere. It grants nothing, and the decision
 * routes check everything again. The rights are only read when an operation of the page waits for this person.
 */
export async function readInventoryDecisionActor(organizationId: string, userId: string, canAdminister: boolean, items: InventoryDecisionItem[]): Promise<InventoryDecisionActor> {
  const mine = canAdminister ? items.filter((item) => isNamedApprover(item, userId)) : [];
  if (!mine.length) return { userId, canAdminister, canApprove: false, canApproveOwn: false };
  const [access, canApproveOwn] = await Promise.all([
    resolveEnterpriseModuleAccess({ userId, organizationId, moduleCode: MODULE_CODE, action: "approve" }),
    mine.some((item) => item.requestedByUserId === userId) ? canUseSelfApprovalOverride({ organizationId, userId, moduleCode: MODULE_CODE }) : Promise.resolve(false),
  ]);
  return { userId, canAdminister, canApprove: access.allowed, canApproveOwn };
}
