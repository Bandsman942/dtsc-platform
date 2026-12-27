import { AdminAccessPanel } from "@/components/admin/admin-access-panel";
import { ConsoleApprovalRule } from "@/components/admin/console-approval-rule";
import { parseAdminRoleAccess } from "@/lib/admin-access";
import { canStartApprovals } from "@/lib/console/approvals/rule";
import { postHolders } from "@/lib/console/approvals/service";
import type { ConsoleSectionContext } from "./context";

export default async function AccessSection({ settings }: ConsoleSectionContext) {
  const holders = await postHolders();
  return (
    <div className="min-w-0 space-y-6">
      <ConsoleApprovalRule enabled={settings.consoleSecondApproval} ready={canStartApprovals(holders)} ceo={holders.CEO.map(({ name }) => name)} coo={holders.COO.map(({ name }) => name)} />
      <AdminAccessPanel access={parseAdminRoleAccess(settings.adminRoleAccess)} />
    </div>
  );
}
