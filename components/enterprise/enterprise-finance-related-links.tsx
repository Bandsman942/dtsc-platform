import Link from "next/link";
import { getSession } from "@/lib/auth";
import { translateEnterpriseFinance } from "@/lib/i18n";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";

/** Server-only navigation: never reveal destinations without effective tenant access. */
const RELATED_MODULES: Record<string, readonly string[]> = {
  FINANCE_CLOSE: ["FINANCE_ACCOUNTING", "FINANCE_RECONCILIATION", "FINANCE_STATEMENTS", "REPORTS"],
  FINANCE_STATEMENTS: ["FINANCE_ACCOUNTING", "FINANCE_CLOSE", "FINANCE_ASSETS", "FINANCE_INVENTORY", "REPORTS"],
  FINANCE_ASSETS: ["ASSETS_MAINTENANCE", "FINANCE_ACCOUNTING", "FINANCE_STATEMENTS", "REPORTS"],
  FINANCE_INVENTORY: ["INVENTORY_LOGISTICS", "FINANCE_ACCOUNTING", "FINANCE_STATEMENTS", "REPORTS"],
  REPORTS: ["FINANCE_STATEMENTS", "FINANCE_CLOSE", "FINANCE_ASSETS", "FINANCE_INVENTORY"],
};

export async function EnterpriseFinanceRelatedLinks({
  organizationId, fromCode, locale,
}: { organizationId: string; fromCode: string; locale: string | null | undefined }) {
  const session = await getSession();
  if (session?.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId) return null;
  const codes = RELATED_MODULES[fromCode] || [];
  if (!codes.length) return null;
  const permitted = await Promise.all(codes.map(async (code) => {
    const access = await resolveEnterpriseModuleAccess({ userId: session.userId, organizationId, moduleCode: code, action: "read" });
    if (!access.allowed || !access.definition) return null;
    return { code, label: locale === "en" ? access.definition.labelEn : access.definition.labelFr };
  }));
  const links = permitted.filter((item): item is { code: string; label: string } => item !== null);
  if (!links.length) return null;
  return (
    <nav data-finance-related aria-label={locale === "en" ? "Related modules" : "Modules associés"} className="mt-6 w-full min-w-0">
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-dtsc-border pt-3 text-meta">
        <span className="text-dtsc-muted">{translateEnterpriseFinance(locale, "relatedFinanceWorkflows")}</span>
        {links.map((item) => (
          <Link key={item.code} href={`/enterprise-modules/${encodeURIComponent(item.code)}`} className="inline-flex min-h-11 items-center rounded-control font-medium text-dtsc-ink underline decoration-dtsc-border underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{item.label}</Link>
        ))}
      </div>
    </nav>
  );
}
