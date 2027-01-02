import type { Prisma } from "@prisma/client";

export const notificationFilterIds = ["all","unread","read","favorites","archives","mentions","calls","groups","invitations","announcements","publications","support","calendar","activities","tasks","requests","approvals","meetings","crm","finance","stock","admin","workflows","legal","hr","system","critical"] as const;
export type NotificationFilter = typeof notificationFilterIds[number];

/** Always on screen, above the list. */
export const notificationQuickFilterIds = ["all","unread","favorites","archives"] as const satisfies readonly NotificationFilter[];
/** The two groups of the filter panel. Together they hold every filter once. */
export const notificationStateFilterIds = ["all","unread","read","favorites","archives"] as const satisfies readonly NotificationFilter[];
export const notificationCategoryFilterIds: readonly NotificationFilter[] = notificationFilterIds.filter(id => !notificationStateFilterIds.some(state => state === id));

/** The one place that writes the address of a filtered list. */
export function notificationHref({ filter = "all", query, from, to, page = 1 }: { filter?: NotificationFilter; query?: string; from?: string; to?: string; page?: number }) {
  const search = new URLSearchParams();
  if (filter !== "all") search.set("filter", filter);
  if (query) search.set("q", query);
  if (from) search.set("from", from);
  if (to) search.set("to", to);
  if (page > 1) search.set("page", String(page));
  return "/notifications" + (search.size ? "?" + search.toString() : "");
}

export function parseNotificationFilter(value: unknown): NotificationFilter {
  return typeof value === "string" && notificationFilterIds.includes(value as NotificationFilter) ? value as NotificationFilter : "all";
}

const types = (...values: string[]): Prisma.NotificationWhereInput => ({ type: { in: values } });
const prefix = (value: string): Prisma.NotificationWhereInput => ({ type: { startsWith: value, mode: "insensitive" } });
const match = (value: string): Prisma.NotificationWhereInput => ({ type: { contains: value, mode: "insensitive" } });
const target = (value: string): Prisma.NotificationWhereInput => ({ OR: [{ targetUrl: value }, { targetUrl: { startsWith: value + "/" } }, { targetUrl: { startsWith: value + "?" } }] });
const any = (...conditions: Prisma.NotificationWhereInput[]): Prisma.NotificationWhereInput => ({ OR: conditions });

/** Filter persistent events before pagination. Type and known route families are
 * informational classification only; never infer an outstanding decision or
 * urgency from the notification body. Unknown historical types stay in All. */
export function notificationFilterWhere(filter: NotificationFilter): Prisma.NotificationWhereInput {
  switch (filter) {
    case "unread": return { readAt: null };
    case "read": return { readAt: { not: null } };
    case "favorites": return { favoriteAt: { not: null } };
    case "archives": return { archivedAt: { not: null } };
    case "mentions": return match("MENTION");
    case "calls": return match("CALL");
    case "groups": return { AND: [types("COLLABORATION","COLLABORATION_MENTION"), target("/collaborators"), { NOT: match("CALL") }] };
    case "invitations": return any(types("ENTERPRISE_INVITATION", "ORGANIZATION_INVITATION"), target("/enterprise-invitations"));
    case "announcements": return any(types("ANNOUNCEMENT"), target("/announcements"));
    case "publications": return any(types("PUBLICATION"), target("/ressources"));
    case "support": return any(types("SUPPORT", "ASSISTANCE"), target("/support"));
    case "calendar": return any(types("CALENDAR"), prefix("CALENDAR_"), target("/calendar"));
    case "activities": return any(types("COLLAB_REQUEST","COO_TASK","COO_BLOCKER","COO_REPORT","COO_MEETING","COO_WORKFLOW"), target("/activities"));
    case "tasks": return any(types("ENTERPRISE_TASK","COO_TASK"),target("/enterprise-modules/TASKS_OPERATIONS"));
    case "requests": return any(types("ENTERPRISE_REQUEST","COLLAB_REQUEST"),target("/enterprise-modules/INTERNAL_REQUESTS"));
    case "approvals": return any(types("ENTERPRISE_APPROVAL"),target("/enterprise-modules/VALIDATIONS"));
    case "meetings": return any(types("ENTERPRISE_MEETING","COO_MEETING"),target("/enterprise-modules/MEETINGS"));
    case "crm": return any(types("ENTERPRISE_CRM"),target("/enterprise-modules/CRM_PIPELINE"));
    case "finance": return any(prefix("ENTERPRISE_FINANCE_"),target("/enterprise-modules/FINANCE_RECEIVABLES"),target("/enterprise-modules/FINANCE_PAYMENTS"),target("/enterprise-modules/FINANCE_CASH"),target("/billing"));
    case "stock": return any(prefix("ENTERPRISE_INVENTORY_"),target("/enterprise-modules/INVENTORY_LOGISTICS"));
    case "admin": return any(types("BROADCAST","ADMIN","AUDIT","API_ERROR","ACCESS_DENIED","ROLE_CHANGE","PERMISSION_CHANGE"), prefix("ADMIN_"), prefix("AUDIT_"), target("/admin"));
    case "workflows": return any(types("COO_WORKFLOW"), { type: { endsWith: "_WORKFLOW", mode: "insensitive" } });
    case "legal": return any(prefix("LEGAL_"), prefix("LA_"), match("LEGAL"));
    case "hr": return any(prefix("HR_"), prefix("HR_CFO"), prefix("PAYROLL"), prefix("BUDGET"), prefix("TRANSACTION"));
    case "system": return any(types("INFO","USAGE","SYSTEM"), prefix("SYSTEM_"), match("SECURITY"), match("PWA"));
    case "critical": return any(match("CRITICAL"), match("ERROR"));
    default: return {};
  }
}
