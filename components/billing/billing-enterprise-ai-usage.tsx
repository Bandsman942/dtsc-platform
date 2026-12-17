import "server-only";
import { getEnterpriseAiOrganizationUsage, currentEnterpriseAiPeriod } from "@/lib/enterprise-ai/usage";
import { ENTERPRISE_AI_MODULE_CODE, isManagerRole } from "@/lib/enterprise-ai/access";
import { canAccessEnterpriseModule } from "@/lib/enterprise-sector-templates";
import type { OrganizationUsageLimits } from "@/lib/billing/plan-limits";
import { prisma } from "@/lib/prisma";
import { translate } from "@/lib/i18n";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { BillingCapacityMeter } from "@/components/billing/billing-capacity-meter";

export async function BillingEnterpriseAiUsage({ organizationId, userId, limits, locale }: {
  organizationId: string; userId: string; limits: OrganizationUsageLimits; locale?: string | null;
}) {
  // Deliberately do not call getEnterpriseAiAccess: it can provision modules and assistants.
  // Match the existing usage endpoint's manager role and module-read gate, and never expose individual records.
  const membership = await prisma.organizationMember.findFirst({
    where: { organizationId, userId, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" }, organization: { status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" } },
    select: { role: true },
  });
  if (!membership || !isManagerRole(membership.role)) return null;
  const [allowed, settings, assistant] = await Promise.all([
    canAccessEnterpriseModule(userId, organizationId, ENTERPRISE_AI_MODULE_CODE, "read"),
    prisma.enterpriseAiSetting.findUnique({ where: { organizationId }, select: { enabled: true } }),
    prisma.enterpriseAiAssistant.findUnique({ where: { organizationId_moduleCode: { organizationId, moduleCode: ENTERPRISE_AI_MODULE_CODE } }, select: { id: true } }),
  ]);
  if (!allowed || settings?.enabled === false || !assistant) return null;
  const periodStart = currentEnterpriseAiPeriod();
  const usage = await getEnterpriseAiOrganizationUsage(organizationId, periodStart);
  const t = (key: string) => translate(locale, `billingWorkspace.${key}`);
  const period = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(periodStart);
  return <ModuleSection id="billing-enterprise-ai" presentation="inline" density="compact" title={t("enterpriseAiUsage")} description={period + " · " + t("enterpriseAiUsageNote")} className="rounded-none border-x-0 border-t-0 bg-transparent px-0">
    <div className="min-w-0 space-y-3">
      {[
        { label: t("monthlyMessages"), used: usage.messageCount, limit: limits.maxEnterpriseAiMonthlyMessages },
        { label: t("monthlyTokens"), used: usage.totalTokens, limit: limits.maxEnterpriseAiMonthlyTokens },
        { label: t("enterpriseSources"), used: usage.knowledgeSources, limit: limits.maxEnterpriseAiKnowledgeSources },
        { label: t("enterpriseStorage"), used: usage.storageMb, limit: limits.maxEnterpriseAiStorageMb },
      ].map(metric => <BillingCapacityMeter key={metric.label} {...metric} locale={locale} />)}
    </div>
  </ModuleSection>;
}
