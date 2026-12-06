import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";

/** Organization-wide financial queries cannot be used as a fallback by a
 * shop-scoped actor. An empty scope is still restricted. Re-resolve at use
 * time; the conversation, cached results and model never grant permissions.
 * Temporary fail-closed boundary until each reader has a canonical site
 * projection (#1246). The gateway reports FAILED, not an empty balance.
 */
export async function requireOrganizationWideAiFinanceScope(organizationId: string, userId: string): Promise<void> {
  const visibleSites = await retailFinanceReadSiteScope(organizationId, userId, "VIEW_SALES");
  if (visibleSites !== null) throw new Error("FINANCE_SITE_SCOPED_READ_NOT_AVAILABLE");
}
