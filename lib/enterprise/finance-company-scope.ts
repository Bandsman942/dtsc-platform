import { EnterpriseRetailError } from "@/lib/enterprise/retail/errors";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";

/**
 * These modules tell the whole company at once: its ledger holds the movements of the central accounts and of every
 * shop. They cannot be cut by shop, so a person limited to shops does not open them (#1392).
 */
export const COMPANY_WIDE_FINANCE_MODULES: readonly string[] = ["FINANCE_ACCOUNTING", "FINANCE_CLOSE", "FINANCE_STATEMENTS", "FINANCE_ASSETS", "FINANCE_INVENTORY"];

/** The same answer as for the accounts: whoever does not see them all does not read the ledger that tells them all. */
export async function companyWideFinanceAllowed(organizationId: string, userId: string, moduleCode: string): Promise<boolean> {
  if (!COMPANY_WIDE_FINANCE_MODULES.includes(moduleCode)) return true;
  try {
    return await retailFinanceReadSiteScope(organizationId, userId, "CLOSE_CASH") === null;
  } catch (error) {
    // Not a member: the access to the module itself refuses, or lets an administrator of the platform through.
    if (error instanceof EnterpriseRetailError && error.code === "RETAIL_SITE_ACCESS_DENIED") return true;
    throw error;
  }
}
