import { adminBlocks } from "@/lib/admin-access";
import type { ApprovalChange } from "@/lib/console/approvals/rule";
import type { ApprovalItem } from "@/lib/console/approvals/service";
import { DTSC_INDIVIDUAL_PERMISSION_CATALOG } from "@/lib/dtsc-individual-permissions";
import { consoleCopy } from "@/lib/i18n";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { formatUserDateTime } from "@/lib/user-format";

const CODES = new Set<ApprovalChange["field"]>(["role", "accountStatus", "permissionEffect", "employeeStatus", "clientStatus", "subscriptionStatus", "rule"]);
const DATES = new Set<ApprovalChange["field"]>(["validUntil", "endDate"]);

/** Codes become words here, on the server: the browser never receives the permission catalogue. */
export function approvalViews(items: ApprovalItem[], reader: { locale: string; timezone: string }) {
  const tr = consoleCopy(reader.locale);
  const words = (field: ApprovalChange["field"], value: string | null) => {
    if (!value) return null;
    if (CODES.has(field)) return formatEnumLabelForLocale(value, reader.locale);
    if (DATES.has(field)) return formatUserDateTime(value, reader);
    if (field === "managerBlocks" || field === "supportBlocks") return value.split(",").map((id) => tr(adminBlocks.find((block) => block.id === id)?.label || id)).join(", ");
    if (field === "permission") return tr(DTSC_INDIVIDUAL_PERMISSION_CATALOG.find((permission) => permission.code === value)?.label || value);
    return value;
  };
  return items.map((item) => ({ ...item, target: item.action === "ACCESS_MATRIX" ? item.target.split(", ").map((role) => formatEnumLabelForLocale(role, reader.locale)).join(", ") : item.target, changes: item.changes.map((change) => ({ ...change, beforeText: words(change.field, change.before), afterText: words(change.field, change.after) })) }));
}
